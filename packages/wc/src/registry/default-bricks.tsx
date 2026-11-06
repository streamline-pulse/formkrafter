import { h } from '@stencil/core';
import type { VNode } from '@stencil/core';
import { createBrick } from './create-brick';
import { getBrick, registerBricks } from './registry';
import { asInlineStyle } from '../utils/style';
import { normalizeOptions } from '../utils/options';
import { applyMask } from '../utils/mask';
import { fkT, fkTOr } from '../i18n/i18n';
import {
  collectRecapItems,
  resolveLocalizedText, parseMrz, formatIban,
  parseDocumentFields,
  parseDocumentFills,
  documentFillPatch,
  measureFamilyOf,
  measureUnits,
  measureValue,
  formatPlate,
  formatCompanyRegistry,
  parseMarkdown,
  parseInlineMarkdown,
  safeImageSrc,
  listCountries,
} from '@streamline-pulse/formkrafter-core';
import type { SlotRules } from '@streamline-pulse/formkrafter-core';
import type { BrickSpec, InlineNode, RecapItem } from '@streamline-pulse/formkrafter-core';
import type { WcBrickProps } from './create-brick';

// Une valeur objet ou liste dans un champ texte (reglage enregistre en JSON)
// s'affiche en JSON lisible au lieu de « [object Object] ».
const textValue = (data: unknown, pretty = false): string => {
  if (data === null || data === undefined) return '';
  if (typeof data === 'object') return pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
  return String(data);
};

const labelOf = (props: WcBrickProps, fallback: string): string =>
  (props.configs?.label as string) ?? props.configs?.key ?? fallback;

const isRequired = (props: WcBrickProps): boolean =>
  props.validations?.some((validation) => validation.validator === 'required') ===
  true;

const labelNode = (props: WcBrickProps, fallback: string): VNode =>
  isRequired(props) ? (
    <span class="fk-field__label">
      {labelOf(props, fallback)}
      <span class="fk-field__required" aria-hidden="true">
        *
      </span>
      <span class="fk-visually-hidden">{fkT('field.required')}</span>
    </span>
  ) : (
    <span class="fk-field__label">{labelOf(props, fallback)}</span>
  );

const adorned = (props: WcBrickProps, control: VNode): VNode => {
  const prefix = props.configs?.prefix as string | undefined;
  const suffix = props.configs?.suffix as string | undefined;
  if (!prefix && !suffix) return control;

  return (
    <div class="fk-adorned">
      {prefix ? <span class="fk-adorned__affix">{prefix}</span> : null}
      {control}
      {suffix ? <span class="fk-adorned__affix">{suffix}</span> : null}
    </div>
  );
};

const fieldError = (props: WcBrickProps): VNode | null =>
  props.error ? (
    <span class="fk-field__error" role="alert">
      {props.error}
    </span>
  ) : null;

const lock = (
  props: WcBrickProps,
  readonlyCapable: boolean
): Record<string, unknown> => {
  if (props.editable) return { disabled: true };

  if (props.readOnly) {
    return readonlyCapable
      ? { readOnly: true, 'aria-readonly': 'true' }
      : { disabled: true, 'aria-readonly': 'true' };
  }

  return { disabled: props.disabled === true };
};

const invalidAttr = (
  props: WcBrickProps
): { 'aria-invalid'?: string; 'aria-required'?: string } => ({
  ...(props.error ? { 'aria-invalid': 'true' } : {}),
  ...(isRequired(props) ? { 'aria-required': 'true' } : {}),
});

const isFlagged = (props: WcBrickProps): boolean =>
  props.review ? props.review.value.incorrect === true : props.annotation?.incorrect === true;

const fieldClass = (props: WcBrickProps, extra = ''): string =>
  ['fk-field', extra, isFlagged(props) ? 'fk-field--flagged' : ''].filter(Boolean).join(' ');

// Under a field: the reviewer's controls (review mode), or the note left for
// whoever corrects the value (annotated render). Nothing when neither applies.
const previousNote = (props: WcBrickProps): VNode | null => {
  const note = props.note;
  if (!note || (note.incorrect !== true && !note.comment)) return null;
  return (
    <div class="fk-review fk-review--previous" role="note">
      <span class="fk-review__badge">{fkT('review.previous')}</span>
      {note.comment ? <p class="fk-review__text">{note.comment}</p> : null}
    </div>
  );
};

const fieldNote = (props: WcBrickProps): VNode | null => {
  const inner = fieldNoteInner(props);
  const previous = previousNote(props);
  if (!inner && !previous) return null;
  return (
    <div class="fk-field__notes">
      {previous}
      {inner}
    </div>
  );
};

const fieldNoteInner = (props: WcBrickProps): VNode | null => {
  const review = props.review;
  if (review) {
    const flagged = review.value.incorrect === true;
    return (
      <div class="fk-review">
        <label class="fk-review__flag">
          <input
            type="checkbox"
            class="fk-field__checkbox"
            checked={flagged}
            onChange={(event) =>
              review.onChange({
                ...review.value,
                incorrect: (event.target as HTMLInputElement).checked,
              })
            }
          />
          <span>{fkT('review.incorrect')}</span>
        </label>
        {flagged ? (
          <textarea
            class="fk-field__input fk-review__comment"
            rows={2}
            placeholder={fkT('review.comment')}
            aria-label={fkT('review.comment')}
            value={review.value.comment ?? ''}
            onInput={(event) =>
              review.onChange({
                ...review.value,
                comment: (event.target as HTMLTextAreaElement).value,
              })
            }
          />
        ) : null}
      </div>
    );
  }

  const annotation = props.annotation;
  if (!annotation || (annotation.incorrect !== true && !annotation.comment)) return null;
  return (
    <div class="fk-review fk-review--note" role="note">
      {annotation.incorrect === true ? (
        <span class="fk-review__badge">{fkT('review.flagged')}</span>
      ) : null}
      {annotation.comment ? <p class="fk-review__text">{annotation.comment}</p> : null}
    </div>
  );
};

// Aide descriptive sous le champ (`configs.description`, localisable).
const fieldHint = (props: WcBrickProps): VNode | null => {
  const text = resolveLocalizedText(props.configs?.description as never, props.locale);
  return text ? <p class="fk-field__hint">{text}</p> : null;
};

// `fk-field--aligned`: label, one control, hint, error and notes, in that order.
// In a row these children take the row's shared tracks, so controls line up.
const fieldBlock = (props: WcBrickProps, fallback: string, control: VNode): VNode => (
  <div class={fieldClass(props, 'fk-field--aligned')} style={asInlineStyle(props.styles)}>
    {labelNode(props, fallback)}
    {control}
    {fieldHint(props)}
    {fieldError(props)}
    {fieldNote(props)}
  </div>
);

// A <label> may wrap one control only: with a note, the label shrinks to the
// control and the note sits beside it.
const field = (props: WcBrickProps, fallback: string, control: VNode): VNode => {
  const note = fieldNote(props);
  if (!note)
    return (
      <label class={fieldClass(props, 'fk-field--aligned')} style={asInlineStyle(props.styles)}>
        {labelNode(props, fallback)}
        {control}
        {fieldHint(props)}
        {fieldError(props)}
      </label>
    );
  return (
    <div class={fieldClass(props)} style={asInlineStyle(props.styles)}>
      <label class="fk-field__main">
        {labelNode(props, fallback)}
        {control}
      </label>
      {fieldHint(props)}
      {fieldError(props)}
      {note}
    </div>
  );
};

// Variables de gabarit (`{{name}}`) proposees pendant la saisie quand le
// contexte du formulaire en fournit (`_variables`) ; `variables: false` sur
// la brique les coupe.
const withVariables = (props: WcBrickProps, control: VNode): VNode => {
  const variables = props.dataMap?.['_variables'];
  if (!Array.isArray(variables) || variables.length === 0 || props.configs?.variables === false || props.readOnly)
    return control;
  return (
    <div class="fk-variables">
      {control}
      <fk-variable-picker
        variables={variables as { name: string; label?: string }[]}
        onVariablePick={(event: CustomEvent<string>) => props.onDataChange?.(event.detail)}
      ></fk-variable-picker>
    </div>
  );
};

