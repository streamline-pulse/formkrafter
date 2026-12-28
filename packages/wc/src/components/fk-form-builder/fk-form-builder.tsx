import {
  Component,
  Element,
  Event,
  h,
  Host,
  Listen,
  Prop,
  State,
  Watch,
} from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import {
  SpecHistory,
  addBrick,
  duplicateBrick,
  ensureBrickUids,
  getBrickAt,
  iterateBricks,
  moveBrick,
  removeBrick,
  stripBrickUids,
  stripUidsFromPatches,
  updateBrickConfigs,
  updateBrickRules,
  updateBrickStyles,
  updateBrickValidations,
  countMissingTranslations,
  resolveLocalizedText,
  services,
  translateSpec,
} from '@streamline-pulse/formkrafter-core';
import type {
  BrickMold,
  BrickSpec,
  Operation,
  SpecUpdate,
  FkLocale,
} from '@streamline-pulse/formkrafter-core';
import { newBrickSpec } from '../../registry/registry';
import { registerDefaultBricks } from '../../registry/default-bricks';
import { fkContentLocales, fkT, onFkI18nChange } from '../../i18n/i18n';
import type { TranslationApplyDetail } from '../fk-translation-review/fk-translation-review';
import type { FormAnswer } from '../fk-property-panel/fk-property-panel';
import { fkIcon } from '../../utils/icons';
import type {
  BrickConfigsChangeDetail,
  BrickAddDetail,
  BrickDropDetail,
  BrickPathDetail,
  BrickRulesChangeDetail,
  BrickStepDetail,
  BrickStylesChangeDetail,
  BrickValidationsChangeDetail,
  DataChangeDetail,
  SpecChangeDetail,
} from '../../utils/events';

@Component({
  tag: 'fk-form-builder',
  styleUrl: 'fk-form-builder.css',
  scoped: true,
})
export class FkFormBuilder {
  @Element() host!: HTMLElement;

  @Prop() spec?: BrickSpec;
  @Prop() data?: Record<string, unknown>;
  @Prop() context?: Record<string, unknown>;
  /** The answers the host gives the form beside its fields (`context`), for the lists that follow them. */
  @Prop() contextFields: FormAnswer[] = [];
  /**
   * The content languages, the first being the one the texts are written in. Empty: the
   * languages the host gave `setFkContentLocales`.
   */
  @Prop() locales: string[] = [];
  // The chrome language of the builder itself (toolbar, palette, panel) —
  // distinct from editLocale, which is the content language being edited.
  @Prop() locale?: string;
  /**
   * The height of the builder, in any CSS unit (`42rem`, `100%`). Its palette, its canvas and its
   * panel then scroll apart, under a toolbar that stays. Without it, the builder is as tall as
   * what it holds.
   */
  @Prop() height?: string;

  @Event() specChange!: EventEmitter<SpecChangeDetail>;

  @State() currentSpec?: BrickSpec;
  @State() currentData: Record<string, unknown> = {};
  @State() selectedUid?: string;
  @State() copied = false;
  @State() importError?: string;
  @State() editLocale?: string;
  /** The language a translation is being reviewed into, while the review is open. */
  @State() translating?: string;
  @State() hostLocales: readonly FkLocale[] = fkContentLocales();
  @State() i18nTick = 0;

  private history = new SpecHistory();
  private stopI18n?: () => void;

  connectedCallback() {
    this.stopI18n = onFkI18nChange(() => {
      this.hostLocales = fkContentLocales();
      this.i18nTick++;
      this.syncEditLocale();
    });
  }

  disconnectedCallback() {
    this.stopI18n?.();
    this.stopI18n = undefined;
  }

  /** The languages edited, with their names and directions when the host gave them. */
  private contentLocales(): FkLocale[] {
    const known = new Map(this.hostLocales.map((entry) => [entry.code, entry]));
    if (this.locales.length > 0) {
      return this.locales.map((code) => known.get(code) ?? { code });
    }
    return [...this.hostLocales];
  }

