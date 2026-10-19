import { Component, Event, Prop, State, Watch, h } from '@stencil/core';
import type { EventEmitter, VNode } from '@stencil/core';
import { isLocalizedObject } from '@streamline-pulse/formkrafter-core';
import type {
  BrickSpec,
  Validation,
  Validator,
} from '@streamline-pulse/formkrafter-core';
import type {
  BrickConfigsChangeDetail,
  BrickStylesChangeDetail,
  BrickValidationsChangeDetail,
} from '../../utils/events';
import { fkT, fkTOr } from '../../i18n/i18n';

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
  @Prop() locales: string[] = [];
  // The chrome language: the strings come from the shared translation
  // store, and this prop changing is what re-renders them on a switch.
  @Prop() locale?: string;
  @Prop() editLocale?: string;

  @Event() brickConfigsChange!: EventEmitter<BrickConfigsChangeDetail>;
  @Event() brickValidationsChange!: EventEmitter<BrickValidationsChangeDetail>;
  @Event() brickStylesChange!: EventEmitter<BrickStylesChangeDetail>;

  @State() activeTab: PanelTab = 'config';
  @State() newStyleKey = '';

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

    if (this.brick.type === 'input') {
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
      map[this.locales[0]] = current;
    }
    map[this.editLocale ?? this.locales[0]] = value;

    return map;
  }

  private readLocalized(current: unknown): string {
    if (isLocalizedObject(current)) {
      return current[this.editLocale ?? this.locales[0]] ?? '';
    }

    return (current as string) ?? '';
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

  private validationOf(validator: Validator): Validation | undefined {
    return this.brick.validations?.find(
      (validation) => validation.validator === validator
    );
  }

  private setValidation(
    validator: Validator,
    active: boolean,
    patch: Partial<Validation> = {}
  ) {
    const current = this.validationOf(validator);
    const others = (this.brick.validations ?? []).filter(
      (validation) => validation.validator !== validator
    );

    this.emitValidations(
      active ? [...others, { ...current, validator, ...patch }] : others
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
        <label class="fk-props__field">
          <span class="fk-props__label">{fkT('panel.options')}</span>
          <textarea
            class="fk-props__input fk-props__input--textarea"
            onChange={(event) =>
              this.writeTextConfig(
                'options',
                (event.target as HTMLTextAreaElement).value
              )
            }
          >
            {this.readLocalized(configs.options)}
          </textarea>
        </label>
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
      nodes.push(
        this.textField(fkT('panel.optionsRef'), configs.optionsRef, (value) =>
          this.emitConfigs({ optionsRef: value })
        )
      );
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

  private renderConfigTab() {
    const configs = this.brick.configs;
    const isInput = this.brick.type === 'input';

    return (
      <section class="fk-props__section">
        {this.textField(fkT('panel.key'), configs?.key, (value) =>
          this.emitConfigs({ key: value })
        )}
        {this.textField(fkT('panel.label'), this.readLocalized(configs?.label), (value) =>
          this.writeTextConfig('label', value)
        )}
        {configs
          ? this.textField(fkTOr('panel.description', 'Help text under the field'), this.readLocalized(configs.description), (value) =>
              this.writeTextConfig('description', value)
            )
          : null}
        {isInput
          ? [
              this.textField(
                fkT('panel.placeholder'),
                this.readLocalized(configs?.placeholder),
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
        {configs && 'level' in configs
          ? this.textField(fkTOr('panel.level', 'Heading level (1–4)'), configs.level, (value) =>
              this.emitConfigs({ level: value === '' ? 2 : Number(value) })
            )
          : null}
        {configs && 'src' in configs
          ? [
              this.textField(fkTOr('panel.src', 'Image URL'), configs.src, (value) => this.emitConfigs({ src: value })),
              this.textField(fkTOr('panel.alt', 'Alternative text (read by screen readers)'), this.readLocalized(configs.alt), (value) =>
                this.writeTextConfig('alt', value)
              ),
              this.textField(fkTOr('panel.width', 'Width (px or %, empty = full width)'), configs.width, (value) => this.emitConfigs({ width: value })),
            ]
          : null}
        {configs && 'variant' in configs
          ? this.textField(fkTOr('panel.variant', 'Style (info, warning, success, danger)'), configs.variant, (value) =>
              this.emitConfigs({ variant: value })
            )
          : null}
        {configs && 'stars' in configs
          ? this.textField(fkTOr('panel.ratingMax', 'Number of stars'), configs.stars, (value) =>
              this.emitConfigs({ stars: value === '' ? 5 : Number(value) })
            )
          : null}
        {configs && 'yesLabel' in configs
          ? [
              this.textField(fkTOr('panel.yesLabel', 'Label for “yes”'), this.readLocalized(configs.yesLabel), (value) =>
                this.writeTextConfig('yesLabel', value)
              ),
              this.textField(fkTOr('panel.noLabel', 'Label for “no”'), this.readLocalized(configs.noLabel), (value) =>
                this.writeTextConfig('noLabel', value)
              ),
            ]
          : null}
        {configs && 'defaultCountry' in configs && configs.countryPicker !== false
          ? this.textField(fkTOr('panel.defaultCountry', 'Default country (ISO code: BJ, FR…)'), configs.defaultCountry, (value) =>
              this.emitConfigs({ defaultCountry: value.trim().toUpperCase() })
            )
          : null}
        {configs && 'countries' in configs && configs.countryPicker !== false
          ? [
              this.textField(fkTOr('panel.countries', 'Countries offered (ISO codes, comma-separated; empty = all)'), configs.countries, (value) =>
                this.emitConfigs({ countries: value.toUpperCase() })
              ),
              this.textField(fkTOr('panel.preferredCountries', 'Countries listed first (ISO codes)'), configs.preferredCountries, (value) =>
                this.emitConfigs({ preferredCountries: value.toUpperCase() })
              ),
            ]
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
        {this.brick.id === 'phone' && configs && !('countryPicker' in configs) ? (
          // Un telephone cree avant le choix de l'indicatif : l'activer ajoute ses reglages.
          <label class="fk-props__field fk-props__field--inline">
            <input
              type="checkbox"
              checked={false}
              onChange={(event) =>
                (event.target as HTMLInputElement).checked &&
                this.emitConfigs({ countryPicker: true, defaultCountry: 'BJ', countries: '', preferredCountries: 'BJ, TG, CI, SN, BF, NE, FR' })
              }
            />
            <span class="fk-props__label">{fkTOr('panel.cfg.countryPicker', 'Country code picker (stores +229…)')}</span>
          </label>
        ) : null}
        {Object.entries(configs ?? {})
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
          <label class="fk-props__field">
            <span class="fk-props__label">{fkT('panel.content')}</span>
            <textarea
              class="fk-props__input fk-props__input--textarea"
              onChange={(event) =>
                this.writeTextConfig(
                  'content',
                  (event.target as HTMLTextAreaElement).value
                )
              }
            >
              {this.readLocalized(configs.content)}
            </textarea>
          </label>
        ) : null}
      </section>
    );
  }

  private validationRow(
    validator: Validator,
    label: string,
    valueType?: 'number' | 'text'
  ) {
    const rule = this.validationOf(validator);

    return (
      <div class="fk-props__vrule">
        <label class="fk-props__field fk-props__field--inline">
          <input
            type="checkbox"
            checked={!!rule}
            onChange={(event) =>
              this.setValidation(
                validator,
                (event.target as HTMLInputElement).checked
              )
            }
          />
          <span class="fk-props__label">{label}</span>
        </label>
        {rule && valueType ? (
          <input
            class="fk-props__input"
            type={valueType}
            placeholder={valueType === 'number' ? 'value' : 'regex'}
            value={rule.value == null ? '' : String(rule.value)}
            onChange={(event) => {
              const raw = (event.target as HTMLInputElement).value;
              this.setValidation(validator, true, {
                value:
                  valueType === 'number'
                    ? raw === ''
                      ? undefined
                      : Number(raw)
                    : raw || undefined,
              });
            }}
          />
        ) : null}
        {rule
          ? this.textField(
              fkT('panel.errorMessage'),
              this.readLocalized(rule.message),
              (value) =>
                this.setValidation(validator, true, {
                  message: this.localized(rule.message, value) as Validation['message'],
                })
            )
          : null}
      </div>
    );
  }

  private renderValidationTab() {
    const dataType = this.brick.dataType;
    const custom = this.validationOf('custom');

    return (
      <section class="fk-props__section">
        {this.validationRow('required', fkT('panel.required'))}
        {dataType === 'string'
          ? [
              this.validationRow('minLength', fkT('panel.minLength'), 'number'),
              this.validationRow('maxLength', fkT('panel.maxLength'), 'number'),
              this.validationRow('pattern', fkT('panel.pattern'), 'text'),
              this.validationRow('email', fkT('panel.emailFormat')),
              this.validationRow('url', fkT('panel.urlFormat')),
            ]
          : null}
        {dataType === 'number'
          ? [
              this.validationRow('min', fkT('panel.min'), 'number'),
              this.validationRow('max', fkT('panel.max'), 'number'),
            ]
          : null}
        {dataType === 'array'
          ? [
              this.validationRow('minItems', fkT('panel.minItems'), 'number'),
              this.validationRow('maxItems', fkT('panel.maxItems'), 'number'),
            ]
          : null}

        <div class="fk-props__vrule">
          <label class="fk-props__field fk-props__field--inline">
            <input
              type="checkbox"
              checked={!!custom}
              onChange={(event) =>
                this.setValidation(
                  'custom',
                  (event.target as HTMLInputElement).checked,
                  { customValidator: custom?.customValidator ?? 'return true;' }
                )
              }
            />
            <span class="fk-props__label">{fkT('panel.custom')}</span>
          </label>
          {custom ? (
            <fk-code-editor completions={this.fields}
              value={custom.customValidator ?? ''}
              placeholder={'return value?.startsWith("BJ-") ? true : "Must start with BJ-";'}
              onCodeChange={(event) =>
                this.setValidation('custom', true, {
                  customValidator: event.detail,
                })
              }
            />
          ) : null}
          {custom
            ? this.textField(
                fkT('panel.fallbackMessage'),
                this.readLocalized(custom.message),
                (value) =>
                  this.setValidation('custom', true, {
                    message: this.localized(custom.message, value) as Validation['message'],
                  })
              )
            : null}
        </div>
      </section>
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