const createTextVariant = (params: {
  id: string;
  name: string;
  inputType: string;
  maskable?: boolean;
}) =>
  createBrick({
    type: 'input',
    dataType: 'string',
    id: params.id,
    name: params.name,
    category: 'Inputs',
    defaultConfigs: params.maskable
      ? { label: params.name, mask: '' }
      : { label: params.name },
    render: (props) =>
      field(
        props,
        params.name,
        adorned(
          props,
          (params.inputType === 'password' ? (control: VNode) => control : (control: VNode) => withVariables(props, control))(
          <input
          {...invalidAttr(props)}
          class="fk-field__input fk-adorned__input"
          type={params.inputType}
          value={textValue(props.data)}
          placeholder={props.configs?.placeholder as string}
          {...lock(props, true)}
          onInput={(event) => {
            const input = event.target as HTMLInputElement;
            const mask = props.configs?.mask as string | undefined;
            const next = mask ? applyMask(input.value, mask) : input.value;
            if (next !== input.value) input.value = next;
            props.onDataChange?.(next);
          }}
          />
          )
        )
      ),
  });

export const textInputBrick = createTextVariant({
  id: 'text',
  name: 'Text',
  inputType: 'text',
  maskable: true,
});
export const emailBrick = createTextVariant({
  id: 'email',
  name: 'Email',
  inputType: 'email',
});
export const passwordBrick = createTextVariant({
  id: 'password',
  name: 'Password',
  inputType: 'password',
});
export const urlBrick = createTextVariant({
  id: 'url',
  name: 'URL',
  inputType: 'url',
});
// Saisie libre d'avant le choix de l'indicatif : les specs sans `countryPicker` la gardent.
const plainPhoneBrick = createTextVariant({
  id: 'phone',
  name: 'Phone',
  inputType: 'tel',
  maskable: true,
});

// Telephone : avec `countryPicker`, un choix du pays (drapeau, nom, indicatif)
// et le numero national ; la valeur est au format international E.164.
export const phoneBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'phone',
  name: 'Phone',
  category: 'Inputs',
  defaultConfigs: {
    label: 'Phone',
    mask: '',
    countryPicker: true,
    defaultCountry: 'BJ',
    countries: '',
    preferredCountries: 'BJ, TG, CI, SN, BF, NE, FR',
  },
  render: (props) =>
    props.configs?.countryPicker !== true
      ? plainPhoneBrick.render(props)
      : fieldBlock(
          props,
          'Phone',
          <fk-phone-input
            value={typeof props.data === 'string' ? props.data : undefined}
            defaultCountry={props.configs?.defaultCountry as string}
            countries={props.configs?.countries}
            preferredCountries={props.configs?.preferredCountries}
            locale={props.locale}
            mask={(props.configs?.mask as string) || undefined}
            placeholder={props.configs?.placeholder as string}
            accessibleLabel={labelOf(props, 'Phone')}
            invalid={!!props.error}
            required={isRequired(props)}
            disabled={props.editable || props.disabled === true}
            readOnly={!props.editable && props.readOnly === true}
            onPhoneChange={(event: CustomEvent<string | undefined>) => {
              event.stopPropagation();
              props.onDataChange?.(event.detail);
            }}
          />
        ),
});

export const textareaBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'textarea',
  name: 'Text area',
  category: 'Inputs',
  defaultConfigs: { label: 'Text area' },
  render: (props) =>
    field(
      props,
      'Text area',
      withVariables(
        props,
        <textarea
          {...invalidAttr(props)}
          class="fk-field__input fk-field__input--textarea"
          value={textValue(props.data, true)}
          placeholder={props.configs?.placeholder as string}
          {...lock(props, true)}
          onInput={(event) =>
            props.onDataChange?.((event.target as HTMLTextAreaElement).value)
          }
        ></textarea>
      )
    ),
});

export const numberBrick = createBrick({
  type: 'input',
  dataType: 'number',
  id: 'number',
  name: 'Number',
  category: 'Inputs',
  defaultConfigs: { label: 'Number' },
  render: (props) =>
    field(
      props,
      'Number',
      adorned(
        props,
        <input
        {...invalidAttr(props)}
        class="fk-field__input fk-adorned__input"
        type="number"
        value={props.data == null ? '' : String(props.data)}
        placeholder={props.configs?.placeholder as string}
        {...lock(props, true)}
        onInput={(event) => {
          const raw = (event.target as HTMLInputElement).value;
          props.onDataChange?.(raw === '' ? undefined : Number(raw));
        }}
        />
      )
    ),
});

export const dateBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'date',
  name: 'Date',
  category: 'Inputs',
  defaultConfigs: { label: 'Date' },
  render: (props) =>
    field(
      props,
      'Date',
      <input
        {...invalidAttr(props)}
        class="fk-field__input"
        type="date"
        value={(props.data as string) ?? ''}
        {...lock(props, true)}
        onInput={(event) => {
          const raw = (event.target as HTMLInputElement).value;
          props.onDataChange?.(raw === '' ? undefined : raw);
        }}
      />
    ),
});

export const selectBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'select',
  name: 'Select',
  category: 'Inputs',
  defaultConfigs: {
    label: 'Select',
    optionsSource: 'static',
    options: 'Option 1\nOption 2',
  },
  render: (props) =>
    fieldBlock(
      props,
      'Select',
      <fk-select-input
        configs={props.configs}
        accessibleLabel={labelOf(props, 'Select')}
        value={(props.data as string) ?? ''}
        {...lock(props, false)}
        invalid={!!props.error}
        dataMap={props.dataMap}
        onSelectValueChange={(
          event: CustomEvent<string | string[] | undefined>
        ) => {
          event.stopPropagation();
          props.onDataChange?.(event.detail);
        }}
      />
    ),
});

export const multiSelectBrick = createBrick({
  type: 'input',
  dataType: 'array',
  id: 'multi-select',
  name: 'Multi select',
  category: 'Inputs',
  defaultConfigs: {
    label: 'Multi select',
    optionsSource: 'static',
    options: 'Option 1\nOption 2\nOption 3',
  },
  render: (props) =>
    fieldBlock(
      props,
      'Multi select',
      <fk-select-input
        configs={props.configs}
        accessibleLabel={labelOf(props, 'Multi select')}
        value={Array.isArray(props.data) ? (props.data as string[]) : []}
        multiple={true}
        {...lock(props, false)}
        invalid={!!props.error}
        dataMap={props.dataMap}
        onSelectValueChange={(
          event: CustomEvent<string | string[] | undefined>
        ) => {
          event.stopPropagation();
          props.onDataChange?.(event.detail);
        }}
      />
    ),
});

export const timeBrick = createTextVariant({
  id: 'time',
  name: 'Time',
  inputType: 'time',
});
export const datetimeBrick = createTextVariant({
  id: 'datetime',
  name: 'Date / Time',
  inputType: 'datetime-local',
});

const staticOptions = (props: {
  configs?: Record<string, unknown>;
}): { label: string; value: string }[] =>
  normalizeOptions(
    props.configs?.options,
    typeof props.configs?.labelKey === 'string' ? props.configs.labelKey : 'label',
    typeof props.configs?.valueKey === 'string' ? props.configs.valueKey : 'value'
  );

export const selectBoxesBrick = createBrick({
  type: 'input',
  dataType: 'array',
  id: 'select-boxes',
  name: 'Select boxes',
  category: 'Inputs',
  defaultConfigs: { label: 'Select boxes', options: 'Option 1\nOption 2\nOption 3' },
  render: (props) => {
    const selected = Array.isArray(props.data) ? (props.data as string[]) : [];

    return (
      <div class={fieldClass(props, 'fk-field--aligned')} style={asInlineStyle(props.styles)}>
        {labelNode(props, 'Select boxes')}
        <div class="fk-radio-group">
          {staticOptions(props).map((option) => (
            <label class="fk-radio" key={option.value}>
              <input
                type="checkbox"
                checked={selected.includes(option.value)}
                {...lock(props, false)}
                onChange={(event) => {
                  const checked = (event.target as HTMLInputElement).checked;
                  const next = checked
                    ? [...selected, option.value]
                    : selected.filter((value) => value !== option.value);
                  props.onDataChange?.(next.length ? next : undefined);
                }}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
        {fieldHint(props)}
        {fieldError(props)}
        {fieldNote(props)}
      </div>
    );
  },
});

export const tagsBrick = createBrick({
  type: 'input',
  dataType: 'array',
  id: 'tags',
  name: 'Tags',
  category: 'Inputs',
  defaultConfigs: { label: 'Tags' },
  render: (props) => {
    const tags = Array.isArray(props.data) ? (props.data as string[]) : [];

    return field(
      props,
      'Tags',
      <div class="fk-tags">
        {tags.map((tag) => (
          <span class="fk-tags__chip" key={tag}>
            {tag}
            <button
              type="button"
              class="fk-tags__remove"
              {...lock(props, false)}
              onClick={() => {
                const next = tags.filter((value) => value !== tag);
                props.onDataChange?.(next.length ? next : undefined);
              }}
            >
              ✕
            </button>
          </span>
        ))}
        <input
          class="fk-tags__input"
          type="text"
          placeholder="Add a tag…"
          {...lock(props, true)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();

            const input = event.target as HTMLInputElement;
            const value = input.value.trim();
            if (!value || tags.includes(value)) return;

            props.onDataChange?.([...tags, value]);
            input.value = '';
          }}
        />
      </div>
    );
  },
});

export const signatureBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'signature',
  name: 'Signature',
  category: 'Inputs',
  defaultConfigs: { label: 'Signature' },
  render: (props) =>
    field(
      props,
      'Signature',
      <fk-signature-input
        value={(props.data as string) ?? undefined}
        {...lock(props, false)}
        onSignatureChange={(event: CustomEvent<string | undefined>) => {
          event.stopPropagation();
          props.onDataChange?.(event.detail);
        }}
      />
    ),
});

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// "lat, lng" dans les configs du builder -> [lat, lng] pour la carte.
const parseCenter = (raw: unknown): [number, number] | undefined => {
  if (Array.isArray(raw) && raw.length === 2 && raw.every((n) => typeof n === 'number')) return [raw[0], raw[1]];
  if (typeof raw !== 'string') return undefined;
  const parts = raw.split(',').map((part) => Number(part.trim()));
  return parts.length === 2 && parts.every((n) => !Number.isNaN(n)) ? [parts[0], parts[1]] : undefined;
};