  @Watch('locales')
  syncEditLocale() {
    const codes = this.contentLocales().map((entry) => entry.code);
    if (!this.editLocale || !codes.includes(this.editLocale)) this.editLocale = codes[0];
    if (this.translating && !codes.includes(this.translating)) this.translating = undefined;
  }

  private nameOf(code: string): string {
    return this.contentLocales().find((entry) => entry.code === code)?.name ?? code.toUpperCase();
  }

  private dirOf(code?: string): 'ltr' | 'rtl' | undefined {
    return code ? this.contentLocales().find((entry) => entry.code === code)?.dir : undefined;
  }

  private applyTranslation = (event: CustomEvent<TranslationApplyDetail>) => {
    event.stopPropagation();
    const { sourceLocale, targetLocale, entries } = event.detail;
    this.translating = undefined;
    if (!this.currentSpec || entries.length === 0) return;
    const update = translateSpec(this.currentSpec, sourceLocale, targetLocale, entries);
    if (update.patches.length === 0) return;
    this.applyUpdate(update);
    this.editLocale = targetLocale;
  };

  componentWillLoad() {
    registerDefaultBricks();
    this.syncEditLocale();

    this.currentSpec = this.spec && ensureBrickUids(this.spec);
    this.currentData = { ...this.data };
  }

  @Watch('spec')
  syncSpec(next?: BrickSpec) {
    this.currentSpec = next && ensureBrickUids(next);
    this.history.clear();
  }

  @Listen('brickDrop')
  handleBrickDrop(event: CustomEvent<BrickDropDetail>) {
    event.stopPropagation();
    const { source, mold, from, parentPath, index } = event.detail;

    if (source === 'new' && mold) {
      this.insertNew(mold, parentPath, index);
      return;
    }

    if (source === 'move' && from && this.currentSpec) {
      if (parentPath === from || parentPath.startsWith(`${from}.`)) return;

      const parent = getBrickAt(this.currentSpec, parentPath);
      if (!parent) return;

      const count = parent.children?.length ?? 0;
      const fromSegments = from.split('.');
      const fromParent = fromSegments.slice(0, -1).join('.');
      const fromIndex = Number(fromSegments[fromSegments.length - 1]);
      const targetIndex = index ?? count;

      if (
        fromParent === parentPath &&
        (targetIndex === fromIndex || targetIndex === fromIndex + 1)
      ) {
        return;
      }

      this.applyUpdate(
        moveBrick(this.currentSpec, from, `${parentPath}.${targetIndex}`)
      );
    }
  }

  /** A brick asked for without a place: in the selected container, after the selected brick, or last. */
  @Listen('brickAdd')
  handleBrickAdd(event: CustomEvent<BrickAddDetail>) {
    event.stopPropagation();
    const { mold } = event.detail;
    const selected = this.findSelected();

    let added: BrickSpec | undefined;
    if (!selected || selected.path === '0') {
      added = this.insertNew(mold, '0');
    } else if (this.host.querySelector(`fk-drop-area[data-path="${selected.path}"]`)) {
      added = this.insertNew(mold, selected.path);
    } else {
      const segments = selected.path.split('.');
      const index = Number(segments.pop());
      added = this.insertNew(mold, segments.join('.'), index + 1);
    }

    // The next one goes after it, and its properties are what comes next.
    this.selectedUid = added?.configs?.uid;
  }

  @Listen('brickStep')
  handleBrickStep(event: CustomEvent<BrickStepDetail>) {
    event.stopPropagation();
    if (!this.currentSpec) return;

    const { path, step } = event.detail;
    const segments = path.split('.');
    const index = Number(segments.pop());
    const parentPath = segments.join('.');
    const siblings = getBrickAt(this.currentSpec, parentPath)?.children?.length ?? 0;
    const next = index + step;
    if (next < 0 || next >= siblings) return;

    // `moveBrick` counts places before the brick is taken out.
    const place = step > 0 ? next + 1 : next;
    this.applyUpdate(moveBrick(this.currentSpec, path, `${parentPath}.${place}`));
    this.host
      .querySelector<HTMLElement>(
        `fk-brick-actions[data-path="${parentPath}.${next}"] .fk-actions__handle`
      )
      ?.focus();
  }

