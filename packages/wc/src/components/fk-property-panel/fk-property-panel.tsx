import { Component, Event, Prop, State, Watch, h } from '@stencil/core';
import type { EventEmitter, VNode } from '@stencil/core';
import {
  calculationOf,
  isLocalizedObject,
  listedOptions,
  normalizeOptions,
  parseCountryList,
  parseOptionsRef,
  ratingStars,
  services,
  writeOptionsRef,
} from '@streamline-pulse/formkrafter-core';
import type {
  BrickSpec,
  MomentKind,
  OptionCatalogEntry,
  OptionsFilter,
  OptionsRefParts,
  SelectOption,
  Validation,
  Validator,
} from '@streamline-pulse/formkrafter-core';
import type {
  BrickConfigsChangeDetail,
  BrickStylesChangeDetail,
  BrickValidationsChangeDetail,
} from '../../utils/events';
import { fkT, fkTOr } from '../../i18n/i18n';
import { closedDatesField, limitField, momentKindOf, weekdaysField } from './date-checks';
import { comparisonField, comparisonLogic, formulaField, readComparison } from './formula-field';
import type { FormulaDraft } from './formula-field';

/** An answer the form can use: one of its fields, or one the host gives it. */
export interface FormAnswer {
  key: string;
  label: string;
  /** The brick that holds it; absent for what the host gives. */
  brickId?: string;
}

/** The bricks where a text is typed freely, whose spaces and capitals can be tidied. */
const TYPED_TEXTS = new Set(['text', 'textarea', 'email', 'url', 'phone']);

type PanelTab = 'config' | 'validation' | 'styles' | 'rules';

@Component({
  tag: 'fk-property-panel',
  styleUrl: 'fk-property-panel.css',
  scoped: true,
})
export class FkPropertyPanel {
  @Prop() brick!: BrickSpec;
  @Prop() path?: string;
  @Prop() fields: string[] = [];
  /** The answers a list can follow, as the author knows them: the fields and what the host adds. */
  @Prop() answers: FormAnswer[] = [];
  @Prop() locales: string[] = [];
  // The chrome language: the strings come from the shared translation
  // store, and this prop changing is what re-renders them on a switch.
  @Prop() locale?: string;
  @Prop() editLocale?: string;
  /** The language the texts are written in first; the others are its translations. */
  @Prop() sourceLocale?: string;
  /** The direction of the language edited, `rtl` for Arabic or Hebrew. */
  @Prop() editDir?: 'ltr' | 'rtl';

  @Event() brickConfigsChange!: EventEmitter<BrickConfigsChangeDetail>;
  @Event() brickValidationsChange!: EventEmitter<BrickValidationsChangeDetail>;
  @Event() brickStylesChange!: EventEmitter<BrickStylesChangeDetail>;

  @State() activeTab: PanelTab = 'config';
  @State() newStyleKey = '';
  /** Catalogs offered by the host (services.optionSourceService.listCatalogs), which the lists are chosen from. */
  @State() catalogs: OptionCatalogEntry[] = [];
  /** What the lists named by a filter hold, read once each. */
  @State() filterValues: Record<string, SelectOption[]> = {};
  /** The filter whose value is about to be typed. */
  @State() typedFilter?: string;
  /** The formulas typed that cannot be kept yet, by the place they are written in. */
  @State() formulaDrafts: Record<string, FormulaDraft | undefined> = {};
  /** What was opened and holds nothing yet: the calculation, a check written as a formula. */
  @State() opened: Record<string, boolean> = {};
  private catalogsRequested = false;

  @Watch('path')
  onPathChange() {
    this.formulaDrafts = {};
    this.opened = {};
  }

  private formula(place: string, label: string, logic: unknown, onCommit: (logic: unknown) => void): VNode[] {
    return formulaField({
      label,
      logic,
      draft: this.formulaDrafts[place],
      answers: this.answers,
      own: this.brick.configs?.key,
      onDraft: (draft) => (this.formulaDrafts = { ...this.formulaDrafts, [place]: draft }),
      onCommit,
    });
  }

  private loadCatalogs() {
    this.catalogsRequested = true;
    const list = services.optionSourceService?.listCatalogs?.();
    if (!list) return;
    list.then((catalogs) => (this.catalogs = catalogs)).catch(() => undefined);
  }

  @Watch('brick')
  onBrickChange() {
    if (!this.availableTabs().some((tab) => tab.id === this.activeTab)) {
      this.activeTab = 'config';
    }
  }

  private availableTabs(): Array<{ id: PanelTab; label: string }> {
    const tabs: Array<{ id: PanelTab; label: string }> = [
      { id: 'config', label: fkT('panel.tab.config') },
    ];

    if (this.brick.type !== 'panel' && this.brick.type !== 'output') {
      tabs.push({ id: 'validation', label: fkT('panel.tab.validation') });
    }

    tabs.push(
      { id: 'styles', label: fkT('panel.tab.styles') },
      { id: 'rules', label: fkT('panel.tab.rules') }
    );

    return tabs;
  }

  private localized(current: unknown, value: string): unknown {
    if (this.locales.length <= 1) return value || undefined;

    const map: Record<string, string> = isLocalizedObject(current)
      ? { ...current }
      : {};
    if (typeof current === 'string' && current && !isLocalizedObject(current)) {
      map[this.source() ?? this.locales[0]] = current;
    }
    map[this.editLocale ?? this.locales[0]] = value;

    return map;
  }

  private readLocalized(current: unknown): string {
    if (isLocalizedObject(current)) {
      return current[this.editLocale ?? this.locales[0]] ?? '';
    }

    // A plain text is the source language's: another language has nothing of its own yet.
    if (this.untranslated(current) !== undefined) return '';

    return (current as string) ?? '';
  }

  private source(): string | undefined {
    return this.sourceLocale ?? this.locales[0];
  }

  /** The text in the source language when the edited language has none, else undefined. */
  private untranslated(current: unknown): string | undefined {
    if (this.locales.length <= 1) return undefined;
    const edited = this.editLocale ?? this.locales[0];
    const source = this.source();
    if (!source || edited === source) return undefined;
    if (isLocalizedObject(current)) {
      if (current[edited]) return undefined;
      return current[source] ?? Object.values(current)[0];
    }
    return typeof current === 'string' && current ? current : undefined;
  }