const geoNumber = (raw: unknown, fallback: number): number => {
  const value = typeof raw === 'string' ? Number(raw) : raw;
  return typeof value === 'number' && !Number.isNaN(value) ? value : fallback;
};

const geoMap = (props: WcBrickProps, mode: 'point' | 'polygon' | 'line'): VNode => (
  <fk-geo-map
    mode={mode}
    value={(props.data as Record<string, unknown> | undefined) as never}
    center={parseCenter(props.configs?.center)}
    zoom={geoNumber(props.configs?.zoom, 6)}
    height={geoNumber(props.configs?.height, 320)}
    tileUrl={typeof props.configs?.tileUrl === 'string' && props.configs.tileUrl ? props.configs.tileUrl : OSM_TILES}
    manual={props.configs?.manual !== false}
    readOnly={props.readOnly === true}
    disabled={props.editable === true || props.disabled === true}
    onGeoChange={(event: CustomEvent<unknown>) => {
      event.stopPropagation();
      props.onDataChange?.(event.detail);
    }}
  ></fk-geo-map>
);

export const geoPointBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'geo-point',
  name: 'Map point',
  category: 'Geo',
  defaultConfigs: { label: 'Location', center: '', zoom: 6, height: 320, tileUrl: OSM_TILES, manual: true },
  // Pas de <label> autour : un clic sur la carte activerait son premier bouton.
  render: (props) => fieldBlock(props, 'Location', geoMap(props, 'point')),
});

export const geoAreaBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'geo-area',
  name: 'Map area',
  category: 'Geo',
  defaultConfigs: { label: 'Area', shape: 'polygon', center: '', zoom: 6, height: 320, tileUrl: OSM_TILES },
  render: (props) => fieldBlock(props, 'Area', geoMap(props, props.configs?.shape === 'line' ? 'line' : 'polygon')),
});

const NOMINATIM_SEARCH = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q={q}';

type AddressValue = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] } | null;
  properties: { label: string; [key: string]: unknown };
};

// Une adresse cherchee chez un geocodeur, stockee avec son point ; la carte
// en dessous permet d'ajuster le point sans perdre l'adresse normalisee.
export const geoAddressBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'geo-address',
  name: 'Address search',
  category: 'Geo',
  defaultConfigs: {
    label: 'Address',
    searchUrl: NOMINATIM_SEARCH,
    countryCodes: '',
    showMap: true,
    center: '',
    zoom: 15,
    height: 220,
    tileUrl: OSM_TILES,
  },
  render: (props) => {
    const value = (props.data ?? undefined) as AddressValue | undefined;
    const showMap = props.configs?.showMap !== false;
    return fieldBlock(
      props,
      'Address',
      <div class="fk-geo-address">
        <fk-address-search
          value={value as never}
          searchUrl={typeof props.configs?.searchUrl === 'string' && props.configs.searchUrl ? props.configs.searchUrl : NOMINATIM_SEARCH}
          countryCodes={typeof props.configs?.countryCodes === 'string' && props.configs.countryCodes ? props.configs.countryCodes : undefined}
          language={props.locale}
          placeholder={props.configs?.placeholder as string | undefined}
          readOnly={props.readOnly === true}
          disabled={props.editable === true || props.disabled === true}
          onAddressChange={(event: CustomEvent<unknown>) => {
            event.stopPropagation();
            props.onDataChange?.(event.detail as AddressValue | undefined);
          }}
        ></fk-address-search>
        {showMap && value?.geometry ? (
          <fk-geo-map
            mode="point"
            value={value.geometry as never}
            manual={false}
            zoom={geoNumber(props.configs?.zoom, 15)}
            height={geoNumber(props.configs?.height, 220)}
            tileUrl={typeof props.configs?.tileUrl === 'string' && props.configs.tileUrl ? props.configs.tileUrl : OSM_TILES}
            readOnly={props.readOnly === true}
            disabled={props.editable === true || props.disabled === true}
            onGeoChange={(event: CustomEvent<unknown>) => {
              event.stopPropagation();
              // Le point se deplace, l'adresse normalisee reste.
              props.onDataChange?.({ ...value, geometry: (event.detail ?? null) as AddressValue['geometry'] });
            }}
          ></fk-geo-map>
        ) : null}
      </div>
    );
  },
});

type ZoneValue = { code: string; name: string };

// Une zone (ou plusieurs avec `multiple`) choisie sur une couche de reference
// GeoJSON : stockee par son code et son nom, pas par sa geometrie.
export const geoLayerBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'geo-layer',
  name: 'Zone on a layer',
  category: 'Geo',
  defaultConfigs: {
    label: 'Zone',
    layerUrl: '',
    codeProperty: 'code',
    nameProperty: 'name',
    multiple: false,
    center: '',
    zoom: 6,
    height: 320,
    tileUrl: OSM_TILES,
  },
  render: (props) => {
    const multiple = props.configs?.multiple === true;
    const raw = props.data;
    const zones: ZoneValue[] = multiple
      ? Array.isArray(raw)
        ? (raw as ZoneValue[])
        : []
      : raw && typeof raw === 'object' && 'code' in (raw as object)
        ? [raw as ZoneValue]
        : [];
    return fieldBlock(
      props,
      'Zone',
      <fk-geo-map
        mode="layer"
        layerUrl={typeof props.configs?.layerUrl === 'string' ? props.configs.layerUrl : undefined}
        layerCodeProperty={typeof props.configs?.codeProperty === 'string' && props.configs.codeProperty ? props.configs.codeProperty : 'code'}
        layerNameProperty={typeof props.configs?.nameProperty === 'string' && props.configs.nameProperty ? props.configs.nameProperty : 'name'}
        selected={zones.map((zone) => zone.code)}
        multiple={multiple}
        center={parseCenter(props.configs?.center)}
        zoom={geoNumber(props.configs?.zoom, 6)}
        height={geoNumber(props.configs?.height, 320)}
        tileUrl={typeof props.configs?.tileUrl === 'string' && props.configs.tileUrl ? props.configs.tileUrl : OSM_TILES}
        readOnly={props.readOnly === true}
        disabled={props.editable === true || props.disabled === true}
        onLayerChange={(event: CustomEvent<unknown>) => {
          event.stopPropagation();
          const picked = event.detail as ZoneValue[];
          props.onDataChange?.(multiple ? picked : picked[0]);
        }}
      ></fk-geo-map>
    );
  },
});

// Identifiant national : un champ texte dont la regle de controle vient de
// `idFormat` (fr-nir, bj-npi, digits-N), appliquee par le schema de validation.
export const nationalIdBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'national-id',
  name: 'National identifier',
  category: 'Identity',
  defaultConfigs: { label: 'National identifier', idFormat: 'digits-10', placeholder: '' },
  render: (props) =>
    field(
      props,
      'National identifier',
      <input
        {...invalidAttr(props)}
        class="fk-field__input"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        value={(props.data as string) ?? ''}
        placeholder={props.configs?.placeholder as string}
        {...lock(props, true)}
        onInput={(event) => props.onDataChange?.((event.target as HTMLInputElement).value)}
      />
    ),
});

type MrzValue = { raw: string; valid: boolean; errors: string[]; documentNumber?: string; nationality?: string; surname?: string; givenNames?: string; birthDate?: string | null; sex?: string; expiryDate?: string | null };

