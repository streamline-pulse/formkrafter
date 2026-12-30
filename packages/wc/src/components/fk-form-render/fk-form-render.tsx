import {
  Component,
  Element,
  Event,
  Listen,
  Method,
  Prop,
  State,
  Watch,
  h,
} from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import {
  ChoiceKeeper,
  SCHEMA_ERROR_KEY,
  UniquenessKeeper,
  awaitsJsRuntime,
  checkedWhen,
  collectUniqueChecks,
  defaultFormData,
  defaultValidationMessage,
  expandSpec,
  hasNestedForms,
  iterateBricks,
  iterateSchemaBricks,
  prepareFormData,
  prepareJsRuntime,
  repeatedAnswers,
  sameValue,
  validateBrickSpecDataDetailed,
} from '@streamline-pulse/formkrafter-core';
import type {
  FieldAnnotations,
  BrickSpec,
  Utils,
  ValidationResult,
} from '@streamline-pulse/formkrafter-core';
import { fieldLeft, watchPresses, whenReleased } from '../../utils/checked-when';
import type { DataChangeDetail, ValidityChangeDetail } from '../../utils/events';
import { fkT } from '../../i18n/i18n';
import { registerDefaultBricks } from '../../registry/default-bricks';

@Component({
  tag: 'fk-form-render',
  styleUrl: 'fk-form-render.css',
  scoped: true,
  formAssociated: true,
})
export class FkFormRender {
  @Element() host!: HTMLElement;

  @Prop() spec!: BrickSpec;
  @Prop() data?: Record<string, unknown>;
  @Prop() context?: Record<string, unknown>;
  @Prop() editable: boolean = false;
  @Prop() readOnly: boolean = false;
  @Prop() disabled: boolean = false;
  @Prop() showSubmit: boolean = false;
  @Prop() submitLabel?: string;
  @Prop() selectedPath?: string;
  @Prop() locale?: string;
  /** Reviewer notes shown under the matching fields (by brick key). */
  @Prop() annotations?: FieldAnnotations;
  /** An earlier review's verdicts, shown as reminders under the fields in any mode. */
  @Prop() notes?: FieldAnnotations;
  /** When set, only these keys stay editable; every other field renders read-only. */
  @Prop() editableKeys?: string[];
  /** Used by fk-form-review: render the flag and comment controls under each field. */
  @Prop() reviewable: boolean = false;

  @Event() formDataChange!: EventEmitter<DataChangeDetail>;
  @Event() formSubmit!: EventEmitter<DataChangeDetail>;
  @Event() validityChange!: EventEmitter<ValidityChangeDetail>;

  @State() currentData: Record<string, unknown> = {};
  @State() touched: Record<string, boolean> = {};
  @State() expandedSpec?: BrickSpec;
  @State() expanding = false;
  @State() expandError?: string;

  private lastValidity?: string;

  private internals?: ElementInternals;

  componentWillLoad() {
    registerDefaultBricks();
    watchPresses();
    this.attachFormInternals();
    this.currentData = this.seeded(this.data);
    return this.runExpansion();
  }

  @Watch('data')
  syncData(next?: Record<string, unknown>) {
    const before = this.currentData;
    // A host that hands back what it was just told loads nothing: what was emptied stays empty.
    this.currentData = sameValue(next, this.publicData())
      ? { ...before, ...next }
      : this.seeded(next);
    this.choices.loaded(before, this.currentData);
    this.markLoaded();
  }

  // The country chosen beside the form changes the lists of the form as an answer does; the one
  // that comes with saved answers, set in the same turn, changes nothing.
  @Watch('context')
  onContextChange(
    _next?: Record<string, unknown>,
    previous?: Record<string, unknown>
  ) {
    if (this.editable) return;
    this.uniqueness.forget();
    const before = { ...this.currentData, ...previous };
    this.currentData = this.settled(this.currentData, this.currentData);
    if (!this.shown || this.loading) return;
    const loads = this.loads;
    queueMicrotask(() => {
      if (this.loads === loads) this.choices.changed(before, this.dataMap());
    });
  }