  private untranslatedBadge(missing: string | undefined) {
    return missing !== undefined ? (
      <span class="fk-props__untranslated" data-untranslated="">
        {fkTOr('builder.untranslated', 'Not translated')}
      </span>
    ) : null;
  }

  /** A text the person reads, in the edited language; an untranslated one shows its source. */
  private localizedField(
    label: string,
    current: unknown,
    onCommit: (value: string) => void,
    multiline = false
  ) {
    const missing = this.untranslated(current);
    const value = this.readLocalized(current);
    const attrs = {
      class: `fk-props__input${multiline ? ' fk-props__input--textarea' : ''}${missing !== undefined ? ' fk-props__input--untranslated' : ''}`,
      dir: this.editDir,
      lang: this.editLocale,
      placeholder: missing,
      onChange: (event: Event) =>
        onCommit((event.target as HTMLInputElement | HTMLTextAreaElement).value),
    };
    return (
      <label class="fk-props__field">
        <span class="fk-props__label">
          {label}
          {this.untranslatedBadge(missing)}
        </span>
        {multiline ? (
          <textarea {...attrs}>{value}</textarea>
        ) : (
          <input type="text" value={value} {...attrs} />
        )}
      </label>
    );
  }

  private writeTextConfig(key: string, value: string) {
    this.emitConfigs({ [key]: this.localized(this.brick.configs?.[key], value) });
  }

  private emitConfigs(patch: Record<string, unknown>) {
    if (!this.path) return;

    this.brickConfigsChange.emit({ configs: patch, path: this.path });
  }

  private emitValidations(validations: Validation[]) {
    if (!this.path) return;

    this.brickValidationsChange.emit({ validations, path: this.path });
  }

  private emitStyles(patch: Record<string, unknown>) {
    if (!this.path) return;

    this.brickStylesChange.emit({ styles: patch, path: this.path });
  }

  /** Several checks can share a validator (two limits, two formats): each is edited in its place. */
  private patchValidation(index: number, patch: Partial<Validation>) {
    this.emitValidations(
      (this.brick.validations ?? []).map((validation, at) =>
        at === index ? { ...validation, ...patch } : validation
      )
    );
  }

  private addValidation(validation: Validation) {
    this.emitValidations([...(this.brick.validations ?? []), validation]);
  }

  private removeValidations(remove: (validation: Validation, index: number) => boolean) {
    // The checks change places.
    this.formulaDrafts = {};
    this.opened = { calculate: this.opened.calculate };
    this.emitValidations(
      (this.brick.validations ?? []).filter((validation, index) => !remove(validation, index))
    );
  }

  private addStyle(value: string) {
    const key = this.newStyleKey.trim();
    if (!key) return;

    this.emitStyles({ [key]: value });
    this.newStyleKey = '';
  }

  private textField(
    label: string,
    value: unknown,
    onCommit: (value: string) => void
  ) {
    return (
      <label class="fk-props__field">
        <span class="fk-props__label">{label}</span>
        <input
          class="fk-props__input"
          type="text"
          value={(value as string) ?? ''}
          onChange={(event) => onCommit((event.target as HTMLInputElement).value)}
        />
      </label>
    );
  }

  private optionsFields(): VNode[] {
    const configs = this.brick.configs;
    if (!configs || !('options' in configs || 'optionsSource' in configs)) {
      return [];
    }

    const supportsSources = 'optionsSource' in configs;
    const source = supportsSources
      ? ((configs.optionsSource as string) ?? 'static')
      : 'static';
    const nodes: VNode[] = supportsSources
      ? [
          <label class="fk-props__field">
            <span class="fk-props__label">{fkT('panel.optionsSource')}</span>
            <select
              class="fk-props__input"
              onChange={(event) =>
                this.emitConfigs({
                  optionsSource: (event.target as HTMLSelectElement).value,
                })
              }
            >
              {['static', 'dataMap', 'remote', 'js', 'catalog'].map((candidate) => (
                <option value={candidate} selected={candidate === source}>
                  {candidate}
                </option>
              ))}
            </select>
          </label>,
        ]
      : [];

    if (source === 'static') {
      nodes.push(
        this.localizedField(
          fkT('panel.options'),
          configs.options,
          (value) => this.writeTextConfig('options', value),
          true
        )
      );
    }

    if (source === 'dataMap') {
      nodes.push(
        this.textField(fkT('panel.dataKey'), configs.optionsPath, (value) =>
          this.emitConfigs({ optionsPath: value })
        )
      );
    }

    if (source === 'remote') {
      nodes.push(
        this.textField(fkT('panel.url'), configs.optionsUrl, (value) =>
          this.emitConfigs({ optionsUrl: value })
        ),
        this.textField(fkT('panel.responsePath'), configs.optionsPath, (value) =>
          this.emitConfigs({ optionsPath: value || undefined })
        ),
        <label class="fk-props__field">
          <span class="fk-props__label">{fkT('panel.headers')}</span>
          <textarea
            class="fk-props__input fk-props__input--textarea"
            placeholder={'Authorization: Bearer {token}'}
            onChange={(event) =>
              this.emitConfigs({
                optionsHeaders:
                  (event.target as HTMLTextAreaElement).value || undefined,
              })
            }
          >
            {(configs.optionsHeaders as string) ?? ''}
          </textarea>
        </label>,
        this.textField(fkT('panel.searchParam'), configs.searchParam, (value) =>
          this.emitConfigs({ searchParam: value || undefined })
        )
      );
    }

    if (source === 'js') {
      nodes.push(
        <label class="fk-props__field">
          <span class="fk-props__label">Code</span>
          <fk-code-editor completions={this.fields}
            value={(configs.optionsCode as string) ?? ''}
            placeholder="return dataMap.country === 'BJ' ? ['Cotonou'] : ['Paris'];"
            onCodeChange={(event) => this.emitConfigs({ optionsCode: event.detail })}
          />
        </label>
      );
    }

    if (source === 'catalog') {
      if (!this.catalogsRequested) this.loadCatalogs();
      nodes.push(...this.catalogFields((configs.optionsRef as string) ?? ''));
    }

    if (source === 'remote' || source === 'js' || source === 'catalog') {
      nodes.push(
        this.textField(fkT('panel.labelKey'), configs.labelKey, (value) =>
          this.emitConfigs({ labelKey: value })
        ),
        this.textField(fkT('panel.valueKey'), configs.valueKey, (value) =>
          this.emitConfigs({ valueKey: value })
        )
      );
    }

    return nodes;
  }