// Zone MRZ : les lignes collees sont lues, les chiffres de controle verifies,
// les champs affiches ; la valeur porte le verdict pour le schema (`mrzValid`).
export const mrzBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'mrz',
  name: 'Travel document (MRZ)',
  category: 'Identity',
  defaultConfigs: { label: 'Travel document' },
  render: (props) => {
    const value = props.data as MrzValue | undefined;
    const parsed = value && 'format' in value ? (value as MrzValue & { format: string }) : undefined;
    const rows: [string, string | null | undefined][] = parsed
      ? [
          [fkT('mrz.documentNumber'), parsed.documentNumber],
          [fkT('mrz.nationality'), parsed.nationality],
          [fkT('mrz.surname'), parsed.surname],
          [fkT('mrz.givenNames'), parsed.givenNames],
          [fkT('mrz.birthDate'), parsed.birthDate],
          [fkT('mrz.sex'), parsed.sex],
          [fkT('mrz.expiryDate'), parsed.expiryDate],
        ]
      : [];
    return fieldBlock(
      props,
      'Travel document',
      <div class="fk-mrz">
        <textarea
          {...invalidAttr(props)}
          class="fk-field__input fk-field__input--textarea fk-mrz__input"
          rows={3}
          spellcheck={false}
          autocomplete="off"
          value={value?.raw ?? ''}
          placeholder={(props.configs?.placeholder as string) || fkT('mrz.placeholder')}
          {...lock(props, true)}
          onInput={(event) => {
            const raw = (event.target as HTMLTextAreaElement).value;
            if (!raw.trim()) return props.onDataChange?.(undefined);
            const result = parseMrz(raw);
            props.onDataChange?.(result ?? { raw, valid: false, errors: ['format'] });
          }}
        ></textarea>
        {value && !parsed ? <p class="fk-mrz__status fk-mrz__status--bad">{fkT('mrz.unreadable')}</p> : null}
        {parsed && !parsed.valid ? (
          <p class="fk-mrz__status fk-mrz__status--bad">
            {fkT('mrz.invalid')} {parsed.errors.join(', ')}
          </p>
        ) : null}
        {parsed ? (
          <dl class={{ 'fk-mrz__fields': true, 'fk-mrz__fields--valid': parsed.valid }}>
            {rows.map(([label, text]) => (
              <div class="fk-mrz__row">
                <dt>{label}</dt>
                <dd>{text ?? '—'}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    );
  },
});

const idInput = (props: WcBrickProps, fallback: string, extra: Record<string, unknown> = {}): VNode =>
  field(
    props,
    fallback,
    <input
      {...invalidAttr(props)}
      class="fk-field__input"
      type="text"
      autocomplete="off"
      value={(props.data as string) ?? ''}
      placeholder={props.configs?.placeholder as string}
      {...extra}
      {...lock(props, true)}
      onInput={(event) => props.onDataChange?.((event.target as HTMLInputElement).value)}
    />
  );

// Identifiant fiscal : meme mecanique que l'identifiant national (idFormat).
export const taxIdBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'tax-id',
  name: 'Tax identifier',
  category: 'Finance',
  defaultConfigs: { label: 'Tax identifier', idFormat: 'bj-ifu', placeholder: '' },
  render: (props) => idInput(props, 'Tax identifier', { inputmode: 'numeric' }),
});

// IBAN : controle ISO 7064 par le schema, groupe par quatre a la sortie du champ.
export const ibanBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'iban',
  name: 'IBAN',
  category: 'Finance',
  defaultConfigs: { label: 'IBAN', placeholder: 'BJ66 BJ06 1010 0100 1441 3900 0769' },
  render: (props) =>
    field(
      props,
      'IBAN',
      <input
        {...invalidAttr(props)}
        class="fk-field__input fk-iban__input"
        type="text"
        autocomplete="off"
        spellcheck={false}
        value={(props.data as string) ?? ''}
        placeholder={props.configs?.placeholder as string}
        {...lock(props, true)}
        onInput={(event) => props.onDataChange?.((event.target as HTMLInputElement).value.toUpperCase())}
        onBlur={(event) => {
          const input = event.target as HTMLInputElement;
          if (input.value.trim()) props.onDataChange?.(formatIban(input.value));
        }}
      />
    ),
});

type MoneyValue = { amount: number; currency: string };

const currenciesOf = (props: WcBrickProps): string[] => {
  const raw = props.configs?.currencies;
  const list = typeof raw === 'string' ? raw.split(',') : Array.isArray(raw) ? raw.map(String) : [];
  const cleaned = list.map((code) => code.trim().toUpperCase()).filter(Boolean);
  return cleaned.length ? cleaned : ['XOF'];
};

// Montant avec devise : { amount, currency }, la devise parmi celles proposees.
export const moneyBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'money',
  name: 'Amount with currency',
  category: 'Finance',
  defaultConfigs: { label: 'Amount', currencies: 'XOF, EUR, USD', currency: 'XOF', placeholder: '' },
  render: (props) => {
    const value = (props.data ?? undefined) as MoneyValue | undefined;
    const currencies = currenciesOf(props);
    const fallback = typeof props.configs?.currency === 'string' && props.configs.currency ? props.configs.currency.toUpperCase() : currencies[0];
    const currency = value?.currency ?? fallback;
    const emit = (amountRaw: string, nextCurrency: string) => {
      if (amountRaw.trim() === '') return props.onDataChange?.(undefined);
      const amount = Number(amountRaw);
      if (Number.isNaN(amount)) return;
      props.onDataChange?.({ amount, currency: nextCurrency });
    };
    return fieldBlock(
      props,
      'Amount',
      <div class="fk-money">
        <input
          {...invalidAttr(props)}
          class="fk-field__input fk-money__amount"
          type="number"
          step="any"
          inputmode="decimal"
          aria-label={fkT('money.amount')}
          value={value?.amount ?? ''}
          placeholder={props.configs?.placeholder as string}
          {...lock(props, true)}
          onInput={(event) => emit((event.target as HTMLInputElement).value, currency)}
        />
        <select
          class="fk-field__input fk-money__currency"
          aria-label={fkT('money.currency')}
          {...lock(props, false)}
          onChange={(event) => {
            const next = (event.target as HTMLSelectElement).value;
            if (value) props.onDataChange?.({ ...value, currency: next });
          }}
        >
          {[...new Set([currency, ...currencies])].map((code) => (
            <option value={code} selected={code === currency}>
              {code}
            </option>
          ))}
        </select>
      </div>
    );
  },
});

const slotRulesOf = (props: WcBrickProps): SlotRules => {
  const c = props.configs ?? {};
  const list = (raw: unknown) => (typeof raw === 'string' ? raw.split(',').map((v) => v.trim()).filter(Boolean) : Array.isArray(raw) ? raw.map(String) : []);
  const num = (raw: unknown) => (raw === '' || raw === undefined || raw === null ? undefined : Number(raw));
  return {
    days: list(c.days).map(Number).filter((n) => n >= 1 && n <= 7),
    from: typeof c.from === 'string' && c.from ? c.from : undefined,
    to: typeof c.to === 'string' && c.to ? c.to : undefined,
    duration: num(c.duration),
    horizonDays: num(c.horizonDays),
    noticeHours: num(c.noticeHours),
    exclude: list(c.exclude),
  };
};

// Rendez-vous : un creneau parmi ceux d'une URL ou des regles d'ouverture ;
// la valeur est { id, start, end }. Les places restantes se gerent cote fournisseur.
export const appointmentBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'appointment',
  name: 'Appointment slot',
  category: 'Time',
  defaultConfigs: {
    label: 'Appointment',
    slotsUrl: '',
    days: '1,2,3,4,5',
    from: '08:00',
    to: '17:00',
    duration: 30,
    horizonDays: 14,
    noticeHours: 0,
    exclude: '',
  },
  render: (props) =>
    fieldBlock(
      props,
      'Appointment',
      <fk-slot-picker
        value={(props.data ?? undefined) as never}
        slotsUrl={typeof props.configs?.slotsUrl === 'string' && props.configs.slotsUrl ? props.configs.slotsUrl : undefined}
        rules={slotRulesOf(props)}
        locale={props.locale}
        readOnly={props.readOnly === true}
        disabled={props.editable === true || props.disabled === true}
        onSlotPick={(event: CustomEvent<unknown>) => {
          event.stopPropagation();
          props.onDataChange?.(event.detail);
        }}
      ></fk-slot-picker>
    ),
});