  @Listen('brickRemove')
  handleBrickRemove(event: CustomEvent<BrickPathDetail>) {
    event.stopPropagation();
    if (!this.currentSpec) return;

    if (event.detail.path === '0') {
      this.setRootSpec(undefined);
      return;
    }

    this.applyUpdate(removeBrick(this.currentSpec, event.detail.path));
  }

  @Listen('brickDuplicate')
  handleBrickDuplicate(event: CustomEvent<BrickPathDetail>) {
    event.stopPropagation();
    if (!this.currentSpec) return;

    this.applyUpdate(duplicateBrick(this.currentSpec, event.detail.path));
  }

  @Listen('brickConfigsChange')
  handleConfigsChange(event: CustomEvent<BrickConfigsChangeDetail>) {
    event.stopPropagation();
    if (!this.currentSpec || !event.detail.path) return;

    this.applyUpdate(
      updateBrickConfigs(this.currentSpec, event.detail.path, event.detail.configs)
    );
  }

  @Listen('brickStylesChange')
  handleStylesChange(event: CustomEvent<BrickStylesChangeDetail>) {
    event.stopPropagation();
    if (!this.currentSpec || !event.detail.path) return;

    this.applyUpdate(
      updateBrickStyles(this.currentSpec, event.detail.path, event.detail.styles)
    );
  }

  @Listen('brickValidationsChange')
  handleValidationsChange(event: CustomEvent<BrickValidationsChangeDetail>) {
    event.stopPropagation();
    if (!this.currentSpec || !event.detail.path) return;

    this.applyUpdate(
      updateBrickValidations(
        this.currentSpec,
        event.detail.path,
        event.detail.validations
      )
    );
  }

  @Listen('brickRulesChange')
  handleRulesChange(event: CustomEvent<BrickRulesChangeDetail>) {
    event.stopPropagation();
    if (!this.currentSpec || !event.detail.path) return;

    this.applyUpdate(
      updateBrickRules(this.currentSpec, event.detail.path, event.detail.rules)
    );
  }

  @Listen('formDataChange')
  handleDataChange(event: CustomEvent<DataChangeDetail>) {
    this.currentData = event.detail.data;
  }

  @Listen('paste', { target: 'document' })
  handlePaste(event: ClipboardEvent) {
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;

    this.importSpec(event.clipboardData?.getData('text/plain'), true);
  }

