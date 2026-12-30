# @streamline-pulse/formkrafter-wc

The FormKrafter UI as **Stencil Web Components**: a drag & drop builder, a form renderer, and 54 built-in bricks. Framework wrappers ([React](../react/README.md), [Vue](../vue/README.md)) are generated from this package.

```html
<script type="module" src=".../formkrafter-wc.esm.js"></script>
<link rel="stylesheet" href=".../formkrafter-wc/styles.css" />

<fk-form-builder locales='["en","fr"]'></fk-form-builder>
<fk-form-render id="preview"></fk-form-render>
```

```js
import '@streamline-pulse/formkrafter-wc/styles.css'   // tokens + brick styles (opt-in)

builder.addEventListener('specChange', (e) => { preview.spec = e.detail.spec })
preview.addEventListener('formSubmit', (e) => post(e.detail.data))
```

## The builder at a glance

```
┌────────────┬────────────────────────────────┬──────────────┐
│  Palette   │  ↩ Undo ↪ Redo   ⤓ Import  ⧉ Copy │  Properties │
│  (search,  ├────────────────────────────────┤  Config      │
│  collapsible│         Canvas                │  Validation  │
│  groups)   │   drag bricks, reorder, nest   │  Styles      │
│            │   click a brick to select it   │  Rules       │
└────────────┴────────────────────────────────┴──────────────┘
```

Everything the builder does goes through core ops → **full undo/redo**, and every change emits `specChange` with `{ spec, patches, inverse }`. Specs can be exported (Copy JSON / Download) and imported (Import button or **Ctrl+V anywhere on the page**).

## Data & event flow

```mermaid
sequenceDiagram
    participant U as User
    participant B as brick (input)
    participant R as fk-form-render
    participant H as Host app
    U->>B: types a value
    B->>R: brickDataChange { key: value }
    R->>R: apply rule effects · validate (locale-aware)
    R->>H: formDataChange { data, isValid, errors }
    H->>R: await el.validate()  — marks all fields touched,\naggregates data-grid rows
    R->>H: formSubmit { data, isValid, errors }  (stepper Submit)
```

Underscore-prefixed keys injected via the `data` prop (e.g. `_authToken`) are available internally (interpolation, rules) but **excluded from every emitted payload**.

## Built-in bricks (54)

| Category | Bricks |
|---|---|
| **Inputs** (23) | text, email, password, url, phone (with its country), textarea, number, date, time, datetime, select, multi-select, radio, select-boxes, checkbox, yes-no, consent, rating, country, tags, signature, address, code (CodeMirror, lazy-loaded) |
| **Content** (5) | heading, content (plain, Markdown or HTML), alert, image, divider |
| **Geo** (4) | geo-point, geo-area, geo-address, geo-layer |
| **Identity, Finance, Registries** (7) | national-id, mrz, tax-id, iban, money, vehicle-plate, company-registry |
| **Time, Documents, Measures** (4) | appointment, date-range, document, measure |
| **Data** (4) | file (pluggable upload, per-brick `uploadUrl`, `multiple` mode), data-grid (repeating rows, per-row validation, row reordering), key-value, hidden |
| **Layout** (7) | recap (live summary of the whole form), nested-form (reference another form by `specRef`), group (fieldset), row, column, stepper (wizard), tabs |

Notable behaviors:

- **select / multi-select** — searchable combobox (full WAI-ARIA pattern, keyboard navigation); options from `static`, `dataMap`, `remote` (URL + headers with `{key}` interpolation, optional server-side search param, cached), `js` (sandboxed) or `catalog` (`optionsRef` resolved through `services.optionSourceService` — store a big list once, reference it everywhere); `labelKey`/`valueKey` accept dotted paths (`name.common`). Static options accept a plain newline string when label = value.
- **data-grid** — the row template is edited like any panel; at render time each row scopes its own data; `minItems`/`maxItems` validate row counts; rows reorder with accessible up/down buttons; `validate()` reports `contacts[0].email` style keys.
- **stepper** — per-step validation gate, optional step-click jumping, optional Submit button emitting `formSubmit`. **tabs** — optional "validate tab before leaving", arrow-key navigation.
- **text / phone** — optional `prefix`/`suffix` adornments and a `mask` config (`9` digit, `a` letter, `A` uppercase, `*` alphanumeric; literals auto-inserted).
- **consent** — required means ticked: `false` is refused. **country** and **phone** with `countryPicker` — `countries`, `preferredCountries`, `defaultCountry` as ISO codes; a phone is stored as `+2290197123456`.
- **nested-form** — set `specRef` in its configs; at render time `fk-form-render` resolves it through `services.specSourceService` and inlines the referenced form (fields, validations, rules). See the [core README](../core/README.md#nested-forms) for `expandSpec`.
- **recap** — `groupBySections` turns labelled panels into titled sections; collections render as tables.

Register your own bricks:

```ts
import { createBrick, h, registerBrick } from '@streamline-pulse/formkrafter-wc'

registerBrick(createBrick({
  type: 'input', dataType: 'number', id: 'mood', name: 'Mood', category: 'Inputs',
  defaultConfigs: { label: 'Mood' },
  render: (props) =>
    h('div', { class: { 'fk-field': true } },
      ...['🙁', '😐', '🙂'].map((face, index) =>
        h('button', {
          type: 'button',
          'aria-label': `${index + 1} out of 3`,
          onClick: () => props.onDataChange?.(index + 1),
        }, face)
      )
    ),
}))
```

`h` (and the `VNode` type) are re-exported by this package — no Stencil dependency needed in your app.

> The brick registry, the chrome translations, and core `services` are **page-wide singletons** (shared through `globalThis`, see the [core README](../core/README.md#shared-singleton-state)) — register bricks or override services once at app startup and every FormKrafter instance sees them, regardless of bundling.

## Bundle size

Measured with `bun run size:eager`: what an application imports, bundled with code splitting and minified, React and Vue left out. **Eager** is the entry chunk plus every chunk it imports statically — what a page downloads before the form shows. **All chunks** adds the ones behind dynamic `import()`, fetched only when a brick needs them, or when a form contains JavaScript (its parser, ~35 KB). Gzipped:

| What the page imports | Eager | All chunks |
|---|---|---|
| `<fk-form-render>` only (`dist/components/fk-form-render.js`) | **~107 KB** | ~355 KB |
| `<fk-form-builder>` (renderer included) | **~133 KB** | ~381 KB |
| `FkFormRender` from `@streamline-pulse/formkrafter-react` | **~135 KB** | ~383 KB |
| Every component from `@streamline-pulse/formkrafter-react` | **~136 KB** | ~384 KB |
| `styles.css` (the only stylesheet — and it's optional) | ~4 KB | — |

- **Importing only the renderer saves about 25 KB, and nothing through the React and Vue wrappers.** The renderer registers every brick, so it carries their code; the React and Vue wrappers import every element. About two thirds of the eager part is the core engine (validation, rules, data services).
- **The lazy chunks are the heavy, rarely used pieces**: the code editor (CodeMirror), the map (Leaflet), and a few others. They never load unless a form uses them.
- **To keep FormKrafter out of a page's first load**, import the form behind a dynamic `import()` (`React.lazy`, a route-level split) — the [SSR section of the React README](../react/README.md#ssr-nextjs-tanstack-start-) shows one.

No CSS framework is required — no Bootstrap, no reset, nothing global.

## Theming

All styling flows through CSS custom properties — override them anywhere in the cascade:

| Token | Light | Dark |
|---|---|---|
| `--fk-color-primary` | `#328f97` | `#4fb8b2` |
| `--fk-color-surface` | `#ffffff` | `#111c24` |
| `--fk-color-border` | `#d5dde2` | `#2d3f4b` |
| `--fk-color-text` / `--fk-color-muted` / `--fk-color-danger` | … | … |
| `--fk-radius` / `--fk-spacing` / `--fk-font` | layout tokens | — |

Dark mode activates with the Tailwind-style `.dark` class **or** `data-fk-theme="dark"` on any ancestor — pure CSS cascade, no JavaScript, subtree-scopable. Skipping `styles.css` entirely and styling `.fk-*` classes yourself is a supported strategy.

## i18n

**Builder chrome** (palette, panel, buttons, brick names — ~90 keys):

```ts
import { setFkTranslations, frFkTranslations } from '@streamline-pulse/formkrafter-wc'

setFkTranslations(frFkTranslations)   // before mounting; re-mount to switch live
```

**Form content** (author data): any label/message/options can be `{ en, fr, … }`; pass `locale` to `<fk-form-render>` and `locales={['en','fr']}` to the builder (adds an edit-language selector, panel fields read/write per language).

The lib never sniffs the browser language — the host decides, the lib follows.

## Remote options & auth

```mermaid
flowchart TD
    C[select configs] -->|"URL /api/emp?dept={department}<br/>headers Authorization: Bearer {_authToken}<br/>searchParam q"| S[fk-select-input]
    D["data prop { _authToken } + form values"] --> S
    S -->|"interpolate → signature guard → debounced fetch"| DS[services.dataSourceService]
    DS -->|"cookie mode: credentials include<br/>(token never in JS)"| API[(Your API)]
```

Two supported auth patterns — they compose:

1. **httpOnly cookie** (recommended, same-origin): `services.dataSourceService = new FetchDataSourceService({ credentials: 'include' })` — nothing secret in specs or panel.
2. **Context token**: host injects `data={{ _authToken }}`; panel header reads `{_authToken}`. The `_` prefix guarantees it never leaves through emitted data.

## Development

```bash
bun run start   # playground on :3333 (theme + language toggles) — writes www/ only
bun run build   # dist + custom elements + regenerates React/Vue wrappers
bun test        # headless component tests (happy-dom) against the built dist
```