// Lecture de document : le fichier part chez le lecteur de l'hote (OCR, mise en
// page, modele…), la valeur garde le texte lu et les champs demandes, et
// `fills` reporte ces champs dans d'autres cles du formulaire.
export const documentBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'document',
  name: 'Document reading',
  category: 'Documents',
  defaultConfigs: {
    label: 'Document',
    accept: 'image/*,.pdf',
    capture: true,
    readUrl: '',
    uploadUrl: '',
    keepFile: true,
    fields: '',
    fills: '',
    language: '',
  },
  render: (props) => {
    const fields = parseDocumentFields(props.configs?.fields);
    const fills = parseDocumentFills(props.configs?.fills);
    const context = Object.fromEntries(Object.entries(props.dataMap ?? {}).filter(([key]) => key.startsWith('_')));
    return fieldBlock(
      props,
      'Document',
      <fk-document-reader
        value={(props.data ?? undefined) as never}
        accept={typeof props.configs?.accept === 'string' && props.configs.accept ? props.configs.accept : 'image/*,.pdf'}
        capture={props.configs?.capture !== false}
        readUrl={typeof props.configs?.readUrl === 'string' && props.configs.readUrl ? props.configs.readUrl : undefined}
        uploadUrl={props.configs?.keepFile === false ? undefined : ((props.configs?.uploadUrl as string | undefined) ?? '')}
        keepFile={props.configs?.keepFile !== false}
        fields={fields}
        context={context}
        language={typeof props.configs?.language === 'string' && props.configs.language ? props.configs.language : undefined}
        readOnly={props.readOnly === true}
        disabled={props.editable === true || props.disabled === true}
        onDocumentChange={(event: CustomEvent<{ fields?: Record<string, unknown> } | undefined>) => {
          event.stopPropagation();
          props.onDataChange?.(event.detail);
          const patch = documentFillPatch(event.detail?.fields, fills);
          if (Object.keys(patch).length) props.onDataPatch?.(patch);
        }}
      ></fk-document-reader>
    );
  },
});

type MeasureStored = { value: number; unit: string; base: number };

// Mesure : un nombre et son unite dans une famille (longueur, surface, masse,
// volume, duree) ; la valeur garde l'equivalent en unite de base pour les totaux.
export const measureBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'measure',
  name: 'Measure',
  category: 'Measures',
  defaultConfigs: { label: 'Measure', family: 'area', units: '', unit: '', placeholder: '' },
  render: (props) => {
    const family = measureFamilyOf(props.configs?.family);
    const units = measureUnits(family, props.configs?.units);
    const value = props.data as MeasureStored | undefined;
    const fallback = typeof props.configs?.unit === 'string' && units.some((u) => u.id === props.configs?.unit) ? (props.configs.unit as string) : units[0].id;
    const unit = value?.unit && units.some((u) => u.id === value.unit) ? value.unit : fallback;
    const emit = (raw: string, nextUnit: string) => {
      if (raw.trim() === '') return props.onDataChange?.(undefined);
      const number = Number(raw);
      if (Number.isNaN(number)) return;
      props.onDataChange?.(measureValue(family, number, nextUnit));
    };
    return fieldBlock(
      props,
      'Measure',
      <div class="fk-money fk-measure">
        <input
          {...invalidAttr(props)}
          class="fk-field__input fk-money__amount fk-measure__value"
          type="number"
          step="any"
          inputmode="decimal"
          aria-label={fkT('measure.value')}
          value={value?.value ?? ''}
          placeholder={props.configs?.placeholder as string}
          {...lock(props, true)}
          onInput={(event) => emit((event.target as HTMLInputElement).value, unit)}
        />
        <select
          class="fk-field__input fk-money__currency fk-measure__unit"
          aria-label={fkT('measure.unit')}
          {...lock(props, false)}
          onChange={(event) => {
            const next = (event.target as HTMLSelectElement).value;
            if (value) props.onDataChange?.(measureValue(family, value.value, next));
          }}
        >
          {units.map((item) => (
            <option value={item.id} selected={item.id === unit}>
              {item.symbol}
            </option>
          ))}
        </select>
      </div>
    );
  },
});

// Immatriculation : saisie libre, mise en forme du format a la sortie du champ,
// controle par le schema (`plate-<format>`).
export const vehiclePlateBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'vehicle-plate',
  name: 'Vehicle plate',
  category: 'Registries',
  defaultConfigs: { label: 'Vehicle plate', plateFormat: 'generic', placeholder: '' },
  render: (props) =>
    field(
      props,
      'Vehicle plate',
      <input
        {...invalidAttr(props)}
        class="fk-field__input fk-plate"
        type="text"
        autocomplete="off"
        autocapitalize="characters"
        value={(props.data as string) ?? ''}
        placeholder={props.configs?.placeholder as string}
        {...lock(props, true)}
        onInput={(event) => props.onDataChange?.((event.target as HTMLInputElement).value.toUpperCase())}
        onBlur={(event) => {
          const raw = (event.target as HTMLInputElement).value;
          if (raw.trim()) props.onDataChange?.(formatPlate(String(props.configs?.plateFormat ?? 'generic'), raw));
        }}
      />
    ),
});

// Registre d'entreprise (RCCM OHADA, RCS…) : meme principe, format `registry-<format>`.
export const companyRegistryBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'company-registry',
  name: 'Company registration',
  category: 'Registries',
  defaultConfigs: { label: 'Company registration', registryFormat: 'ohada-rccm', placeholder: '' },
  render: (props) =>
    field(
      props,
      'Company registration',
      <input
        {...invalidAttr(props)}
        class="fk-field__input fk-registry"
        type="text"
        autocomplete="off"
        autocapitalize="characters"
        value={(props.data as string) ?? ''}
        placeholder={props.configs?.placeholder as string}
        {...lock(props, true)}
        onInput={(event) => props.onDataChange?.((event.target as HTMLInputElement).value.toUpperCase())}
        onBlur={(event) => {
          const raw = (event.target as HTMLInputElement).value;
          if (raw.trim()) props.onDataChange?.(formatCompanyRegistry(String(props.configs?.registryFormat ?? 'generic'), raw));
        }}
      />
    ),
});

type DateRangeValue = { from?: string; to?: string };

// Plage de dates : { from, to }, la fin jamais avant le debut (schema).
export const dateRangeBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'date-range',
  name: 'Date range',
  category: 'Time',
  defaultConfigs: { label: 'Period' },
  render: (props) => {
    const value = (props.data ?? {}) as DateRangeValue;
    const update = (patch: DateRangeValue) => {
      const next = { ...value, ...patch };
      if (!next.from && !next.to) return props.onDataChange?.(undefined);
      props.onDataChange?.(next);
    };
    const dateInput = (key: 'from' | 'to', label: string) => (
      <label class="fk-range__part">
        <span>{label}</span>
        <input
          {...invalidAttr(props)}
          class="fk-field__input"
          type="date"
          value={value[key] ?? ''}
          {...(key === 'to' && value.from ? { min: value.from } : {})}
          {...(key === 'from' && value.to ? { max: value.to } : {})}
          {...lock(props, true)}
          onInput={(event) => update({ [key]: (event.target as HTMLInputElement).value || undefined })}
        />
      </label>
    );
    return fieldBlock(
      props,
      'Period',
      <div class="fk-range">
        {dateInput('from', fkT('range.from'))}
        {dateInput('to', fkT('range.to'))}
      </div>
    );
  },
});

export const tabsBrick = createBrick({
  type: 'panel',
  dataType: 'void',
  id: 'tabs',
  name: 'Tabs',
  category: 'Layout',
  defaultConfigs: { validateTabs: false },
  render: (props) => {
    const labels = (props.brickSpec?.children ?? []).map((child, index) => {
      const resolved = resolveLocalizedText(child.configs?.label, props.locale);
      return typeof resolved === 'string'
        ? resolved
        : (child.name ?? `Tab ${index + 1}`);
    });

    return (
      <fk-tabs
        tabLabels={labels}
        editable={props.editable}
        spec={props.brickSpec}
        dataMap={props.dataMap}
        locale={props.locale}
        style={asInlineStyle(props.styles)}
      >
        {props.children as VNode}
      </fk-tabs>
    );
  },
});