  /** The list, then what each of its filters follows; the written address stays within reach. */
  private catalogFields(ref: string): VNode[] {
    const written = (
      <input
        class="fk-props__input"
        type="text"
        value={ref}
        onChange={(event) =>
          this.emitConfigs({ optionsRef: (event.target as HTMLInputElement).value.trim() })
        }
      />
    );
    // A host that lists no catalog leaves its author the address alone.
    if (!this.catalogs.length) {
      return [
        <label class="fk-props__field">
          <span class="fk-props__label">{fkT('panel.optionsRef')}</span>
          {written}
        </label>,
      ];
    }

    const parts = parseOptionsRef(ref);
    const catalog = this.catalogs.find((entry) => entry.ref === parts.catalog);
    const filters = [...new Set([...(catalog?.filters ?? []), ...Object.keys(parts.filters)])];
    return [
      <label class="fk-props__field">
        <span class="fk-props__label">{fkT('panel.catalog')}</span>
        <select
          class="fk-props__input"
          data-catalog=""
          onChange={(event) =>
            this.chooseCatalog((event.target as HTMLSelectElement).value, parts)
          }
        >
          <option value="" selected={!ref}>
            {fkT('panel.catalog.choose')}
          </option>
          {ref && !catalog ? (
            <option value={parts.catalog} selected={true}>
              {parts.catalog}
            </option>
          ) : null}
          {this.catalogs.map((entry) => (
            <option value={entry.ref} selected={entry === catalog}>
              {entry.label}
            </option>
          ))}
        </select>
        {catalog?.description ? (
          <span class="fk-props__help">{catalog.description}</span>
        ) : null}
      </label>,
      ...filters.map((name) => this.filterField(name, parts)),
      <details class="fk-props__advanced">
        <summary>{fkT('panel.catalog.address')}</summary>
        <label class="fk-props__field">
          <span class="fk-props__label">{fkT('panel.optionsRef')}</span>
          {written}
        </label>
      </details>,
    ];
  }

  /** Another list starts from its own filters: those it shares with the former one stay. */
  private chooseCatalog(ref: string, former: OptionsRefParts) {
    const accepted = this.catalogs.find((entry) => entry.ref === ref)?.filters ?? [];
    const filters = Object.fromEntries(
      Object.entries(former.filters).filter(([name]) => accepted.includes(name))
    );
    this.emitConfigs({ optionsRef: ref && writeOptionsRef({ catalog: ref, filters }) });
  }

  private setFilter(parts: OptionsRefParts, name: string, filter?: OptionsFilter) {
    const filters = { ...parts.filters };
    if (filter) filters[name] = filter;
    else delete filters[name];
    this.emitConfigs({ optionsRef: writeOptionsRef({ ...parts, filters }) });
  }