  private shown = false;
  private loads = 0;
  private loading = false;

  private markLoaded() {
    this.loads++;
    this.loading = true;
    queueMicrotask(() => (this.loading = false));
  }

  @Watch('spec')
  onSpecChange() {
    this.currentData = this.seeded(this.data);
    this.markLoaded();
    void this.runExpansion();
  }

  componentDidLoad() {
    this.shown = true;
    this.emitValidity();
  }

  private emitValidity(result?: ValidationResult) {
    const { valid, errors } = result ?? this.runValidation();
    const signature = `${valid}|${Object.keys(errors).sort().join(',')}`;
    if (signature === this.lastValidity) return;

    this.lastValidity = signature;
    this.validityChange.emit({ valid, errors });
    this.reportToForm(valid, errors);
  }

  private attachFormInternals() {
    const host = this.host as HTMLElement & {
      attachInternals?: () => ElementInternals;
    };
    if (typeof host.attachInternals !== 'function') return;

    try {
      this.internals = host.attachInternals();
    } catch {
      this.internals = undefined;
    }
  }

  private reportToForm(valid: boolean, errors: Record<string, string>) {
    if (!this.internals?.setValidity) return;

    try {
      this.internals.setFormValue(JSON.stringify(this.publicData()));
      if (valid) {
        this.internals.setValidity({});
      } else {
        this.internals.setValidity(
          { customError: true },
          Object.values(errors)[0] ?? fkT('form.invalid'),
          this.host.querySelector('input, select, textarea') ?? undefined
        );
      }
    } catch {
      // ElementInternals is absent or partial: the element still works, it
      // just does not participate in the surrounding form.
    }
  }

  @Listen('submit', { target: 'window' })
  handleHostFormSubmit(event: Event) {
    const form = this.internals?.form;
    if (!form || event.target !== form) return;

    event.preventDefault();
    void this.submit();
  }

  private seeded(data?: Record<string, unknown>): Record<string, unknown> {
    this.cleared = new Set();
    return this.settled({ ...defaultFormData(this.effectiveSpec()), ...data });
  }

  /** The hidden fields this form emptied: shown again, they start again. */
  private cleared = new Set<string>();

  /** The answers once the calculated fields and the hidden ones have followed a change. */
  private settled(
    data: Record<string, unknown>,
    before?: Record<string, unknown>,
    tidy = false
  ): Record<string, unknown> {
    // A form that is only shown keeps the answers as they were given.
    if (this.editable || this.readOnly || this.disabled || !this.effectiveSpec() || this.awaitsJs()) return data;
    return prepareFormData(this.effectiveSpec(), data, {
      context: this.context,
      filling: { before, cleared: this.cleared, tidy },
    });
  }

  /** Its JavaScript is on its way, or could not be downloaded: nothing is calculated, and nothing is accepted. */
  private awaitsJs(): boolean {
    const spec = this.effectiveSpec();
    return !!spec && awaitsJsRuntime(spec);
  }

  private effectiveSpec(): BrickSpec {
    return this.expandedSpec ?? this.spec;
  }

  private async runExpansion(): Promise<void> {
    this.expandError = undefined;

    const nested = !this.editable && hasNestedForms(this.spec);
    if (!nested) this.expandedSpec = undefined;
    // Shown before its JavaScript can run, the form would show what its rules hide.
    if (!nested && !(this.spec && awaitsJsRuntime(this.spec))) return;

    const source = this.spec;
    this.expanding = !this.editable;

    try {
      const expanded = nested ? await expandSpec(source) : undefined;
      await prepareJsRuntime(expanded ?? source);
      if (this.spec === source) {
        this.expandedSpec = expanded;
        this.currentData = this.seeded(this.currentData);
      }
    } catch (error) {
      if (this.spec === source) {
        this.expandedSpec = undefined;
        this.expandError =
          error instanceof Error ? error.message : String(error);
      }
    } finally {
      if (this.spec === source) this.expanding = false;
    }
  }