  private importFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      this.importSpec(text, false);
    } catch {
      this.flashImportError(fkT('builder.pasteHint'));
    }
  };

  private importSpec(text: string | undefined, silent: boolean) {
    if (!text) {
      if (!silent) this.flashImportError(fkT('builder.importInvalid'));
      return;
    }

    try {
      const parsed = JSON.parse(text) as BrickSpec;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        typeof parsed.type !== 'string' ||
        typeof parsed.id !== 'string'
      ) {
        throw new Error('not a brick spec');
      }

      this.selectedUid = undefined;
      this.importError = undefined;
      this.setRootSpec(parsed);
    } catch {
      if (!silent) this.flashImportError(fkT('builder.importInvalid'));
    }
  }

  private flashImportError(message: string) {
    this.importError = message;
    setTimeout(() => (this.importError = undefined), 4000);
  }

  @Listen('brickSelect')
  handleBrickSelect(event: CustomEvent<BrickPathDetail>) {
    event.stopPropagation();
    if (!this.currentSpec) return;

    this.selectedUid = getBrickAt(this.currentSpec, event.detail.path)?.configs?.uid;
  }

  private findSelected(): { brick: BrickSpec; path: string } | undefined {
    if (!this.currentSpec || !this.selectedUid) return undefined;

    for (const { brick, path } of iterateBricks(this.currentSpec)) {
      if (brick.configs?.uid === this.selectedUid) return { brick, path };
    }

    return undefined;
  }

  private inputFieldKeys(): string[] {
    const keys: string[] = [];

    for (const { brick } of iterateBricks(this.currentSpec)) {
      const key = brick.configs?.key;
      if (brick.type === 'input' && key) keys.push(key);
    }

    return keys;
  }

  /** What a dependent list can follow: what the host adds, then the fields, by their label. */
  private answers(): FormAnswer[] {
    const answers = [...this.contextFields];
    for (const { brick } of iterateBricks(this.currentSpec)) {
      const key = brick.configs?.key;
      if (brick.type !== 'input' || !key) continue;
      answers.push({
        key,
        label: String(resolveLocalizedText(brick.configs?.label, this.locale) || key),
        brickId: brick.id,
      });
    }
    return answers;
  }

  private insertNew(mold: BrickMold, parentPath: string, index?: number): BrickSpec | undefined {
    const brickSpec = newBrickSpec(mold.type, mold.id);
    if (!brickSpec) return undefined;

    if (this.currentSpec) {
      this.applyUpdate(addBrick(this.currentSpec, brickSpec, parentPath, index));
    } else {
      this.setRootSpec(brickSpec.type === 'panel' ? brickSpec : this.wrapInRootGroup(brickSpec));
    }
    return brickSpec;
  }

  private wrapInRootGroup(brickSpec: BrickSpec): BrickSpec {
    const root = newBrickSpec('panel', 'column');
    if (!root) return brickSpec;

    return { ...root, name: 'Form', children: [brickSpec] };
  }

  private setRootSpec(spec?: BrickSpec) {
    this.currentSpec = spec && ensureBrickUids(spec);
    this.history.clear();
    this.emitSpecChange(this.currentSpec);
  }

  private applyUpdate(update: SpecUpdate) {
    this.history.record(update);
    this.currentSpec = update.spec;
    this.emitSpecChange(update.spec, update.patches, update.inverse);
  }

  private emitSpecChange(
    spec?: BrickSpec,
    patches: Operation[] = [],
    inverse: Operation[] = []
  ) {
    this.specChange.emit({
      spec: spec && stripBrickUids(spec),
      patches: stripUidsFromPatches(patches),
      inverse: stripUidsFromPatches(inverse),
    });
  }

  private specJson(): string {
    return JSON.stringify(
      this.currentSpec && stripBrickUids(this.currentSpec),
      null,
      2
    );
  }

  private copySpec = async () => {
    if (!this.currentSpec) return;

    await navigator.clipboard.writeText(this.specJson());
    this.copied = true;
    setTimeout(() => (this.copied = false), 1500);
  };

  private downloadSpec = () => {
    if (!this.currentSpec) return;

    const blob = new Blob([this.specJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'form-spec.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  private undo = () => {
    if (!this.currentSpec) return;

    const spec = this.history.undo(this.currentSpec);
    if (spec === undefined) return;

    this.currentSpec = spec;
    this.emitSpecChange(spec);
  };

  private redo = () => {
    if (!this.currentSpec) return;

    const spec = this.history.redo(this.currentSpec);
    if (spec === undefined) return;

    this.currentSpec = spec;
    this.emitSpecChange(spec);
  };

  render() {
    const selected = this.findSelected();
    const locales = this.contentLocales();
    const codes = locales.map((entry) => entry.code);
    const source = codes[0];
    // What the language being edited still lacks; the source lacks nothing.
    const missing =
      source && this.editLocale && locales.length > 1
        ? countMissingTranslations(this.currentSpec, this.editLocale, source)
        : 0;

    return (
      <Host style={{ height: this.height }}>
        <div class={{ 'fk-builder': true, 'fk-builder--fixed': Boolean(this.height) }}>
          <aside class="fk-builder__palette">
            <fk-brick-list locale={this.locale} />
          </aside>

          <main class="fk-builder__main">
            <div class="fk-builder__toolbar">
              <button
                type="button"
                class="fk-builder__tool"
                disabled={!this.history.canUndo}
                onClick={this.undo}
              >
                {fkIcon('undo')}
                {fkT('builder.undo')}
              </button>
              <button
                type="button"
                class="fk-builder__tool"
                disabled={!this.history.canRedo}
                onClick={this.redo}
              >
                {fkIcon('redo')}
                {fkT('builder.redo')}
              </button>

              <span class="fk-builder__spacer"></span>

              {locales.length > 1 ? (
                <select
                  class="fk-builder__tool"
                  aria-label={fkT('builder.editLocale')}
                  data-edit-locale=""
                  onChange={(event) =>
                    (this.editLocale = (event.target as HTMLSelectElement).value)
                  }
                >
                  {locales.map(({ code }) => (
                    <option value={code} selected={code === this.editLocale}>
                      {this.nameOf(code)}
                    </option>
                  ))}
                </select>
              ) : null}

              {missing > 0 ? (
                <span class="fk-builder__missing" data-missing={String(missing)}>
                  {fkT('builder.missingCount', { count: missing })}
                </span>
              ) : null}

              {locales.length > 1 && services.translationService && this.currentSpec ? (
                <select
                  class="fk-builder__tool"
                  aria-label={fkT('builder.translate')}
                  data-translate=""
                  onChange={(event) => {
                    const select = event.target as HTMLSelectElement;
                    this.translating = select.value || undefined;
                    select.value = '';
                  }}
                >
                  <option value="" selected>
                    {fkT('builder.translate')}
                  </option>
                  {locales
                    .filter(({ code }) => code !== source)
                    .map(({ code }) => (
                      <option value={code}>{this.nameOf(code)}</option>
                    ))}
                </select>
              ) : null}

              {this.importError ? (
                <span class="fk-builder__import-error">{this.importError}</span>
              ) : null}

              <button
                type="button"
                class="fk-builder__tool"
                onClick={this.importFromClipboard}
              >
                {fkIcon('import')}
                {fkT('builder.importJson')}
              </button>
              <button
                type="button"
                class="fk-builder__tool"
                disabled={!this.currentSpec}
                onClick={this.copySpec}
              >
                {fkIcon('copy')}
                {this.copied ? fkT('builder.copied') : fkT('builder.copyJson')}
              </button>
              <button
                type="button"
                class="fk-builder__tool"
                disabled={!this.currentSpec}
                onClick={this.downloadSpec}
              >
                {fkIcon('download')}
                {fkT('builder.downloadJson')}
              </button>
            </div>

            <div class="fk-builder__canvas">
              {this.translating && source && this.currentSpec ? (
                <fk-translation-review
                  spec={this.currentSpec}
                  sourceLocale={source}
                  targetLocale={this.translating}
                  sourceName={this.nameOf(source)}
                  targetName={this.nameOf(this.translating)}
                  targetDir={this.dirOf(this.translating)}
                  locale={this.locale}
                  onTranslationApply={this.applyTranslation}
                  onTranslationCancel={(event: CustomEvent) => {
                    event.stopPropagation();
                    this.translating = undefined;
                  }}
                />
              ) : this.currentSpec ? (
                <fk-form-render
                  spec={this.currentSpec}
                  data={this.currentData}
                  context={this.context}
                  editable={true}
                  selectedPath={selected?.path}
                  locale={this.editLocale}
                  dir={this.dirOf(this.editLocale)}
                />
              ) : (
                <fk-drop-area path="0" empty={true} />
              )}
            </div>
          </main>

          <aside class="fk-builder__inspector">
            {selected ? (
              <fk-property-panel
                brick={selected.brick}
                path={selected.path}
                fields={this.inputFieldKeys()}
                answers={this.answers()}
                locales={codes}
                locale={this.locale}
                editLocale={this.editLocale}
                sourceLocale={source}
                editDir={this.dirOf(this.editLocale)}
              />
            ) : (
              <p class="fk-builder__hint">{fkT('builder.hint')}</p>
            )}
          </aside>
        </div>
      </Host>
    );
  }
}