  /** One filter of the list: everything, the answer to a field of the form, or one value. */
  private filterField(name: string, parts: OptionsRefParts): VNode {
    const filter = parts.filters[name];
    const field = filter && 'field' in filter ? filter.field : undefined;
    const value = filter && 'value' in filter ? filter.value : undefined;
    const label = this.catalogs.find((entry) => entry.ref === name)?.label ?? name;
    const answers = this.answers.filter((answer) => answer.key !== this.brick.configs?.key);
    if (field && !answers.some((answer) => answer.key === field)) {
      answers.push({ key: field, label: field });
    }
    // The values of a filter are those of the list of the same name, when there is one.
    const values = this.valuesOf(name);
    const typed = !values.length;
    const known = value === undefined || values.some((option) => option.value === value);

    return (
      <div class="fk-props__field" data-filter={name}>
        <label class="fk-props__field">
          <span class="fk-props__label">
            {fkT('panel.filter').replace('{name}', label)}
          </span>
          <select
            class="fk-props__input"
            onChange={(event) => {
              const chosen = (event.target as HTMLSelectElement).value;
              const at = chosen.indexOf(':');
              const kind = chosen.slice(0, at);
              const rest = chosen.slice(at + 1);
              if (kind === 'typed') this.typedFilter = `${this.path}/${name}`;
              else this.typedFilter = undefined;
              this.setFilter(
                parts,
                name,
                kind === 'field' ? { field: rest } : kind === 'value' ? { value: rest } : undefined
              );
            }}
          >
            <option value="" selected={!filter}>
              {fkT('panel.filter.all')}
            </option>
            {answers.length ? (
              <optgroup label={fkT('panel.filter.answer')}>
                {answers.map((answer) => (
                  <option value={`field:${answer.key}`} selected={answer.key === field}>
                    {answer.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {typed ? (
              <option
                value="typed:"
                selected={value !== undefined || (!filter && this.typedFilter === `${this.path}/${name}`)}
              >
                {fkT('panel.filter.typed')}
              </option>
            ) : (
              <optgroup label={fkT('panel.filter.value')}>
                {known ? null : (
                  <option value={`value:${value}`} selected={true}>
                    {value}
                  </option>
                )}
                {values.map((option) => (
                  <option value={`value:${option.value}`} selected={option.value === value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        {typed && (value !== undefined || (!filter && this.typedFilter === `${this.path}/${name}`)) ? (
          <input
            class="fk-props__input"
            type="text"
            aria-label={fkT('panel.filter.typed')}
            value={value ?? ''}
            onChange={(event) =>
              this.setFilter(parts, name, { value: (event.target as HTMLInputElement).value.trim() })
            }
          />
        ) : null}
      </div>
    );
  }

  private valuesOf(catalog: string): SelectOption[] {
    if (!this.catalogs.some((entry) => entry.ref === catalog)) return [];
    if (!(catalog in this.filterValues)) {
      this.filterValues[catalog] = [];
      Promise.resolve(services.optionSourceService?.fetchOptions(catalog))
        .then((rows) => {
          const options = normalizeOptions(rows).filter((option) => !option.retired);
          this.filterValues = { ...this.filterValues, [catalog]: options };
        })
        .catch(() => undefined);
    }
    return this.filterValues[catalog];
  }

  private renderConfigTab() {
    const { configs, id } = this.brick;
    const isInput = this.brick.type === 'input';

    return (
      <section class="fk-props__section">
        {this.textField(fkT('panel.key'), configs?.key, (value) =>
          this.emitConfigs({ key: value })
        )}
        {id === 'image' || id === 'divider'
          ? null
          : this.localizedField(fkT(id === 'alert' ? 'panel.title' : 'panel.label'), configs?.label, (value) =>
              this.writeTextConfig('label', value)
            )}
        {configs && id !== 'alert' && id !== 'divider'
          ? this.localizedField(fkT(id === 'heading' ? 'panel.subtitle' : id === 'image' ? 'panel.caption' : 'panel.description'), configs.description, (value) =>
              this.writeTextConfig('description', value)
            )
          : null}
        {isInput
          ? [
              this.localizedField(
                fkT('panel.placeholder'),
                configs?.placeholder,
                (value) => this.writeTextConfig('placeholder', value)
              ),
              this.textField(fkT('panel.prefix'), configs?.prefix, (value) =>
                this.emitConfigs({ prefix: value || undefined })
              ),
              this.textField(fkT('panel.suffix'), configs?.suffix, (value) =>
                this.emitConfigs({ suffix: value || undefined })
              ),
            ]
          : null}
        {this.contentSettings()}
        {this.countrySettings()}
        {configs && 'specRef' in configs
          ? this.textField(
              fkTOr('panel.specRef', 'Referenced form (specRef)'),
              configs.specRef,
              (value) => this.emitConfigs({ specRef: value })
            )
          : null}
        {configs && 'mask' in configs
          ? this.textField(
              fkTOr('panel.mask', 'Input mask (9=digit, a=letter, *=any)'),
              configs.mask,
              (value) => this.emitConfigs({ mask: value })
            )
          : null}
        {configs && 'searchUrl' in configs
          ? [
              this.textField(fkTOr('panel.searchUrl', 'Geocoding URL ({q} = query)'), configs.searchUrl, (value) =>
                this.emitConfigs({ searchUrl: value })
              ),
              this.textField(fkTOr('panel.countryCodes', 'Country codes (bj, tg)'), configs.countryCodes, (value) =>
                this.emitConfigs({ countryCodes: value })
              ),
            ]
          : null}
        {configs && 'layerUrl' in configs
          ? [
              this.textField(fkTOr('panel.layerUrl', 'Reference layer URL (GeoJSON)'), configs.layerUrl, (value) =>
                this.emitConfigs({ layerUrl: value })
              ),
              this.textField(fkTOr('panel.codeProperty', 'Code property'), configs.codeProperty, (value) =>
                this.emitConfigs({ codeProperty: value || 'code' })
              ),
              this.textField(fkTOr('panel.nameProperty', 'Name property'), configs.nameProperty, (value) =>
                this.emitConfigs({ nameProperty: value || 'name' })
              ),
            ]
          : null}
        {configs && 'idFormat' in configs
          ? this.textField(fkTOr('panel.idFormat', 'Identifier format (fr-nir, bj-npi, digits-10…)'), configs.idFormat, (value) =>
              this.emitConfigs({ idFormat: value })
            )
          : null}
        {configs && 'currencies' in configs
          ? [
              this.textField(fkTOr('panel.currencies', 'Currencies offered (XOF, EUR, USD)'), configs.currencies, (value) =>
                this.emitConfigs({ currencies: value })
              ),
              this.textField(fkTOr('panel.currency', 'Default currency'), configs.currency, (value) =>
                this.emitConfigs({ currency: value.toUpperCase() })
              ),
            ]
          : null}
        {configs && 'slotsUrl' in configs
          ? [
              this.textField(fkTOr('panel.slotsUrl', 'Slots URL (empty = opening rules)'), configs.slotsUrl, (value) => this.emitConfigs({ slotsUrl: value })),
              this.textField(fkTOr('panel.slotDays', 'Open days (1 = Monday … 7 = Sunday)'), configs.days, (value) => this.emitConfigs({ days: value })),
              this.textField(fkTOr('panel.slotFrom', 'Opens at'), configs.from, (value) => this.emitConfigs({ from: value })),
              this.textField(fkTOr('panel.slotTo', 'Closes at'), configs.to, (value) => this.emitConfigs({ to: value })),
              this.textField(fkTOr('panel.slotDuration', 'Slot length (minutes)'), configs.duration, (value) => this.emitConfigs({ duration: value === '' ? undefined : Number(value) })),
              this.textField(fkTOr('panel.slotHorizon', 'Bookable days ahead'), configs.horizonDays, (value) => this.emitConfigs({ horizonDays: value === '' ? undefined : Number(value) })),
              this.textField(fkTOr('panel.slotNotice', 'Notice (hours)'), configs.noticeHours, (value) => this.emitConfigs({ noticeHours: value === '' ? undefined : Number(value) })),
              this.textField(fkTOr('panel.slotExclude', 'Closed dates (YYYY-MM-DD, comma-separated)'), configs.exclude, (value) => this.emitConfigs({ exclude: value })),
            ]
          : null}
        {configs && 'family' in configs
          ? [
              this.textField(fkTOr('panel.family', 'Measure family (length, area, mass, volume, duration)'), configs.family, (value) =>
                this.emitConfigs({ family: value })
              ),
              this.textField(fkTOr('panel.units', 'Units offered (ids, comma-separated; empty = all)'), configs.units, (value) =>
                this.emitConfigs({ units: value })
              ),
              this.textField(fkTOr('panel.unit', 'Default unit'), configs.unit, (value) => this.emitConfigs({ unit: value })),
            ]
          : null}
        {configs && 'plateFormat' in configs
          ? this.textField(fkTOr('panel.plateFormat', 'Plate format (fr, bj, ci, sn, generic)'), configs.plateFormat, (value) =>
              this.emitConfigs({ plateFormat: value })
            )
          : null}
        {configs && 'registryFormat' in configs
          ? this.textField(fkTOr('panel.registryFormat', 'Registration format (ohada-rccm, fr-rcs, generic)'), configs.registryFormat, (value) =>
              this.emitConfigs({ registryFormat: value })
            )
          : null}
        {configs && 'readUrl' in configs
          ? [
              this.textField(fkTOr('panel.readUrl', 'Reader URL (empty = host default)'), configs.readUrl, (value) => this.emitConfigs({ readUrl: value })),
              <label class="fk-props__field">
                <span class="fk-props__label">{fkTOr('panel.documentFields', 'Fields to read (key|Label per line)')}</span>
                <textarea
                  class="fk-props__input fk-props__input--textarea"
                  onChange={(event) => this.emitConfigs({ fields: (event.target as HTMLTextAreaElement).value })}
                >
                  {typeof configs.fields === 'string' ? configs.fields : ''}
                </textarea>
              </label>,
              <label class="fk-props__field">
                <span class="fk-props__label">{fkTOr('panel.documentFills', 'Fill the form (field=formKey per line)')}</span>
                <textarea
                  class="fk-props__input fk-props__input--textarea"
                  onChange={(event) => this.emitConfigs({ fills: (event.target as HTMLTextAreaElement).value })}
                >
                  {typeof configs.fills === 'string' ? configs.fills : ''}
                </textarea>
              </label>,
              this.textField(fkTOr('panel.documentLanguage', 'Document language (fr, en…)'), configs.language, (value) => this.emitConfigs({ language: value })),
              this.textField(fkTOr('panel.accept', 'Accepted files'), configs.accept, (value) => this.emitConfigs({ accept: value })),
              this.textField(fkTOr('panel.uploadUrl', 'Upload URL'), configs.uploadUrl, (value) => this.emitConfigs({ uploadUrl: value })),
            ]
          : null}
        {configs && 'tileUrl' in configs
          ? [
              this.textField(fkTOr('panel.center', 'Initial center (lat, lng)'), configs.center, (value) =>
                this.emitConfigs({ center: value })
              ),
              this.textField(fkTOr('panel.zoom', 'Initial zoom'), configs.zoom, (value) =>
                this.emitConfigs({ zoom: value === '' ? undefined : Number(value) })
              ),
              this.textField(fkTOr('panel.height', 'Height (px)'), configs.height, (value) =>
                this.emitConfigs({ height: value === '' ? undefined : Number(value) })
              ),
              this.textField(fkTOr('panel.tileUrl', 'Tile URL'), configs.tileUrl, (value) =>
                this.emitConfigs({ tileUrl: value })
              ),
              'shape' in configs
                ? this.textField(fkTOr('panel.shape', 'Shape (polygon or line)'), configs.shape, (value) =>
                    this.emitConfigs({ shape: value === 'line' ? 'line' : 'polygon' })
                  )
                : null,
            ]
          : null}
        {configs && 'accept' in configs
          ? this.textField(
              fkTOr('panel.accept', 'Accepted file types'),
              configs.accept,
              (value) => this.emitConfigs({ accept: value })
            )
          : null}
        {configs && 'uploadUrl' in configs
          ? this.textField(
              fkTOr('panel.uploadUrl', 'Upload URL'),
              configs.uploadUrl,
              (value) => this.emitConfigs({ uploadUrl: value })
            )
          : null}
        {this.optionsFields()}
        {isInput ? [this.startingDates(), this.calculationField()] : null}
        {this.answerSettings()}
        {Object.entries({ ...configs, ...this.switches() })
          .filter(([, value]) => typeof value === 'boolean')
          .map(([key, value]) => (
            <label class="fk-props__field fk-props__field--inline" key={key}>
              <input
                type="checkbox"
                checked={value === true}
                onChange={(event) =>
                  this.emitConfigs({
                    [key]: (event.target as HTMLInputElement).checked,
                  })
                }
              />
              <span class="fk-props__label">
                {fkTOr(`panel.cfg.${key}`, key)}
              </span>
            </label>
          ))}
        {configs && 'content' in configs ? (
this.localizedField(
            fkT('panel.content'),
            configs.content,
            (value) => this.writeTextConfig('content', value),
            true
          )
        ) : null}
      </section>
    );
  }

  private contentSettings(): VNode[] {
    const { id, configs } = this.brick;
    const text = (key: string, label: string) =>
      this.localizedField(fkT(label), configs?.[key], (value) => this.writeTextConfig(key, value));
    switch (id) {
      case 'heading':
        return [
          this.choiceField('level', fkT('panel.level'), String(configs?.level ?? 2), ['1', '2', '3', '4'].map((level) => [level, `H${level}`]), Number),
        ];
      case 'content':
        return [
          this.choiceField('format', fkT('panel.format'), configs?.format, [
            ['', fkT('panel.format.plain')],
            ['markdown', fkT('panel.format.markdown')],
            ['html', fkT('panel.format.html')],
          ]),
        ];
      case 'alert':
        return [
          this.choiceField('variant', fkT('panel.variant'), configs?.variant, ['info', 'warning', 'success', 'danger'].map((kind) => [kind, fkT(`alert.${kind}`)])),
        ];
      case 'image':
        return [
          this.textField(fkT('panel.src'), configs?.src, (value) => this.emitConfigs({ src: value.trim() })),
          ...(configs?.decorative === true ? [] : [text('alt', 'panel.alt')]),
          this.textField(fkT('panel.width'), configs?.width, (value) => this.emitConfigs({ width: value.trim() })),
        ];
      case 'yes-no':
        return [text('yesLabel', 'panel.yesLabel'), text('noLabel', 'panel.noLabel')];
      default:
        return [];
    }
  }

  private countrySettings(): VNode[] {
    const { id, configs } = this.brick;
    const picker = id === 'phone' && configs?.countryPicker === true;
    if (id === 'rating') {
      return [this.textField(fkT('panel.stars'), configs?.stars, (value) => this.emitConfigs({ stars: ratingStars({ stars: value }) }))];
    }
    if (id !== 'country' && !picker) return [];
    const codes = (key: string) =>
      this.textField(fkT(`panel.${key}`), configs?.[key], (value) => this.emitConfigs({ [key]: parseCountryList(value).join(', ') }));
    return [...(picker ? [codes('defaultCountry')] : []), codes('countries'), codes('preferredCountries')];
  }

  /** The switches every brick of its kind has, those its settings do not hold yet included. */
  private switches(): Record<string, boolean> {
    const { type, id, configs } = this.brick;
    return {
      ...(type === 'input' && TYPED_TEXTS.has(id) ? { trim: configs?.trim === true } : {}),
      ...(type === 'input' && id === 'number' ? { thousands: configs?.thousands === true } : {}),
      ...(type === 'input' && id === 'phone' ? { countryPicker: configs?.countryPicker === true } : {}),
      clearWhenHidden: configs?.clearWhenHidden === true,
    };
  }

  /** How the answer is written, when it is checked, and what its messages call it. */
  private answerSettings(): VNode[] {
    const { type, id, configs } = this.brick;
    const isRoot = this.path === '0';
    const isField = type === 'input' || type === 'collection';
    return [
      type === 'input' && TYPED_TEXTS.has(id)
        ? this.choiceField('textCase', fkT('panel.textCase'), configs?.textCase, [
            ['', fkT('panel.textCase.typed')],
            ['upper', fkT('panel.textCase.upper')],
            ['lower', fkT('panel.textCase.lower')],
          ])
        : null,
      isField || isRoot
        ? this.choiceField('validateOn', fkT('panel.validateOn'), configs?.validateOn, [
            ...(isRoot ? [] : [['', fkT('panel.validateOn.form')]]),
            [isRoot ? '' : 'change', fkT('panel.validateOn.change')],
            ['blur', fkT('panel.validateOn.blur')],
            ['submit', fkT('panel.validateOn.submit')],
          ] as [string, string][])
        : null,
      isField
        ? this.localizedField(fkT('panel.errorLabel'), configs?.errorLabel, (value) =>
            this.writeTextConfig('errorLabel', value)
          )
        : null,
    ].filter((node): node is VNode => node !== null);
  }

  private choiceField(name: string, label: string, value: unknown, choices: string[][], read: (choice: string) => unknown = (choice) => choice || undefined): VNode {
    return (
      <label class="fk-props__field">
        <span class="fk-props__label">{label}</span>
        <select
          class="fk-props__input"
          data-setting={name}
          onChange={(event) => this.emitConfigs({ [name]: read((event.target as HTMLSelectElement).value) })}
        >
          {choices.map(([choice, text]) => (
            <option value={choice} selected={choice === ((value as string) ?? '')}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }

  /** A date can start at today, some days away, or at a date of its own. */
  private startingDates(): VNode[] {
    const kind = momentKindOf(this.brick.id);
    if (!kind) return [];
    const value = this.brick.configs?.defaultValue;
    const start = { base: kind === 'time' ? 'now' : 'today' };
    const row = (label: string, current: unknown, write: (next: unknown) => void) => (
      <div class="fk-props__vrule" data-default="">
        <label class="fk-props__field fk-props__field--inline">
          <input
            type="checkbox"
            checked={!!current}
            onChange={(event) => write((event.target as HTMLInputElement).checked ? start : undefined)}
          />
          <span class="fk-props__label">{label}</span>
        </label>
        {current ? limitField(current, kind, [], undefined, write) : null}
      </div>
    );
    if (this.brick.id !== 'date-range') {
      return [row(fkT('panel.default'), value, (next) => this.emitConfigs({ defaultValue: next }))];
    }
    const ends = (value ?? {}) as Record<string, unknown>;
    return (['from', 'to'] as const).map((end) =>
      row(`${fkT('panel.default')} (${fkT(`range.${end}`)})`, ends[end], (next) => {
        const { [end]: _former, ...others } = ends;
        const written = next === undefined ? others : { ...others, [end]: next };
        this.emitConfigs({ defaultValue: Object.keys(written).length ? written : undefined });
      })
    );
  }

  private calculationField(): VNode {
    const calculation = calculationOf(this.brick);
    const open = calculation !== undefined || this.opened.calculate;
    const write = (patch: Record<string, unknown>) => {
      const { logic, manual, decimals } = { ...calculation, ...patch } as Record<string, unknown>;
      this.emitConfigs({
        calculate:
          logic === undefined
            ? undefined
            : { logic, ...(manual ? { manual } : {}), ...(decimals === undefined ? {} : { decimals }) },
      });
    };
    return (
      <div class="fk-props__vrule" data-calculate="">
        <label class="fk-props__field fk-props__field--inline">
          <input
            type="checkbox"
            checked={open}
            onChange={(event) => {
              const checked = (event.target as HTMLInputElement).checked;
              this.opened = { ...this.opened, calculate: checked };
              this.formulaDrafts = { ...this.formulaDrafts, calculate: undefined };
              if (!checked && calculation) this.emitConfigs({ calculate: undefined });
            }}
          />
          <span class="fk-props__label">{fkT('panel.calculate')}</span>
        </label>
        {open
          ? this.formula('calculate', fkT('panel.formula'), calculation?.logic, (logic) => {
              this.opened = { ...this.opened, calculate: true };
              write({ logic });
            })
          : null}
        {calculation ? (
          <label class="fk-props__field fk-props__field--inline">
            <input
              type="checkbox"
              data-manual=""
              checked={calculation.manual === true}
              onChange={(event) => write({ manual: (event.target as HTMLInputElement).checked })}
            />
            <span class="fk-props__label">{fkT('panel.calculate.manual')}</span>
          </label>
        ) : null}
        {calculation && this.brick.dataType === 'number' ? (
          <label class="fk-props__field">
            <span class="fk-props__label">{fkT('panel.calculate.decimals')}</span>
            <input
              class="fk-props__input"
              type="number"
              min="0"
              max="10"
              step="1"
              data-decimals=""
              value={calculation.decimals === undefined ? '' : String(calculation.decimals)}
              onChange={(event) => {
                const raw = (event.target as HTMLInputElement).value;
                write({ decimals: raw === '' ? undefined : Math.min(10, Math.max(0, Math.round(Number(raw)))) });
              }}
            />
          </label>
        ) : null}
      </div>
    );
  }

  /** The answer against another one, or against a formula. */
  private crossCheck(): VNode {
    const own = this.brick.configs?.key;
    const other = this.answers.find(({ key }) => key !== own);
    const indexOf = (value: unknown) =>
      (this.brick.validations ?? []).findIndex((validation) => validation.validator === 'check' && validation.value === value);
    return this.validationRow('check', fkT('panel.check'), {
      start: other ? comparisonLogic('==', other.key) : { '==': [{ var: '_value' }, { var: '_value' }] },
      editor: (value, commit) => {
        const place = `check:${indexOf(value)}`;
        const comparison = this.opened[place] ? undefined : readComparison(value);
        if (!comparison) {
          // Emptied, a check would refuse every answer: the last formula stays until another is written.
          return this.formula(place, fkT('panel.formula'), value, (logic) => logic !== undefined && commit(logic));
        }
        return [
          comparisonField(comparison, this.answers, own, commit),
          <button
            type="button"
            class="fk-props__add"
            data-as-formula=""
            onClick={() => (this.opened = { ...this.opened, [place]: true })}
          >
            {fkT('panel.compare.formula')}
          </button>,
        ];
      },
      more: fkT('panel.check.more'),
    });
  }

  private messageField(index: number, validation: Validation, label = fkT('panel.errorMessage')) {
    return this.localizedField(label, validation.message, (value) =>
      this.patchValidation(index, {
        message: this.localized(validation.message, value) as Validation['message'],
      })
    );
  }

  private validationRow(
    validator: Validator,
    label: string,
    options: {
      /** What the check starts with when it is ticked. */
      start?: unknown;
      /** The control of its value. */
      editor?: (value: unknown, commit: (value: unknown) => void) => VNode | VNode[];
      /** The label of the button that adds one more check of this kind. */
      more?: string;
    } = {}
  ) {
    const rules = (this.brick.validations ?? [])
      .map((validation, index) => ({ validation, index }))
      .filter(({ validation }) => validation.validator === validator);
    const add = () =>
      this.addValidation({
        validator,
        ...(options.start === undefined ? {} : { value: options.start }),
      });

    return (
      <div class="fk-props__vrule" data-validator={validator}>
        <label class="fk-props__field fk-props__field--inline">
          <input
            type="checkbox"
            checked={rules.length > 0}
            onChange={(event) =>
              (event.target as HTMLInputElement).checked
                ? add()
                : this.removeValidations((validation) => validation.validator === validator)
            }
          />
          <span class="fk-props__label">{label}</span>
        </label>
        {rules.map(({ validation, index }) => (
          <div class="fk-props__check" key={index}>
            {options.editor?.(validation.value, (value) => this.patchValidation(index, { value }))}
            {this.messageField(index, validation)}
            {rules.length > 1 ? (
              <button
                type="button"
                class="fk-props__remove"
                onClick={() => this.removeValidations((_, at) => at === index)}
              >
                {fkT('panel.remove')}
              </button>
            ) : null}
          </div>
        ))}
        {rules.length && options.more ? (
          <button type="button" class="fk-props__add" data-add-check={validator} onClick={add}>
            {options.more}
          </button>
        ) : null}
      </div>
    );
  }

  private numberCheck(validator: Validator, label: string, limits: { start?: number; min?: number; max?: number; step?: number | 'any' } = {}) {
    const { start, ...attrs } = limits;
    return this.validationRow(validator, label, {
      start,
      editor: (value, commit) => (
        <input
          class="fk-props__input"
          type="number"
          {...attrs}
          aria-label={label}
          value={value == null ? '' : String(value)}
          onChange={(event) => {
            const raw = (event.target as HTMLInputElement).value;
            commit(raw === '' ? undefined : Number(raw));
          }}
        />
      ),
    });
  }

  private dateChecks(kind: MomentKind): VNode[] {
    const limit = (validator: 'earliest' | 'latest') =>
      this.validationRow(validator, fkT(`panel.${validator}.${kind}`), {
        start: kind === 'time' ? undefined : { base: 'today' },
        editor: (value, commit) => limitField(value, kind, this.answers, this.brick.configs?.key, commit),
        more: fkT('panel.limit.more'),
      });
    return [
      limit('earliest'),
      limit('latest'),
      ...(kind === 'time'
        ? []
        : [
            this.validationRow('closedWeekdays', fkT('panel.closedWeekdays'), {
              start: [6, 7],
              editor: (value, commit) => weekdaysField(value, this.locale, commit),
            }),
            this.validationRow('closedDates', fkT('panel.closedDates'), {
              start: [],
              editor: (value, commit) => closedDatesField(value, this.locale, commit),
            }),
          ]),
    ];
  }

  private renderValidationTab() {
    const { id, configs, type } = this.brick;
    const isFile = id === 'file';
    const dataType = isFile && configs?.multiple === true ? 'array' : this.brick.dataType;
    const moment = momentKindOf(id);
    const whole = { min: 0, step: 1 };
    const [fewest, most] =
      type === 'collection'
        ? [fkT('panel.minRows'), fkT('panel.maxRows')]
        : isFile
          ? [fkT('panel.minFiles'), fkT('panel.maxFiles')]
          : [fkT('panel.minItems'), fkT('panel.maxItems')];

    return (
      <section class="fk-props__section">
        {this.validationRow('required', fkT('panel.required'))}
        {moment ? this.dateChecks(moment) : null}
        {dataType === 'string' && !moment
          ? [
              this.numberCheck('minLength', fkT('panel.minLength')),
              this.numberCheck('maxLength', fkT('panel.maxLength')),
              this.validationRow('pattern', fkT('panel.pattern'), {
                editor: (value, commit) => (
                  <input
                    class="fk-props__input"
                    type="text"
                    placeholder="regex"
                    aria-label={fkT('panel.pattern')}
                    value={(value as string) ?? ''}
                    onChange={(event) => commit((event.target as HTMLInputElement).value || undefined)}
                  />
                ),
                more: fkT('panel.pattern.more'),
              }),
              ...(TYPED_TEXTS.has(id)
                ? [
                    this.numberCheck('minWords', fkT('panel.minWords'), { start: 2, ...whole }),
                    this.numberCheck('maxWords', fkT('panel.maxWords'), { start: 100, ...whole }),
                  ]
                : []),
              this.validationRow('email', fkT('panel.emailFormat')),
              this.validationRow('url', fkT('panel.urlFormat')),
            ]
          : null}
        {dataType === 'number'
          ? [
              this.numberCheck('min', fkT('panel.min')),
              this.numberCheck('max', fkT('panel.max')),
              this.numberCheck('step', fkT('panel.step'), { start: 1, min: 0, step: 'any' }),
              this.numberCheck('decimals', fkT('panel.decimals'), { start: 2, max: 10, ...whole }),
            ]
          : null}
        {dataType === 'array'
          ? [
              this.numberCheck('minItems', fewest, { start: 1, ...whole }),
              this.numberCheck('maxItems', most, { start: 10, ...whole }),
            ]
          : null}
        {this.inOptionsCheck()}
        {isFile ? this.fileChecks() : null}
        {type === 'input' && (dataType === 'string' || dataType === 'number')
          ? this.uniqueCheck()
          : null}
        {type === 'input' ? [this.crossCheck(), this.customCheck()] : null}
      </section>
    );
  }

  /** No other submission holds the answer, but perhaps an earlier one of the same person. */
  private uniqueCheck() {
    return this.validationRow('unique', fkT('panel.unique'), {
      editor: (value, commit) => (
        <label class="fk-props__field">
          <span class="fk-props__label">{fkT('panel.unique.reuse')}</span>
          <select
            class="fk-props__input"
            onChange={(event) => commit((event.target as HTMLSelectElement).value === 'never' ? 'never' : undefined)}
          >
            <option value="own" selected={value !== 'never'}>
              {fkT('panel.unique.own')}
            </option>
            <option value="never" selected={value === 'never'}>
              {fkT('panel.unique.never')}
            </option>
          </select>
          {value === 'never' ? null : <span class="fk-props__help">{fkT('panel.unique.own.help')}</span>}
        </label>
      ),
    });
  }

  /** The answer must be one of the options: only the form's own list can be checked. */
  private inOptionsCheck() {
    const configs = this.brick.configs;
    const isChosen = this.brick.validations?.some(({ validator }) => validator === 'inOptions');
    const hasList = !!listedOptions(this.brick);
    if (!isChosen && (!hasList || !configs || !('options' in configs))) return null;
    return this.validationRow('inOptions', fkT('panel.inOptions'), {
      editor: () => (hasList ? [] : <span class="fk-props__help">{fkT('panel.inOptions.unknown')}</span>),
    });
  }

  private fileChecks(): VNode[] {
    const label = fkT('panel.fileTypes');
    return [
      this.validationRow('fileTypes', label, {
        start: (this.brick.configs?.accept as string) || '.pdf, image/*',
        editor: (value, commit) => (
          <input
            class="fk-props__input"
            type="text"
            placeholder=".pdf, image/*"
            aria-label={label}
            value={(value as string) ?? ''}
            onChange={(event) => commit((event.target as HTMLInputElement).value.trim() || undefined)}
          />
        ),
      }),
      this.numberCheck('maxFileSize', fkT('panel.maxFileSize'), { start: 5, min: 0, step: 'any' }),
    ];
  }

  private customCheck() {
    const index = (this.brick.validations ?? []).findIndex(({ validator }) => validator === 'custom');
    const custom = this.brick.validations?.[index];

    return (
      <div class="fk-props__vrule" data-validator="custom">
        <label class="fk-props__field fk-props__field--inline">
          <input
            type="checkbox"
            checked={!!custom}
            onChange={(event) =>
              (event.target as HTMLInputElement).checked
                ? this.addValidation({ validator: 'custom', customValidator: 'return true;' })
                : this.removeValidations(({ validator }) => validator === 'custom')
            }
          />
          <span class="fk-props__label">{fkT('panel.custom')}</span>
        </label>
        {custom
          ? [
              <fk-code-editor
                completions={this.fields}
                value={custom.customValidator ?? ''}
                placeholder={'return value?.startsWith("BJ-") ? true : "Must start with BJ-";'}
                onCodeChange={(event) => this.patchValidation(index, { customValidator: event.detail })}
              />,
              this.messageField(index, custom, fkT('panel.fallbackMessage')),
            ]
          : null}
      </div>
    );
  }

  private renderStylesTab() {
    return (
      <section class="fk-props__section">
        {Object.entries(this.brick.styles ?? {}).map(([key, value]) => (
          <div class="fk-props__style-row" key={key}>
            <span class="fk-props__style-key">{key}</span>
            <input
              class="fk-props__input fk-props__input--grow"
              type="text"
              value={String(value ?? '')}
              onChange={(event) =>
                this.emitStyles({
                  [key]: (event.target as HTMLInputElement).value,
                })
              }
            />
            <button
              type="button"
              class="fk-props__remove"
              title="Remove style"
              onClick={() => this.emitStyles({ [key]: undefined })}
            >
              ✕
            </button>
          </div>
        ))}
        <div class="fk-props__style-row">
          <input
            class="fk-props__input"
            type="text"
            placeholder={fkT('panel.styleProperty')}
            value={this.newStyleKey}
            onInput={(event) =>
              (this.newStyleKey = (event.target as HTMLInputElement).value)
            }
          />
          <input
            class="fk-props__input fk-props__input--grow"
            type="text"
            placeholder={fkT('panel.styleValue')}
            onChange={(event) => {
              const target = event.target as HTMLInputElement;
              this.addStyle(target.value);
              target.value = '';
            }}
          />
        </div>
      </section>
    );
  }

  render() {
    return (
      <div class="fk-props">
        <header class="fk-props__header">
          <span class="fk-props__type">{this.brick.type}</span>
          <h4 class="fk-props__title">{fkTOr(`brick.${this.brick.id}.name`, this.brick.name)}</h4>
        </header>

        <div class="fk-props__tabs">
          {this.availableTabs().map((tab) => (
            <button
              key={tab.id}
              type="button"
              class={{
                'fk-props__tab': true,
                'fk-props__tab--active': this.activeTab === tab.id,
              }}
              onClick={() => (this.activeTab = tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {this.activeTab === 'config' ? this.renderConfigTab() : null}
        {this.activeTab === 'validation' ? this.renderValidationTab() : null}
        {this.activeTab === 'styles' ? this.renderStylesTab() : null}
        {this.activeTab === 'rules' ? (
          <section class="fk-props__section">
            <fk-rules-editor brick={this.brick} path={this.path} fields={this.fields} />
          </section>
        ) : null}
      </div>
    );
  }
}