  private publicData(): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(this.currentData).filter(([key]) => !key.startsWith('_'))
    );
  }

  // The rows of a grid keep their own choices: see fk-data-grid.
  private choices = new ChoiceKeeper({
    bricks: () => iterateSchemaBricks(this.effectiveSpec()),
    scope: () => this.dataMap(),
    write: (patch) => this.write(patch),
  });

  private dataMap(
    data: Record<string, unknown> = this.currentData
  ): Record<string, unknown> {
    return this.context ? { ...data, ...this.context } : data;
  }

  @Listen('brickDataChange')
  handleBrickDataChange(event: CustomEvent<Record<string, unknown>>) {
    event.stopPropagation();

    const written = Object.keys(event.detail);
    const touched = { ...this.touched };
    for (const brick of iterateSchemaBricks(this.effectiveSpec())) {
      const key = brick.configs?.key;
      if (key && written.includes(key) && checkedWhen(brick, this.effectiveSpec()) === 'change') touched[key] = true;
    }
    this.touched = touched;
    this.write(event.detail);
  }

  /** A field that is left is tidied, looked up when it must be unique, and shows its error if it waited for that. */
  @Listen('focusout')
  handleFieldLeft(event: FocusEvent) {
    if (this.editable || this.readOnly || this.disabled) return;
    const left = fieldLeft(event);
    if (!left) return;
    const shows = !left.element.closest('fk-data-grid') && checkedWhen(left.spec, this.effectiveSpec()) === 'blur';

    whenReleased(() => {
      if (shows) this.touched = { ...this.touched, [left.spec.configs!.key!]: true };
      if (this.settled(this.currentData, this.currentData, true) !== this.currentData) this.write({}, true);
      void this.uniqueness.settle();
    });
  }

  private uniqueness = new UniquenessKeeper({
    checks: () => this.uniqueChecks(),
    context: () => this.context,
    onAnswer: () => {
      this.lookups++;
      this.emitValidity();
    },
  });

  /** Counts what the host said of unique answers, to draw the form again. */
  @State() lookups = 0;

  private uniqueChecks() {
    if (this.awaitsJs()) return [];
    return collectUniqueChecks(this.effectiveSpec(), this.currentData, this.locale, this.context);
  }

  private write(patch: Record<string, unknown>, tidy = false) {
    const before = this.dataMap();
    this.currentData = this.settled({ ...this.currentData, ...patch }, this.currentData, tidy);
    if (!this.editable) this.choices.changed(before, this.dataMap());

    const { valid, errors } = this.runValidation();
    this.formDataChange.emit({
      data: this.publicData(),
      isValid: valid,
      errors,
    });
    this.emitValidity({ valid, errors });
  }

  @Method()
  async validate(): Promise<ValidationResult> {
    const grids = Array.from(
      this.host.querySelectorAll('fk-data-grid')
    ) as HTMLFkDataGridElement[];
    if (this.spec && awaitsJsRuntime(this.spec)) await this.runExpansion();
    this.currentData = this.settled(this.currentData, this.currentData, true);
    // A list that could not be read when its parent changed is asked for once more.
    await Promise.all([
      this.choices.settle(),
      this.uniqueness.settle(),
      ...grids.map((grid) => grid.settleChoices()),
    ]);

    const touched: Record<string, boolean> = {};
    for (const { brick } of iterateBricks(this.effectiveSpec())) {
      const key = brick.configs?.key;
      if (key) touched[key] = true;
    }
    this.touched = touched;

    const flat = this.runValidation();
    const errors = { ...flat.errors };
    let valid = flat.valid;

    for (const grid of grids) {
      const rowResult = await grid.validateRows();
      valid = valid && rowResult.valid;
      Object.assign(errors, rowResult.errors);
    }

    const result = { valid, errors };
    this.emitValidity(result);
    this.formDataChange.emit({
      data: this.publicData(),
      isValid: result.valid,
      errors: result.errors,
    });

    return result;
  }

  @Method()
  async submit(): Promise<ValidationResult> {
    const result = await this.validate();
    if (!result.valid || this.readOnly || this.disabled) return result;

    this.formSubmit.emit({
      data: this.publicData(),
      isValid: true,
      errors: {},
    });

    return result;
  }

  @Listen('stepTouch')
  handleStepTouch(event: CustomEvent<{ keys: string[] }>) {
    event.stopPropagation();

    const touched = { ...this.touched };
    for (const key of event.detail.keys) touched[key] = true;
    this.touched = touched;
  }

  @Listen('stepperSubmit')
  async handleStepperSubmit(event: CustomEvent<void>) {
    event.stopPropagation();
    await this.submit();
  }

  private runValidation(): ValidationResult {
    if (this.awaitsJs()) {
      return { valid: false, errors: { [SCHEMA_ERROR_KEY]: this.expandError ?? defaultValidationMessage('schema', this.locale) } };
    }

    const presentData = Object.fromEntries(
      Object.entries(this.currentData).filter(
        ([, value]) => value !== '' && value !== null && value !== undefined
      )
    );

    const result = validateBrickSpecDataDetailed(
      this.effectiveSpec(),
      presentData,
      this.locale,
      this.context ? this.dataMap(presentData) : undefined
    );
    const unique = this.uniqueChecks();
    const errors = { ...repeatedAnswers(unique), ...this.uniqueness.errors(unique), ...result.errors };
    return { ...result, valid: Object.keys(errors).length === 0, errors };
  }

  private visibleErrors(): Record<string, string> {
    if (this.editable) return {};

    const errors: Record<string, string> = {};
    for (const [key, message] of Object.entries(this.runValidation().errors)) {
      // Those of a row wait in its table, which knows the cells filled in.
      if (this.touched[key] || key.includes('[')) errors[key] = message;
    }

    return errors;
  }

  private stepperSubmits(): boolean {
    for (const { brick } of iterateBricks(this.effectiveSpec())) {
      if (
        brick.id === 'stepper' &&
        brick.configs?.showSubmit === true &&
        (brick.children?.length ?? 0) > 1
      ) {
        return true;
      }
    }
    return false;
  }

  private readData = () => this.currentData;

  private utils: Utils = {
    validateForm: () => ({
      isValid: this.runValidation().valid,
    }),
  };

  render() {
    if (!this.spec) return null;

    if (this.expanding) {
      return <p class="fk-form__expanding">{fkT('nestedForm.loading')}</p>;
    }

    return (
      <form class="fk-form" onSubmit={(event) => event.preventDefault()}>
        {this.expandError ? (
          <span class="fk-field__error" role="alert">
            {this.expandError}
          </span>
        ) : null}
        <fk-brick-render
          brickSpec={this.effectiveSpec()}
          rootSpec={this.effectiveSpec()}
          data={this.currentData}
          readData={this.readData}
          dataMap={this.dataMap()}
          errors={this.visibleErrors()}
          annotations={this.annotations}
          notes={this.notes}
          editableKeys={this.editableKeys}
          reviewable={this.reviewable}
          locale={this.locale}
          path="0"
          editable={this.editable}
          readOnly={this.readOnly}
          disabled={this.disabled}
          selectedPath={this.selectedPath}
          utils={this.utils}
        />
        {this.showSubmit &&
        !this.editable &&
        !this.readOnly &&
        !this.disabled &&
        !this.stepperSubmits() ? (
          <button
            type="submit"
            class="fk-form__submit"
            onClick={(event) => {
              event.preventDefault();
              void this.submit();
            }}
          >
            {this.submitLabel ?? fkT('form.submit')}
          </button>
        ) : null}
      </form>
    );
  }
}