export const radioBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'radio',
  name: 'Radio',
  category: 'Inputs',
  defaultConfigs: { label: 'Radio', options: 'Option 1\nOption 2' },
  render: (props) => (
    <div class={fieldClass(props, 'fk-field--aligned')} style={asInlineStyle(props.styles)}>
      {labelNode(props, 'Radio')}
      <div class="fk-radio-group" role="radiogroup" {...invalidAttr(props)}>
        {staticOptions(props).map((option) => (
          <label class="fk-radio" key={option.value}>
            <input
              type="radio"
              name={props.configs?.key ?? props.path}
              checked={props.data === option.value}
              {...lock(props, false)}
              onChange={() => props.onDataChange?.(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {fieldHint(props)}
      {fieldError(props)}
      {fieldNote(props)}
    </div>
  ),
});

const ADDRESS_PARTS = [
  { key: 'street', label: () => fkT('address.street'), full: true },
  { key: 'city', label: () => fkT('address.city'), full: false },
  { key: 'zip', label: () => fkT('address.zip'), full: false },
  { key: 'country', label: () => fkT('address.country'), full: false },
];

export const addressBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'address',
  name: 'Address',
  category: 'Inputs',
  defaultConfigs: { label: 'Address' },
  render: (props) => {
    const value = (props.data ?? {}) as Record<string, unknown>;

    return fieldBlock(
      props,
      'Address',
      <div class="fk-address">
        {ADDRESS_PARTS.map((part) => (
          <label
            class={{ 'fk-address__part': true, 'fk-address__part--full': part.full }}
            key={part.key}
          >
            <span class="fk-address__label">{part.label()}</span>
            <input
              class="fk-field__input"
              type="text"
              value={(value[part.key] as string) ?? ''}
              {...lock(props, true)}
              onInput={(event) => {
                const raw = (event.target as HTMLInputElement).value;
                const next = { ...value, [part.key]: raw || undefined };
                const cleaned = Object.fromEntries(
                  Object.entries(next).filter(([, entry]) => entry !== undefined)
                );
                props.onDataChange?.(
                  Object.keys(cleaned).length ? cleaned : undefined
                );
              }}
            />
          </label>
        ))}
      </div>
    );
  },
});

export const fileBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'file',
  name: 'File',
  category: 'Data',
  defaultConfigs: { label: 'File', accept: '', uploadUrl: '', multiple: false },
  render: (props) =>
    fieldBlock(
      props,
      'File',
      <fk-file-input
        value={props.data as never}
        accept={props.configs?.accept as string}
        uploadUrl={props.configs?.uploadUrl as string}
        multiple={props.configs?.multiple === true}
        {...lock(props, false)}
        onFileValueChange={(event: CustomEvent<unknown>) => {
          event.stopPropagation();
          props.onDataChange?.(event.detail);
        }}
      />
    ),
});

export const dataGridBrick = createBrick({
  type: 'collection',
  dataType: 'array',
  id: 'data-grid',
  name: 'Data grid',
  category: 'Data',
  defaultConfigs: { label: 'Data grid' },
  render: (props) =>
    props.editable || !props.brickSpec ? (
      fieldBlock(
        props,
        'Data grid',
        <div class="fk-grid-template">
          <span class="fk-grid-template__hint">{fkT('grid.columns')}</span>
          {props.children as VNode}
        </div>
      )
    ) : (
      fieldBlock(
        props,
        'Data grid',
        <fk-data-grid
          spec={props.brickSpec}
          value={props.data}
          dataMap={props.dataMap}
          disabled={props.disabled === true || props.readOnly === true}
          readOnly={props.readOnly === true}
          locale={props.locale}
          utils={props.utils}
          annotations={props.annotations}
          notes={props.notes}
          reviewable={props.reviewable === true}
          editableKeys={props.editableKeys}
          onGridValueChange={(
            event: CustomEvent<Array<Record<string, unknown>> | undefined>
          ) => {
            event.stopPropagation();
            props.onDataChange?.(event.detail);
          }}
        />
      )
    ),
});

// Cle / valeur : un objet plat edite ligne par ligne, les valeurs acceptant les
// variables ({{…}}) comme un champ texte. Pour une liste, la grille suffit.
export const keyValueBrick = createBrick({
  type: 'input',
  dataType: 'object',
  id: 'key-value',
  name: 'Key / value',
  category: 'Data',
  defaultConfigs: { label: 'Key / value', keyLabel: '', valueLabel: '' },
  render: (props) => {
    const variables = props.dataMap?.['_variables'];
    return fieldBlock(
      props,
      'Key / value',
      <fk-key-value
        value={(props.data ?? undefined) as never}
        keyLabel={(props.configs?.keyLabel as string) || undefined}
        valueLabel={(props.configs?.valueLabel as string) || undefined}
        variables={Array.isArray(variables) ? (variables as { name: string; label?: string }[]) : []}
        readOnly={props.readOnly === true}
        disabled={props.editable === true || props.disabled === true}
        onKeyValueChange={(event: CustomEvent<unknown>) => {
          event.stopPropagation();
          props.onDataChange?.(event.detail);
        }}
      ></fk-key-value>
    );
  },
});

export const hiddenBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'hidden',
  name: 'Hidden',
  category: 'Data',
  defaultConfigs: {},
  render: (props) =>
    props.editable ? (
      <div class="fk-hidden-chip">hidden: {props.configs?.key}</div>
    ) : (
      <input type="hidden" value={(props.data as string) ?? ''} />
    ),
});

// Texte statique en Markdown limite (gras, italique, code, liens, listes) :
// le parseur de core rend un arbre, jamais du HTML, donc rien d'injectable.
const inlineNodes = (nodes: InlineNode[]): (VNode | string)[] =>
  nodes.map((node) => {
    switch (node.kind) {
      case 'text':
        return node.text;
      case 'code':
        return <code class="fk-md__code">{node.text}</code>;
      case 'strong':
        return <strong>{inlineNodes(node.children)}</strong>;
      case 'em':
        return <em>{inlineNodes(node.children)}</em>;
      case 'link':
        return (
          <a class="fk-md__link" href={node.href} {...(node.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            {inlineNodes(node.children)}
          </a>
        );
    }
  });

const markdownNodes = (text: unknown): VNode[] =>
  parseMarkdown(text).map((block) => {
    if (block.kind === 'paragraph') return <p class="fk-content__line">{inlineNodes(block.children)}</p>;
    const items = block.items.map((item) => <li>{inlineNodes(item)}</li>);
    return block.ordered ? <ol class="fk-content__list">{items}</ol> : <ul class="fk-content__list">{items}</ul>;
  });

export const contentBrick = createBrick({
  type: 'output',
  dataType: 'void',
  id: 'content',
  name: 'Content',
  category: 'Content',
  defaultConfigs: { content: 'Some text…' },
  render: (props) => (
    <div class="fk-content" style={asInlineStyle(props.styles)}>
      {markdownNodes(props.configs?.content)}
    </div>
  ),
});

// Titre de section : `label` est le texte, `level` le niveau (1 a 4), la
// description un sous-titre. Donne au formulaire une structure de titres
// que les lecteurs d'ecran savent parcourir.
export const headingBrick = createBrick({
  type: 'output',
  dataType: 'void',
  id: 'heading',
  name: 'Heading',
  category: 'Content',
  defaultConfigs: { label: 'Section title', level: 2 },
  render: (props) => {
    const level = Math.min(4, Math.max(1, Math.round(Number(props.configs?.level)) || 2));
    const Tag = `h${level}`;
    const subtitle = props.configs?.description;
    return (
      <div class={`fk-heading fk-heading--${level}`} style={asInlineStyle(props.styles)}>
        <Tag class="fk-heading__title">{labelOf(props, 'Section title')}</Tag>
        {typeof subtitle === 'string' && subtitle ? <p class="fk-heading__subtitle">{subtitle}</p> : null}
      </div>
    );
  },
});

const cssLength = (raw: unknown): string | undefined => {
  const value = String(raw ?? '').trim();
  if (/^\d+(\.\d+)?$/.test(value)) return `${value}px`;
  return /^\d+(\.\d+)?(px|%|rem|em)$/.test(value) ? value : undefined;
};

// Image : URL http(s), chemin du site ou data:image ; le texte alternatif est
// lu par les lecteurs d'ecran, sauf image decorative. La description sert de legende.
export const imageBrick = createBrick({
  type: 'output',
  dataType: 'void',
  id: 'image',
  name: 'Image',
  category: 'Content',
  defaultConfigs: { src: '', alt: '', width: '', decorative: false },
  render: (props) => {
    const src = safeImageSrc(props.configs?.src);
    const decorative = props.configs?.decorative === true;
    const caption = props.configs?.description;
    const width = cssLength(props.configs?.width);
    return (
      <figure class="fk-image" style={asInlineStyle(props.styles)}>
        {src ? (
          <img
            class="fk-image__img"
            src={src}
            alt={decorative ? '' : String(props.configs?.alt ?? '')}
            {...(decorative ? { role: 'presentation' } : {})}
            loading="lazy"
            style={width ? { width } : undefined}
          />
        ) : props.editable ? (
          <div class="fk-image__placeholder">{fkT('image.missing')}</div>
        ) : null}
        {typeof caption === 'string' && caption ? <figcaption class="fk-image__caption">{caption}</figcaption> : null}
      </figure>
    );
  },
});

const ALERT_VARIANTS = ['info', 'warning', 'success', 'danger'] as const;
const ALERT_ICONS: Record<(typeof ALERT_VARIANTS)[number], string> = { info: 'i', warning: '!', success: '✓', danger: '!' };

// Encadre de consigne : un titre (`label`), un texte Markdown et un style.
// role="note" : un contenu statique n'interrompt pas le lecteur d'ecran.
export const alertBrick = createBrick({
  type: 'output',
  dataType: 'void',
  id: 'alert',
  name: 'Notice',
  category: 'Content',
  defaultConfigs: { label: '', content: 'Important information for whoever fills the form.', variant: 'info' },
  render: (props) => {
    const raw = String(props.configs?.variant ?? 'info');
    const variant = (ALERT_VARIANTS as readonly string[]).includes(raw) ? (raw as (typeof ALERT_VARIANTS)[number]) : 'info';
    const title = props.configs?.label;
    return (
      <div class={`fk-alert fk-alert--${variant}`} role="note" style={asInlineStyle(props.styles)}>
        <span class="fk-alert__icon" aria-hidden="true">
          {ALERT_ICONS[variant]}
        </span>
        <div class="fk-alert__body">
          <span class="fk-visually-hidden">{`${fkT(`alert.${variant}`)}: `}</span>
          {typeof title === 'string' && title ? <p class="fk-alert__title">{title}</p> : null}
          {markdownNodes(props.configs?.content)}
        </div>
      </div>
    );
  },
});

export const dividerBrick = createBrick({
  type: 'output',
  dataType: 'void',
  id: 'divider',
  name: 'Divider',
  category: 'Content',
  defaultConfigs: {},
  render: (props) => (
    <div class="fk-divider" style={asInlineStyle(props.styles)}>
      <hr class="fk-divider__line" />
    </div>
  ),
});

export const stepperBrick = createBrick({
  type: 'panel',
  dataType: 'void',
  id: 'stepper',
  name: 'Stepper',
  category: 'Layout',
  defaultConfigs: {
    validateSteps: false,
    allowStepClick: true,
    showSubmit: false,
  },
  render: (props) => {
    const labels = (props.brickSpec?.children ?? []).map((child, index) => {
      const resolved = resolveLocalizedText(child.configs?.label, props.locale);
      return typeof resolved === 'string'
        ? resolved
        : (child.name ?? `Step ${index + 1}`);
    });

    return (
      <fk-stepper
        stepLabels={labels}
        editable={props.editable}
        readOnly={props.readOnly === true || props.disabled === true}
        spec={props.brickSpec}
        dataMap={props.dataMap}
        locale={props.locale}
        style={asInlineStyle(props.styles)}
      >
        {props.children as VNode}
      </fk-stepper>
    );
  },
});

export const checkboxBrick = createBrick({
  type: 'input',
  dataType: 'boolean',
  id: 'checkbox',
  name: 'Checkbox',
  category: 'Inputs',
  defaultConfigs: { label: 'Checkbox' },
  // The hint sits under the label text, not under the box; in a row the box
  // and its label take the control track of the fields beside it.
  render: (props) => (
    <div class={fieldClass(props, 'fk-field--aligned fk-field--check')} style={asInlineStyle(props.styles)}>
      <label class="fk-field--inline fk-field__main">
        <input
          {...invalidAttr(props)}
          class="fk-field__checkbox"
          type="checkbox"
          checked={props.data === true}
          {...lock(props, false)}
          onChange={(event) =>
            props.onDataChange?.((event.target as HTMLInputElement).checked)
          }
        />
        {labelNode(props, 'Checkbox')}
      </label>
      {fieldHint(props)}
      {fieldError(props)}
      {fieldNote(props)}
    </div>
  ),
});

const fieldName = (props: WcBrickProps): string => String(props.configs?.key ?? props.path ?? props.configs?.uid ?? '');

// Note de 1 a `stars` (5 par defaut) : un groupe de boutons radio dessines en
// etoiles, donc fleches du clavier et lecteurs d'ecran fonctionnent d'office.
export const ratingBrick = createBrick({
  type: 'input',
  dataType: 'number',
  id: 'rating',
  name: 'Rating',
  category: 'Inputs',
  defaultConfigs: { label: 'Rating', stars: 5 },
  render: (props) => {
    const stars = Math.min(10, Math.max(2, Math.round(Number(props.configs?.stars)) || 5));
    const value = typeof props.data === 'number' ? props.data : 0;
    return (
      <div class={fieldClass(props, 'fk-field--aligned')} style={asInlineStyle(props.styles)}>
        {labelNode(props, 'Rating')}
        <div class="fk-rating" role="radiogroup" aria-label={labelOf(props, 'Rating')} {...invalidAttr(props)}>
          {Array.from({ length: stars }, (_, index) => index + 1).map((star) => (
            <label class={{ 'fk-rating__star': true, 'fk-rating__star--on': star <= value }} key={star}>
              <input
                class="fk-visually-hidden"
                type="radio"
                name={fieldName(props)}
                value={String(star)}
                checked={value === star}
                aria-label={fkT('rating.value', { value: star, max: stars })}
                {...lock(props, false)}
                onChange={() => props.onDataChange?.(star)}
              />
              <span aria-hidden="true">★</span>
            </label>
          ))}
        </div>
        {fieldHint(props)}
        {fieldError(props)}
        {fieldNote(props)}
      </div>
    );
  },
});

// Oui / Non : un booleen, pas une chaine ; libelles reglables (`yesLabel`, `noLabel`).
export const yesNoBrick = createBrick({
  type: 'input',
  dataType: 'boolean',
  id: 'yes-no',
  name: 'Yes / No',
  category: 'Inputs',
  defaultConfigs: { label: 'Yes / No', yesLabel: '', noLabel: '' },
  render: (props) => {
    const choices = [
      { value: true, label: (props.configs?.yesLabel as string) || fkT('yesNo.yes') },
      { value: false, label: (props.configs?.noLabel as string) || fkT('yesNo.no') },
    ];
    return (
      <div class={fieldClass(props, 'fk-field--aligned')} style={asInlineStyle(props.styles)}>
        {labelNode(props, 'Yes / No')}
        <div class="fk-yes-no" role="radiogroup" aria-label={labelOf(props, 'Yes / No')} {...invalidAttr(props)}>
          {choices.map((choice) => (
            <label class={{ 'fk-yes-no__choice': true, 'fk-yes-no__choice--on': props.data === choice.value }} key={String(choice.value)}>
              <input
                type="radio"
                name={fieldName(props)}
                checked={props.data === choice.value}
                {...lock(props, false)}
                onChange={() => props.onDataChange?.(choice.value)}
              />
              <span>{choice.label}</span>
            </label>
          ))}
        </div>
        {fieldHint(props)}
        {fieldError(props)}
        {fieldNote(props)}
      </div>
    );
  },
});

// Consentement : un texte (Markdown, liens vers les conditions) et une case.
// Obligatoire, la case doit etre cochee (regle `const: true` cote schema).
export const consentBrick = createBrick({
  type: 'input',
  dataType: 'boolean',
  id: 'consent',
  name: 'Consent',
  category: 'Inputs',
  defaultConfigs: { label: 'I have read and accept the terms', content: '' },
  render: (props) => {
    const label = labelOf(props, 'Consent');
    return (
      <div class={fieldClass(props, 'fk-consent')} style={asInlineStyle(props.styles)}>
        {props.configs?.content ? <div class="fk-content fk-consent__text">{markdownNodes(props.configs.content)}</div> : null}
        <label class="fk-field--inline fk-field__main">
          <input
            {...invalidAttr(props)}
            class="fk-field__checkbox"
            type="checkbox"
            checked={props.data === true}
            {...lock(props, false)}
            onChange={(event) => props.onDataChange?.((event.target as HTMLInputElement).checked)}
          />
          <span class="fk-field__label">
            {inlineNodes(parseInlineMarkdown(String(label)))}
            {isRequired(props) ? [<span class="fk-field__required" aria-hidden="true">*</span>, <span class="fk-visually-hidden">{fkT('field.required')}</span>] : null}
          </span>
        </label>
        {fieldHint(props)}
        {fieldError(props)}
        {fieldNote(props)}
      </div>
    );
  },
});

// Pays : code ISO 3166-1 alpha-2, choisi dans le combobox de recherche avec
// le nom dans la langue du formulaire ; `countries` restreint, `preferredCountries` remonte.
export const countryBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'country',
  name: 'Country',
  category: 'Inputs',
  defaultConfigs: { label: 'Country', countries: '', preferredCountries: '' },
  render: (props) => {
    const { preferred, others } = listCountries({
      locale: props.locale,
      only: props.configs?.countries,
      preferred: props.configs?.preferredCountries,
    });
    const options = [...preferred, ...others].map((country) => ({ label: `${country.flag} ${country.name}`, value: country.code }));
    return fieldBlock(
      props,
      'Country',
      <fk-select-input
        configs={{ ...props.configs, optionsSource: 'static', options, placeholder: props.configs?.placeholder || fkT('country.placeholder') }}
        accessibleLabel={labelOf(props, 'Country')}
        value={(props.data as string) ?? ''}
        {...lock(props, false)}
        invalid={!!props.error}
        dataMap={props.dataMap}
        onSelectValueChange={(event: CustomEvent<string | string[] | undefined>) => {
          event.stopPropagation();
          props.onDataChange?.(event.detail);
        }}
      />
    );
  },
});

export const groupBrick = createBrick({
  type: 'panel',
  dataType: 'void',
  id: 'group',
  name: 'Group',
  category: 'Layout',
  render: (props) => (
    <fieldset class="fk-group" style={asInlineStyle(props.styles)}>
      {props.configs?.label ? (
        <legend class="fk-group__legend">{props.configs.label as string}</legend>
      ) : null}
      {props.children as VNode}
    </fieldset>
  ),
});

export const rowBrick = createBrick({
  type: 'panel',
  dataType: 'void',
  id: 'row',
  name: 'Row',
  category: 'Layout',
  // Shown children share the width and wrap under `--fk-row-min`; with
  // `layout.columns` the row keeps that many equal columns.
  render: (props) => {
    const columns = Math.round(Number(props.brickSpec?.layout?.columns));
    const fixed = Number.isFinite(columns) && columns > 1 ? Math.min(12, columns) : 0;
    return (
      <div
        class={fixed ? 'fk-row fk-row--columns' : 'fk-row'}
        style={{ ...asInlineStyle(props.styles), ...(fixed ? { '--fk-row-columns': String(fixed) } : {}) }}
      >
        {props.children as VNode}
      </div>
    );
  },
});

export const columnBrick = createBrick({
  type: 'panel',
  dataType: 'void',
  id: 'column',
  name: 'Column',
  category: 'Layout',
  render: (props) => (
    <div class="fk-column" style={asInlineStyle(props.styles)}>
      {props.children as VNode}
    </div>
  ),
});

export const recapBrick = createBrick({
  type: 'output',
  dataType: 'void',
  id: 'recap',
  name: 'Recap',
  category: 'Layout',
  defaultConfigs: { label: 'Recap', showEmpty: false, groupBySections: false },
  render: (props) => {
    const items = collectRecapItems(
      props.rootSpec,
      props.dataMap,
      props.locale,
      props.configs?.showEmpty === true,
      props.configs?.groupBySections === true
    );

    const blocks: VNode[] = [];
    let fields: Extract<RecapItem, { kind: 'field' }>[] = [];

    const flushFields = () => {
      if (!fields.length) return;
      blocks.push(
        <dl class="fk-recap__list">
          {fields.map((field) => (
            <div class="fk-recap__row" key={field.label}>
              <dt class="fk-recap__term">{field.label}</dt>
              <dd class="fk-recap__value">{field.value}</dd>
            </div>
          ))}
        </dl>
      );
      fields = [];
    };

    for (const item of items) {
      if (item.kind === 'field') {
        fields.push(item);
        continue;
      }
      flushFields();
      if (item.kind === 'section') {
        blocks.push(
          <span class="fk-recap__group-title" key={`section:${item.label}`}>
            {item.label}
          </span>
        );
        continue;
      }
      blocks.push(
        <section class="fk-recap__section" key={item.label}>
          <span class="fk-recap__section-title">{item.label}</span>
          {item.rows.length ? (
            <div class="fk-recap__table-wrap">
              <table class="fk-recap__table">
                <thead>
                  <tr>
                    <th class="fk-recap__index-cell">#</th>
                    {item.columns.map((column) => (
                      <th key={column}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {item.rows.map((row, index) => (
                    <tr key={index}>
                      <td class="fk-recap__index-cell">{index + 1}</td>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p class="fk-recap__empty">
              {fkTOr('recap.empty', 'Nothing to summarize yet.')}
            </p>
          )}
        </section>
      );
    }
    flushFields();

    return (
      <div class="fk-field fk-recap" style={asInlineStyle(props.styles)}>
        <span class="fk-field__label">{labelOf(props, 'Recap')}</span>
        {blocks.length ? (
          blocks
        ) : (
          <p class="fk-recap__empty">
            {fkTOr('recap.empty', 'Nothing to summarize yet.')}
          </p>
        )}
      </div>
    );
  },
});

const fieldKeys = (spec?: BrickSpec): string[] => {
  if (!spec) return [];
  const keys: string[] = [];
  const walk = (brick: BrickSpec) => {
    const key = brick.configs?.key;
    if (brick.type === 'input' && key && !key.startsWith('_')) keys.push(key);
    for (const child of brick.children ?? []) walk(child);
  };
  walk(spec);
  return keys;
};

export const codeBrick = createBrick({
  type: 'input',
  dataType: 'string',
  id: 'code',
  name: 'Code',
  category: 'Inputs',
  defaultConfigs: { label: 'Code', placeholder: 'return value;' },
  render: (props) =>
    fieldBlock(
      props,
      'Code',
      props.editable || props.disabled ? (
        <pre class="fk-code-preview">
          {(props.data as string) ||
            String(props.configs?.placeholder ?? '')}
        </pre>
      ) : (
        <fk-code-editor
          value={(props.data as string) ?? ''}
          completions={fieldKeys(props.rootSpec)}
          placeholder={props.configs?.placeholder as string}
          onCodeChange={(event: CustomEvent<string>) => {
            event.stopPropagation();
            props.onDataChange?.(event.detail || undefined);
          }}
        />
      )
    ),
});

export const nestedFormBrick = createBrick({
  type: 'panel',
  dataType: 'void',
  id: 'nested-form',
  name: 'Nested form',
  category: 'Layout',
  defaultConfigs: { label: 'Nested form', specRef: '' },
  render: (props) => {
    const ref = (props.configs?.specRef as string) || '';

    return (
      <div class="fk-nested-form" style={asInlineStyle(props.styles)}>
        <span class="fk-field__label">{labelOf(props, 'Nested form')}</span>
        <p class="fk-nested-form__hint">
          {ref
            ? `${fkTOr('nestedForm.ref', 'Referenced form')}: ${ref}`
            : fkTOr('nestedForm.missing', 'Set the specRef config to reference a form.')}
        </p>
      </div>
    );
  },
});

/**
 * Tracks whether the built-in bricks are in the registry, on globalThis so
 * every bundle copy agrees (same reason the registry itself lives there).
 *
 * Callers used to guard with `getBrickMolds().length === 0`, which broke as
 * soon as an app registered a custom brick at startup — the registry was no
 * longer empty, so the 30 built-ins never registered and every spec rendered
 * "Brick panel:column not found".
 */
const DEFAULTS_KEY = Symbol.for('formkrafter.wc.defaultBricksRegistered');
const globalFlags = globalThis as unknown as Record<symbol, boolean | undefined>;

export function registerDefaultBricks(): void {
  if (globalFlags[DEFAULTS_KEY]) return;
  globalFlags[DEFAULTS_KEY] = true;

  // A default must never clobber anything: an application that registered
  // its own version of a built-in brick before the first component mounted
  // keeps it, regardless of registration order.
  registerBricks(
    defaults.filter((brick) => !getBrick(brick.type, brick.id))
  );
}

const defaults = [
    textInputBrick,
    emailBrick,
    passwordBrick,
    urlBrick,
    phoneBrick,
    textareaBrick,
    numberBrick,
    dateBrick,
    timeBrick,
    datetimeBrick,
    selectBrick,
    multiSelectBrick,
    radioBrick,
    selectBoxesBrick,
    checkboxBrick,
    yesNoBrick,
    consentBrick,
    ratingBrick,
    countryBrick,
    tagsBrick,
    signatureBrick,
    geoPointBrick,
    geoAreaBrick,
    geoAddressBrick,
    geoLayerBrick,
    nationalIdBrick,
    mrzBrick,
    taxIdBrick,
    ibanBrick,
    moneyBrick,
    appointmentBrick,
    dateRangeBrick,
    documentBrick,
    measureBrick,
    vehiclePlateBrick,
    companyRegistryBrick,
    addressBrick,
    codeBrick,
    fileBrick,
    dataGridBrick,
    keyValueBrick,
    hiddenBrick,
    headingBrick,
    contentBrick,
    alertBrick,
    imageBrick,
    dividerBrick,
    recapBrick,
    nestedFormBrick,
    groupBrick,
    rowBrick,
    columnBrick,
    stepperBrick,
    tabsBrick,
];
