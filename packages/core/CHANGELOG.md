# @streamline-pulse/formkrafter-core

## 0.46.0

### Minor Changes

- ff1099f: Bricks to explain a form, and bricks to choose.

  - A Content category: `heading` (h1 to h4, with a subtitle), `alert` (information, warning, success, danger), `image`
    (safe addresses only, an alternative text or marked as decorative, a caption) and `divider`.
  - `content` takes a small part of Markdown with `format: 'markdown'`: bold, italic, code, links and lists. A form written
    before keeps what it shows: plain text without `format`, cleaned HTML with `format: 'html'`.
  - `rating` (stars), `yes-no`, `consent` (a text to accept) and `country` (an ISO code, chosen by its name in the language
    of the form).
  - `countryPicker` on `phone`: the country beside the number, stored together as `+2290197123456`. A phone without it is
    the free text it was; the ones added from the palette have it.
  - A list with a search box finds « Bénin » when « benin » is typed, and keys pressed in a row (an arrow, Enter, Tab) no
    longer lose the focus while it closes.
  - `lintSpec` reports `image-without-text`, and lets an image sit in a row.

  What an app may notice:

  - a required `consent` must be `true`. An app that had registered its own brick under this id accepted `false`;
  - an app that had its own `country` brick must store ISO codes, and its own `rating` brick is checked from 1 to
    `configs.stars` when that is set. A brick the app registers still replaces the drawing of the default one.

- bb7c2fd: Browsers download the JavaScript parser (acorn, about 35 KB gzipped) only for a form that contains JavaScript: a rule, an
  effect, a custom check or a computed list. The renderers wait for it before they show such a form. Servers, workers and
  React Native have it from the start, as before, and the sandbox runs the same code under the same limits.

  In a browser, code that checks answers without a renderer awaits `prepareJsRuntime(spec)` first. Forgotten,
  `validateFormData`, `validateBrickSpecData`, `prepareFormData` and `collectUniqueChecks` throw `JsRuntimeNotReadyError`
  for a form with JavaScript, naming the call and what to await; so does `convertFormioForm` for a form with a custom
  check: await `loadJsRuntime()`.

### Patch Changes

- d21b525: The buttons of `radio`, `yes-no` and `rating` keep one answer per field wherever they stand: rows of a grid, a grid
  within a grid, two grids, two forms of one page. Rows shared a group name, so choosing in one emptied the others on
  screen. The `name` of these inputs is no longer the key of the field. A brick of your own finds the same guarantee in `props.fieldId`.

## 0.45.0

### Minor Changes

- 5a710a7: `<fk-form-builder>` takes a `height`, in any CSS unit. Its palette, its canvas and its property panel then scroll apart:
  the toolbar and the search of the palette stay in sight. Without it, the builder still grows with what it holds.

### Patch Changes

- 8253360: The palette names the geo, identity, finance and time bricks in French and English (`brick.<id>.name`), instead of showing their English registry name in every language.

## 0.44.0

### Minor Changes

- 1a10fe5: `unique` says who may give the answer again: the same person once their request is over (`own`, the default), or nobody
  (`"value": "never"`). The builder asks it, and each question to the host carries it as `reuse`, in the browser and from
  `collectUniqueChecks`.

## 0.43.0

### Minor Changes

- 582b707: Dates that make sense. `date`, `datetime`, `time` and `date-range` values must exist (31 February is refused), and four
  checks limit them: `earliest` and `latest`, fixed or counted from today, now or another answer (`{ base: "today", years: -18 }`),
  `closedWeekdays` and `closedDates` (days of every year and periods included). The builder sets them, and the server applies them again.

  Dates are typed, or picked in FormKrafter's own calendar (`fk-date-input`, and its counterpart in React Native), which greys
  out what the checks refuse and says why, works with the keyboard and fits a phone. `setFkTimeZone` says where "today" is
  read; `validateFormData` takes the same `{ timeZone, now }`.

  The rules and the checks of a data grid's row now read the answers around it.

- fa2063a: Fields that follow the others, the same way in the browser, on the phone and on the server. A rule's `required` effect is now
  enforced everywhere, `check` compares an answer with the others through JSON Logic, and a field can carry several patterns.
  `configs.calculate` computes a value, which the person may overwrite when it says so, and `configs.clearWhenHidden` empties
  what a rule hides. A date can start at today or some days away (`{ base: "today", days: 1 }`).

  The builder sets all of it, with calculations and comparisons written as formulas (`quantity * price`), and its rules editor
  speaks the language of the builder. On the server, `prepareFormData` makes the calculations again before `validateFormData`.
  A rule that requires a field through JavaScript is refused by the Rust and Python validators.

- bbb5090: `convertFormioForm` takes over the limits of dates (`minDate`, `maxDate`, disabled days, `defaultDate`), the number of choices
  and rows, `decimalLimit`, `delimiter`, `case`, `filePattern`, `fileMaxSize`, `unique`, `onlyAvailableItems`, `errorLabel`,
  `errors` and `validateOn`. A `pattern` is read from the first character to the last, as Form.io does, and the `minLength` of a
  data grid counts its rows.

  `validate.custom` is translated into declarative checks when they say the same thing, so the Rust and Python validators accept
  the form. What is not taken over gives a warning with the key of the field.

- dd7f5f6: More checks, set in the builder and applied again by the server: `step`, `decimals`, `minWords`, `maxWords`, `inOptions`,
  `fileTypes`, `maxFileSize`, and the number of rows of a data grid. A file that would be refused is no longer uploaded.
  `unique` asks the host through `services.uniquenessService`, and `collectUniqueChecks` gives the server what to look up.

  `{label}` in a message is the name of the field (`configs.errorLabel`, or its label). `configs.validateOn` shows the errors
  while typing, when the field is left or once the form is submitted. `configs.trim` and `configs.textCase` tidy a text, and
  `configs.thousands` sets the thousands of a number apart.

  A `stepper` now checks each step before the next one opens; `"validateSteps": false` keeps the former behaviour.

## 0.42.0

### Minor Changes

- 4f2e662: Dependent lists, and the OHADA company number of 2019.

  - A choice its list no longer has is removed when the answer the list follows changes, in the form and in the rows of a grid. Saved answers are never touched when a form is opened, and a list that cannot be read changes nothing.
  - The builder sets the filter of a catalog list by choosing a field or a value; the written `optionsRef` is still there. `contextFields` names the answers the host gives beside the fields.
  - An option with `retired: true` is no longer offered, and still shows its label in the answers that have it.
  - An answer goes into an `optionsRef` query encoded. React Native fills in the ref too, and shows the label of a saved choice before the list is opened.
  - `ohada-rccm` accepts the 2019 nomenclature (`TG-LFW-01-2014-G10-00020`) as well as the older one, whatever spaces and dashes are typed.
  - New in the core: `ChoiceKeeper`, `parseOptionsRef`, `resolveOptionsRef`, `writeOptionsRef`.

## 0.41.0

### Minor Changes

- 3cb2780: Bricks can be dragged wherever the builder is mounted, and placed without dragging.

  - In a shadow root, as a host made of Web Components mounts it, no brick could be dragged:
    the library behind it listened on the document, which there sees the host element instead of
    the brick. The builder now drags by pointer events on the bricks themselves, and no longer
    depends on `@atlaskit/pragmatic-drag-and-drop`.
  - A builder the host takes out of the page and puts back keeps its drag and drop; it was lost
    for good before.
  - A finger drags too: a long press on the palette, so a slide still scrolls it, or at once by
    the handle of a brick. Near an edge, the pane that holds the form scrolls. Escape gives up.
  - A click on a palette brick, or Enter and Space from the keyboard, adds it in the selected
    container, after the selected brick, or last. The up and down arrows on a handle move its
    brick among its siblings. The actions of a brick are reached with Tab, and stay shown on the
    selected one.
  - Two texts of the builder change to say so: `empty.hint` and `actions.move`.

- 46590cf: Two changes that follow each other within a few milliseconds are both kept.

  - In a data grid, two cells of a row filled before the next render lost the first one: the grid
    built the row again from the value on screen, not from the one the form held. A browser that
    fills a form by itself, a script or a test could trigger it. The grid now starts from what the
    form holds, and a row removed or moved keeps what is typed in it before it is drawn again.
  - The other fields made of several inputs or of a list had the same fault and are fixed the same
    way: address, address search, date range, amount with currency, measure, select boxes, multi
    select, tags, zones of a map layer, document reading. In a file field with several files, a file
    removed while another is being sent no longer comes back.
  - React Native had the same fault, on the same bricks. There it also happened at the speed of a
    person: what was typed in a grid row while a file was sent or a document read was lost.
  - A custom brick gets `currentData()` in its props: the value the form holds now, to start from
    when a new value is built from the previous one.

## 0.40.0

### Minor Changes

- 14fc782: Forms follow the languages a host offers, not only French and English.

  - English ships as a table of its own (`enFkTranslations`) beside the French one; a host gives
    the table of any other language with `registerFkTranslations(locale, table)` and sets the
    page language and its fallbacks with `setFkLocale('ee', ['fr', 'en'])`.
  - `registerValidationMessages` is exported by the web components too, so a host gives the
    default validation messages of any language, as its server words them.
  - Localized texts of a spec and the default validation messages resolve along that chain
    before taking their first entry; option labels may be localized tables too.
  - The builder offers the host's content languages (`setFkContentLocales`) when given no
    `locales`, names them, counts what each still lacks, marks an untranslated text with its
    source, and edits right-to-left languages right to left.
  - With a `services.translationService`, the builder offers "Translate to…": the proposal is
    reviewed side by side in `fk-translation-review`, each text kept, corrected or refused, and
    only the kept ones are written, as one change that can be undone. Keys and values are never
    part of the texts to translate (`collectTranslatableTexts`, `translateSpec`).

## 0.39.1

## 0.39.0

### Minor Changes

- 08ba18a: A content block can hold HTML (`format: "html"`): the web component shows it cleaned of scripts, handlers and unsafe links, the native renderer as plain text. FormIO content and HTML elements convert to it.

## 0.38.5

## 0.38.4

### Patch Changes

- d7d2b7b: Validation no longer evaluates code: the schema of a form is checked by reading it instead of being
  compiled by Ajv into a function. A page whose Content Security Policy refuses `unsafe-eval` now renders
  and validates forms; verdicts and messages are unchanged, held by the parity fixtures. The core bundle
  shrinks from 404 KB to 161 KB.

## 0.38.3

### Patch Changes

- d587420: Security: validation fails closed, and `pattern` validations can no longer hang the server.

  A validation schema that does not compile (an invalid `pattern`, a `minLength` that is not a number, an unknown `idFormat`, in the spec or in a collection's row template) used to switch off every rule of its level, `required` included: `validateFormData` returned `valid: true` with a warning, and with no warning at all for a collection row. It now returns `valid: false` with one error under the new `SCHEMA_ERROR_KEY` (`"$schema"`) and the reason in `warnings`; `validateBrickSpecDataDetailed` and `validateBrickSpecData` refuse too. `validationSchemaFailure(spec)` returns the reason without data, to refuse such a spec when it is saved.

  `pattern` validations ran on the native backtracking engine: on `^([a-zA-Z]+\s?)*$`, a 26-character value took over half a second and each extra character doubled it, in `validateFormData` on the server as in the browser. They now run on a linear-time matcher (`linearRegExp`, exported) with the same JavaScript syntax and meaning, lookahead included. In the rule sandbox, `match` and `search` take a regex literal only, no longer a string, so data cannot supply the pattern.

  **Visible change to existing specs.** A spec whose schema does not compile now blocks submission instead of accepting everything. A `pattern` using a backreference (`\1`, `\k<name>`) or a lookbehind (`(?<=…)`, `(?<!…)`), or so large it compiles to more than 10 000 steps (`(a{100}){200}`), no longer compiles. Rule code calling `.match("…")` or `.search("…")` with a string throws; use a literal (`/…/`).

## 0.38.2

### Patch Changes

- 6df7652: Security: the `mrz` validation no longer trusts the stored `valid` flag alone. The value must carry its zone (`raw`) and the zone must read with matching check digits, so a submission forging `{ valid: true }` is rejected, including by backends running `validateFormData`. Values written by the renderers always carry `raw`, so honest data gets the same verdict.

## 0.38.1

### Patch Changes

- f062be5: Security: harden the JavaScript rule sandbox. Rule code could previously reach the host `Function` constructor through `Object.getOwnPropertyDescriptor` + `bind` (code execution on whatever host evaluates the rules, including servers running `validateFormData`) and pollute `Object.prototype` through `Object.assign`. Builtins are now frozen facades with an allowlist, methods are called from per-type allowlists, host functions can't be read or passed around, host arrays are read-only, native work is charged to the execution budget, string/array results are capped, and the budget is shared across nested calls.

## 0.38.0

## 0.37.0

## 0.36.0

### Minor Changes

- 7595c23: Dense rows for tables. `layout.labels: "hidden"` on a row hides its fields' labels from view and keeps them as accessible names, so a row of checkbox, select and url is one control high; a checkbox keeps its label beside the box. `layout.columns` also takes one track size per column, e.g. `["auto", "1fr", "2fr", "auto"]` (`auto`, `min-content`, `max-content`, `fr`, `px`, `rem`, `em`, `ch`, `%`, `minmax(a, b)`), so a checkbox column takes only its content and a four-field row stays on one line in a 560px container instead of wrapping under the 12rem minimum. In such a row each field keeps its column: a field hidden by a rule leaves its cell empty, so the next fields stay aligned. The row still stacks one field per line under 36rem. The number form of `layout.columns` is unchanged. The JSON schema accepts both forms and `layout.labels`.

  **Visible change to existing forms — select.** A select used to open a « Search… » box whatever its length, and always showed a « × » once a value was chosen. Two new configs control this, with defaults that change what existing forms show:

  - `configs.searchable`: `"auto"` (the default) shows the search box only above 7 options, or when the server searches (`remote` with `searchParam`); `true` or `false` forces it. A short list now opens as a plain list driven from the field itself: arrows, Home/End, Enter or Space to pick, a letter to jump. Set `searchable: true` to keep the previous behaviour. React Native follows the same rule.
  - `configs.clearable`: the « × » that empties a single select is now hidden when the field is required (it could only produce a « required » error); `clearable: true` brings it back, `clearable: false` hides it on an optional field. The trigger also carries `aria-required`.

  The bundle size in the web components README was measured at v0.5.0 (~205 KB gzipped for the renderer). It now gives the eager cost measured on v0.34.0 by a new `bun run size:eager` script: about 145–155 KB gzipped before a form shows, whether a page imports only the renderer or every component, and about 355–370 KB counting the lazily loaded chunks (code editor, map). `styles.css` is 2.7 KB gzipped, not 1.6 KB.

## 0.35.0

### Minor Changes

- b1c7c82: Forms written by a language model. `schema/form-spec.strict.schema.json` (exported as `@streamline-pulse/formkrafter-core/schema/form-spec.strict.schema.json`) is the AI profile of the form spec, accepted by OpenAI strict structured output: a root `{ form }`, one closed definition per brick id (a `select` has its `options`), every property present and nullable when optional, and rules as `hiddenWhen` / `disabledWhen` holding a JsonLogic subset (`var`, `==`, `!=`, `!`, `>`, `>=`, `<`, `<=`, `in`, `and`, `or`, `+`, `if`). It is generated from the new brick catalog (`BRICK_CATALOG`, with `AI_EXCLUDED_BRICKS` naming the bricks a model does not write and why). `fromStrictSpec(output)` turns the model's output into a canonical spec that `fk-form-render` and `validateFormData` take unchanged. The canonical `form-spec.schema.json` does not change. New guide: « Generating forms with an LLM ».

## 0.34.0

### Minor Changes

- ccf34aa: Rows lay out the fields that are shown. A field hidden by a rule used to keep its column (its empty `<fk-brick-render>` host stayed in the row) and a gap in its group; the host is now hidden, so the fields still shown share the row and hidden bricks add no space. A row, column or group whose bricks are all hidden is hidden too, legend included. A row is a grid: it wraps when a column would be narrower than `--fk-row-min` (12rem) and shows one field per line under 36rem, and a group no longer pushes the page sideways on a phone. Labels, controls, hints and errors share tracks across a row and a data-grid row, so a two-line label or a hint under one field no longer shifts the controls, and a checkbox sits on the line of its neighbours' controls. Data-grid cells keep regular columns.

  Checkboxes, radio buttons and select boxes show their `configs.description` and the required mark, like the other fields. A select shows its chosen value on two lines at most, with the whole label as a tooltip. The required mark, the submit button and the MRZ and range parts read the theme tokens (`--fk-color-danger`, `--fk-color-primary`, the new `--fk-color-on-primary`, …), so they follow dark mode.

  New `layout` on a brick spec: `layout.columns` on a row gives it that many equal columns (a lone field keeps its share), `layout.span` on a child sets how many it takes. `lintSpec` reports a content brick placed in a row (`content-in-row`); the Python port reports it too.

## 0.33.0

### Minor Changes

- 6b2a74f: Catalog option lists: dependent refs and catalog suggestions.

  - `optionsRef` is interpolated with the form answers like `optionsUrl` (`towns?region={region}`), and the list reloads when the answer changes: a town list can follow the selected region.
  - `OptionSourceService.listCatalogs()` (optional) lists the catalogs a host offers; `FetchOptionSourceService` reads them from `catalogsUrl` (default `baseUrl`), as an array or `{ data: [...] }` of `{ ref | value, name | label, description?, filters? }`.
  - The property panel suggests these refs for `optionsSource: "catalog"` (free text stays possible, for filters).

## 0.32.1

## 0.32.0

### Minor Changes

- d6a2946: React Native: the document brick can pick a file or take a photo when the host installs `services.filePickerService` (camera or document picker), then sends it to the document reader like the web brick.

## 0.31.1

### Patch Changes

- c44ceec: Fields render `configs.description` as a help text under the control (editable in the property panel, localisable), and inputs stretch to the width of their field.

## 0.31.0

### Minor Changes

- b6833bc: Settings-friendly editing: a `key-value` brick edits a flat object row by row (values with the variable picker), text fields show an object or list value as readable JSON instead of "[object Object]", and the form context (`_variables`, API base…) now reaches the bricks inside data-grid rows so templates in a grid get the variable picker too.

## 0.30.0

### Minor Changes

- e369763: Measures and registries: a `measure` brick (number + unit in a family, with the base-unit equivalent kept for totals), a `vehicle-plate` brick (per-country formats, formatted on blur) and a `company-registry` brick (OHADA RCCM, French RCS, generic), with their validator formats `plate-*` / `registry-*`.

## 0.29.0

### Minor Changes

- 90dec4b: Documents: a `document` brick reads a scanned or uploaded document through the host's `services.documentReaderService` (default `FetchDocumentReaderService` posting the file to `readUrl`), shows the text and the requested fields (`fields`, editable), and can fill other form keys (`fills`). Bricks can now patch several form keys at once through `onDataPatch`.

## 0.28.1

## 0.28.0

### Minor Changes

- 9f0dd16: **Appointments and periods.** `appointment` lets the user pick a slot
  (`{ id, start, end }`) day by day in a new `fk-slot-picker` element; slots come
  from `slotsUrl` (a list with `remaining` counts, read by `readSlots`) or are
  generated by `generateSlots` from the opening rules set in the builder (days,
  hours, duration, horizon, notice, closed dates). `date-range` stores
  `{ from, to }` and the schema refuses an end before the start (`dateRange`
  keyword). New `Time` category; the native renderer edits the range and shows
  the chosen slot.

## 0.27.0

### Minor Changes

- 13d3dd7: **Finance bricks.** `tax-id` checks a tax identifier by `idFormat` (`bj-ifu`,
  `fr-siren` and `fr-siret` with their Luhn key, `digits-<n>`), `iban` checks an
  IBAN with ISO 7064 mod 97-10 and groups it by four, `money` stores
  `{ amount, currency }` with the currency picked among the ones the builder
  offers. The core exposes `checkLuhn`, `checkFrSiren`, `checkFrSiret`,
  `checkBjIfu`, `checkIban` and `formatIban`; new `Finance` category.
- c6d935d: **Geocoded address brick.** `geo-address` looks an address up while typing
  (new `fk-address-search` element; Nominatim `jsonv2` by default, any provider
  answering in that shape through `searchUrl` with `{q}`, optional
  `countryCodes`), lists the matches and stores the pick as a GeoJSON `Feature`
  with the normalised address (street, city, postcode, country, place id) and
  its point, which a map under the field lets the user adjust. Text that is never
  matched stays as a label without geometry. The native renderer edits the label
  only and keeps a point obtained on the web.
- 3c9d0e3: **Zones on a reference layer.** `geo-layer` loads a GeoJSON FeatureCollection
  (`layerUrl`, fetched once per page) and lets the user pick a zone by clicking it
  on the map or from a select; the field stores `{ code, name }` read from
  `codeProperty` / `nameProperty`, or an array of them with `multiple`.
  `fk-geo-map` gains the `layer` mode with `layerUrl`, `selected`, `multiple` and
  a `layerChange` event. The native renderer shows the chosen zones read-only.
- 763eea6: **Identity bricks.** `national-id` is a text field whose check comes from its
  `idFormat`: `fr-nir` (French social security number with its key), `bj-npi`
  (Benin, 10 digits) or `digits-<n>`; the core exposes `checkIdentity` and
  registers one ajv format per rule. `mrz` reads the machine-readable zone of a
  passport (TD3) or identity card (TD1) pasted into it: `parseMrz` extracts the
  document number, nationality, names, dates and sex, verifies every ICAO 9303
  check digit, and the stored object carries `valid` / `errors`, which the
  validation schema enforces through a new `mrzValid` keyword. New `Identity`
  category and `mrz.*` translations.

## 0.26.0

### Minor Changes

- fd2ec53: **Map bricks.** Two new inputs for geographic data, both stored as GeoJSON
  geometries: `geo-point` (a `Point`, placed by clicking the map, dragged, or
  typed as latitude / longitude) and `geo-area` (a `Polygon`, or a `LineString`
  with `shape: 'line'`, drawn vertex by vertex, dragged, removed with a
  right-click). The map is a new `fk-geo-map` element on Leaflet, loaded on first
  use with OpenStreetMap tiles by default; `center`, `zoom`, `height` and
  `tileUrl` are editable in the builder. The native renderer edits a point by its
  coordinates and shows an area read-only. New `geo.*` and `panel.*` translations.

## 0.25.0

### Minor Changes

- 875742a: **Template variables suggested while typing.** When the form context carries
  `_variables` (`{ name, label? }[]`), text and text-area fields open a list as
  soon as `{{` is typed, filter it with the following characters and insert
  `{{name}}` on Enter or click (new `fk-variable-picker` element, `variables:
false` on a brick opts it out, password fields are never suggested). The core
  gains the `variables.empty` translation.

## 0.24.0

### Minor Changes

- 72b4fa0: **Review reaches grid cells and the native renderer.** A data grid was
  reviewed as one field on the web; now every cell can be flagged and commented
  (`contacts[0].email`, the validation-error scheme) and `editableKeys` can
  unlock single cells, locking the row actions. The native package gets
  `FormReview` plus `annotations`, `notes` and `editableKeys` on `FormRenderer`,
  with the notes and controls drawn by the shared `Field`; a read-only native
  stepper no longer gates on validation nor shows its submit button. Also,
  `formkrafter-core`'s declaration files now use explicit `.js` extensions, so
  its types resolve under TypeScript's `NodeNext` instead of collapsing to `any`.

## 0.23.0

### Minor Changes

- 6ef62cd: **`notes`: remind the reviewer of the previous verdict.** When an applicant
  resubmits after a review, the next reviewer had no trace of what was flagged
  the first time. `<fk-form-review>` and `<fk-form-render>` take `notes`, an
  annotation map shown as a muted "Flagged in the previous review" reminder
  under the fields, while the new review starts empty.

## 0.22.0

### Minor Changes

- aa54f34: **`collectFields` lists what a form collects.** Backends and assistants that
  read or fill submissions had to walk specs themselves and got the field key
  wrong (`configs.name` instead of `configs.key`) or missed the options of a
  select. `collectFields(spec, locale)` now returns every input and collection
  with its key, resolved label, brick id, data type, static options,
  requiredness and, for a collection, the columns of one row.
- 13333b1: **Field review: `<fk-form-review>`, `annotations` and `editableKeys`.** A
  reviewer could only look at a filled form; saying _which_ field was wrong, and
  why, had to be rebuilt by every host. `<fk-form-review>` renders the data
  read-only with an "Incorrect" flag and a comment box under every field and
  emits `reviewChange` with the annotation map. `<fk-form-render>` takes the same
  map as `annotations` to show the notes under the flagged fields, and
  `editableKeys` to leave only those fields editable. `flaggedKeys()` in core
  derives the second from the first. Web only for now: the native renderer
  ignores both props. Also fixed: a `readOnly` form no longer shows the stepper's
  submit button.

## 0.21.0

### Minor Changes

- dbc57f0: Publish a JSON Schema for the form spec

  `@streamline-pulse/formkrafter-core/schema/form-spec.schema.json` describes the
  spec document: brick tree, validations, rules, configs. Draft 2020-12, usable
  from any language and any editor with schema support.

  It is kept in step with the code by tests rather than by discipline: the
  enumerations are compared against the TypeScript unions they mirror, so adding a
  validator or a brick type without updating the schema fails the build, and every
  spec the Form.io converter emits is validated against it.

## 0.20.0

### Minor Changes

- 0031564: `readOnly` renders `readonly`, not `disabled`

  A read-only form was rendered entirely with `disabled`, which is the wrong
  statement: it says _unavailable_, greys the value out, drops it from the tab
  order and — the blocking part — makes it impossible to select or copy. A review
  panel exists precisely so someone can read and copy what was submitted.

  `readOnly` now puts `readonly` on text inputs and textareas, with
  `aria-readonly`. Controls HTML defines no `readonly` for — select, checkbox,
  radio, file — keep `disabled` and gain `aria-readonly`. Collection actions stay
  `disabled`: they are actions, not values. Submission is neutralised under
  `readOnly`, which it was not before.

  `disabled` is now a distinct prop meaning _unavailable_, rendering `disabled`
  throughout, and is no longer a synonym for `readOnly`.

## 0.19.0

## 0.18.1

## 0.18.0

### Minor Changes

- 7ebaee6: Materialize configs.defaultValue into form data

  `defaultValue` was written by the Form.io converter and read by nothing: no
  brick displayed it and it never entered the form data, so a defaulted field
  rendered empty and a `required` one failed validation until the user retyped
  the value that was supposed to be there already.

  Both renderers now seed their data from the spec's defaults on load, on a spec
  change, and after nested forms expand. Host `data` always wins per key, so
  passing a value for a defaulted field still overrides it. Defaults inside a
  collection stay out: those belong to a row, not to the form.

  `defaultFormData(spec)` is exported for hosts that need the same seed
  server-side.

- c4e444f: Build a form screen without touching a ref

  `fk-form-render` gains a `validityChange` event, emitted on first render and on
  every change with the full verdict. Binding a host button's `disabled` to it
  needs no ref and no `validate()` call — the standard screen loses its imperative
  plumbing.

  Also: `submit()` as a public method (validates, emits `formSubmit` only when
  valid, returns the verdict either way), `readOnly` to render every control
  disabled and hide the built-in action, and `showSubmit` / `submitLabel` for
  screens that want no external button at all.

  `fk-form-render` is also a form-associated custom element: it participates in a
  surrounding `<form>`, so an external `<button type="submit" form="…">` drives it
  through the platform, `checkValidity()` reflects the form's state, and the
  submitted value is exposed through `setFormValue`. Where `ElementInternals` is
  missing the element behaves exactly as before.

  Required fields are finally marked: an asterisk next to the label, a
  screen-reader-only "(required)", and `aria-required` on the control. Nothing
  distinguished them before, visually or for assistive technology.

### Patch Changes

- e1fc027: Evaluate visibility rules against context when validating

  Validation resolved hidden bricks from the submitted payload alone. A rule
  reading a value that lives in `context` saw nothing, concluded the brick was
  hidden and dropped its errors — so a field the renderer displays because of that
  context validated as absent, and `validate()` answered valid on a visibly empty
  required field.

  `validateBrickSpecDataDetailed` and `validateFormData` take an optional rule
  scope, kept separate from the data being validated so context never becomes part
  of the payload. The renderer passes its merged map. Backends validating a spec
  whose rules read context should pass the same scope as the fourth argument.

  Bricks hidden by a rule reading form data were already excluded; only the
  context path was blind.

## 0.17.1

### Patch Changes

- 23c3cab: Publish siblings pinned to the version they were built against

  Every release since 0.13 published its internal dependencies frozen at whatever
  `bun.lock` last recorded: `formkrafter-react@0.17.0` depended on
  `formkrafter-wc@0.15.1`, which depended on `formkrafter-core@0.15.1`. Installing
  0.17.0 therefore ran 0.15.1 internals — the enveloped option responses and the
  `context` prop were unreachable, and the generated React types pointed at the
  older component surface.

  `bun publish` resolves `workspace:*` from the lockfile rather than from each
  package.json, and `bun install` never rewrote the versions it records there.
  The version pipeline now syncs them, and CI fails the release if they drift.

  Consumers pinning `formkrafter-wc` / `formkrafter-core` through package manager
  overrides can drop them.

## 0.17.0

### Minor Changes

- 8c70ae9: Remote option envelopes, runtime context, and formSubmit now implies valid

  `dataSourceService.fetchOptions` accepted a bare JSON array and threw on
  anything else, so every paginated API — `{ data: [...], page, total }` — failed
  with _"Data source did not return an array"_ despite a correct 200. A payload
  whose `data` property is an array is now unwrapped automatically, and
  `optionsPath` addresses any other envelope with a dotted path. A payload
  matching neither still throws loudly: the point was never to coerce silently.

  `fk-form-render` and `fk-form-builder` take a `context` prop: host-supplied
  runtime values — an API host, a tenant plan, a token — that rules and
  `optionsUrl` / `optionsHeaders` interpolation read alongside the form data,
  `context` winning on a name clash. Nothing in it is validated, written by a
  value effect, or emitted in `formDataChange` / `formSubmit`. `FormRenderer` in
  `formkrafter-react-native` takes the same prop.

  The `_`-prefix convention still works and stays supported.

  Interpolation tokens accept dotted paths, so nested context needs no
  flattening: `{api.base}/employees?dept={department}`. A key containing a dot is
  matched before the path is walked, inherited properties stay unreachable, and a
  token resolving to nothing is still an empty string — existing flat templates
  are unchanged.

  `formSubmit` no longer fires when the form is invalid. It previously emitted
  unconditionally after its validation pass, carrying `isValid: false`, which
  forced hosts to re-validate defensively. Anything relying on being notified of
  a rejected submission should listen to `formDataChange`, which still reports
  every verdict.

## 0.16.0

### Minor Changes

- 40aa70f: Address every brick by path

  `updateBrickConfigs`, `updateBrickStyles`, `updateBrickValidations` and
  `updateBrickRules` took a `uid` while `addBrick`, `removeBrick`, `moveBrick` and
  `duplicateBrick` took a path. They now all take a path, so there is one way to
  point at a brick instead of two.

  `pointerOfUid` is gone — with nothing addressed by uid, it had no callers. Use
  `getBrickAt(spec, path)` to reach a brick and `pointerFromPath(path)` for its
  JSON Pointer.

  `fk-form-render`'s `selectedUid` prop is now `selectedPath`, and the
  `brickConfigsChange`, `brickStylesChange`, `brickValidationsChange` and
  `brickRulesChange` events carry `path` instead of `uid`.

  A path that does not resolve to a brick now throws instead of silently
  resolving to the root. `getBrickAt` previously returned the root for any string
  without a dot separator, which made a malformed path edit the wrong node.

## 0.15.2

### Patch Changes

- 442868b: ajv, ajv-errors and ajv-formats are now bundled into the published
  build instead of being runtime dependencies. ajv-errors reads ajv's
  codegen internals, so it silently emits invalid JavaScript when the two
  resolve to different copies — which is what a consuming app gets as
  soon as anything else (eslint, for one) holds the hoisted `ajv` slot.
  The schema then fails to compile and validation is skipped entirely.
  Bundling removes the resolution from the equation: applications declare
  nothing, and a duplicate ajv elsewhere in the tree no longer reaches
  this package. Consumers who bundle for the browser pay 0.7 KB gzipped
  for it, since their bundler already pulled ajv in.

## 0.15.1

### Patch Changes

- 53196e1: A validation schema that fails to compile no longer disables validation
  silently. `compiledValidator` swallowed the error and returned no
  validator, so `validateFormData` answered `valid: true` for every
  payload — a fail-open that hid a duplicated ajv instance in a consuming
  app for as long as it took to notice submissions were never rejected.
  The failure now surfaces through the `warnings` channel alongside the
  reason.

## 0.15.0

### Minor Changes

- 124eb56: New `lintSpec(spec)` reports the spec mistakes that fail silently:
  validations declared on a brick with no `dataType` (they are skipped
  entirely, client and server), data-carrying bricks without a `key`,
  duplicate keys colliding in the form data, and collections with no row
  template. `validateFormData` now also returns `warnings` when it had to
  skip validations that way, so the failure stops being invisible.

## 0.14.0

### Minor Changes

- b9ea5c5: Brick `uid`s become a builder-session detail instead of part of the
  stored spec. `fk-form-builder` hydrates missing uids whenever a spec
  loads — until now it only did so for clipboard imports, so a spec passed
  through the `spec` prop without uids could not be selected or edited at
  all, silently — and strips them from the spec and patches it emits.
  `convertFormioForm` no longer emits them either.

  Nothing on the render path ever read `uid`: validation, rules, recap and
  nested-form expansion are unaffected, and patches address bricks by JSON
  path. New core helpers `ensureBrickUids`, `stripBrickUids` and
  `stripUidsFromPatches` make the transform available to any host.

## 0.13.4

### Patch Changes

- fb4b1ce: `convertFormioForm` no longer crashes on option lists of scalars.
  Form.io commonly emits `data.json: ["A0", "A1", "LETTER"]`, and the
  converter assumed every item was an object — `"value" in items[0]` threw
  `TypeError: ... is not an Object`. Scalar items now become
  `{ label: String(item), value: String(item) }`, objects keep their
  `valueProperty` / template mapping, and mixed or empty lists are handled.
  The same hardening covers `values` lists, where scalars used to convert
  silently into empty options.

## 0.13.3

## 0.13.2

## 0.13.1

## 0.13.0

## 0.12.0

## 0.11.1

## 0.11.0

## 0.10.1

### Patch Changes

- 91b49e8: FetchDataSourceService now throws when a data source returns a non-array
  payload instead of silently coercing it to an empty list — an API error
  notice used to hide behind an empty select.

## 0.10.0

### Minor Changes

- e5b0da3: The native select gains every option source the web has — remote HTTP
  with `{token}` interpolation, header lines and debounced
  search-as-you-type, catalog through optionSourceService, dataMap paths
  and sandboxed JS — plus a search field and loading state in the sheet;
  the remote-options helpers move from wc into core for that. The data
  grid arrives natively: rows as cards rendered through the same brick
  registry (custom bricks work inside a grid for free), with add, remove,
  reorder and per-row validation. The stepper gets a proper design:
  numbered circles joined by progress connectors, done checkmarks and a
  full-width primary action.

## 0.9.0

### Minor Changes

- 2c9e8de: Six more native bricks: recap, content, hidden, tags, select boxes and
  address — 24 of the 30 web bricks now render natively. The recap
  summarization (`collectRecapItems`, `RecapItem`) moves from the wc brick
  into core so both renderers share the exact same walk; wc consumes it
  from there.

## 0.8.0

## 0.7.1

## 0.7.0

### Minor Changes

- 66d9d05: New package: `formkrafter-react-native`, a renderer for React Native and
  Expo. It ships the form engine (state, touched tracking, rules, nested-form
  expansion, validation) as a framework-agnostic class plus a React hook, a
  native brick registry, a theme provider mirroring the web tokens, and a
  first set of bricks: text variants, number, checkbox, select and the
  column/row/group layouts.

  To share the plumbing across renderers, core now exports the chrome
  translations (`fkT`, `fkTOr`, `setFkTranslations`, `frFkTranslations`), the
  brick data helpers (`getBrickData`, `wrapBrickData`) and the option parser
  (`normalizeOptions`). The wc package re-exports all of them, so nothing
  changes for existing consumers.

## 0.6.2

## 0.6.1

## 0.6.0

### Minor Changes

- 5599714: **Breaking:** `JsRunnerService.validateJs()` now returns `{ valid }` instead of
  `{ valide }`.

  The misspelling was part of the public interface, so anyone implementing a
  custom JS runner or reading the result inherited it. The result type is now
  exported as `JsValidationResult`:

  ```ts
  import type { JsValidationResult } from "@streamline-pulse/formkrafter-core";

  const { valid, error } = services.jsRunnerService.validateJs(code);
  ```

  If you read `validation.valide`, rename it to `validation.valid`. If you
  implement `JsRunnerService` yourself, return `valid` from `validateJs`. Nothing
  else changes — the semantics and the `error` field are untouched.

  **Also removed:** the `JsRunnerServiceImplementation` export, an unused alias of
  `SandboxJsRunnerService`. Import `SandboxJsRunnerService` directly.

## 0.5.1

## 0.5.0

### Minor Changes

- 0b2cf38: Slimmer specs for option-heavy forms:

  - `convertFormioForm` now emits static options as a compact newline string whenever every option's label equals its value (the common case in Form.io exports) — real production specs shrink up to 4× vs the Form.io definition. Lists where labels differ keep the `{ label, value }` object form.
  - The converter warns when a component embeds more than 100 static options, recommending a remote source or a shared catalog.
  - New `catalog` options source for select/multi-select: set `optionsRef` and the options are resolved through the new `services.optionSourceService` (default `FetchOptionSourceService`: treats the ref as a URL, supports `baseUrl`, headers, credentials and per-URL caching). Store a big list once, reference it from any number of forms.

## 0.4.0

### Minor Changes

- da442d9: Code brick and a friendlier empty canvas.

  - New `code` input brick: a CodeMirror editor (lazy-loaded, One Dark in dark contexts) for collecting JavaScript or any code snippet as a string value; shows a static preview inside the builder canvas.
  - Code editors gain JavaScript autocompletion: language snippets plus the form's field keys, offered as bare variables and as `dataMap.<key>` completions — in the code brick (keys from the rendered form) and in every builder editor (rules, custom validator, JS options).
  - The empty builder canvas is now a single large drop zone — the "your form is empty" message and the drop target are one and the same, so the first brick can be dropped anywhere on it.

- 9f48150: Input masks, data-grid row reordering, nested option keys and a dark code editor.

  - Text and phone bricks support a `mask` config (`9` digit, `a` letter, `A` uppercase letter, `*` alphanumeric — literals auto-inserted), editable in the property panel. The Form.io converter maps `inputMask` to it.
  - Data-grid rows can be reordered with accessible up/down buttons; per-row touched state follows the move.
  - `labelKey` / `valueKey` accept dotted paths (`name.common`) for object-shaped options, in every options source.
  - The code editor switches to the One Dark theme when rendered inside a dark context (`.dark` or `data-fk-theme="dark"`).

- a7b15b8: Nested forms: reference a form inside another form.

  - New `nested-form` brick: point it at another spec through its `specRef` config (editable in the property panel). At render time the referenced form is resolved and inlined as a labelled group — fields, validations and rules included.
  - New `services.specSourceService` (default: `FetchSpecSourceService`, fetches the ref as a URL with optional `baseUrl`/headers/credentials and caching) — override it to load specs from your own store.
  - New core APIs `expandSpec(spec, options?)` and `hasNestedForms(spec)`: the async expansion pass inlines every reference (cycle detection, configurable depth limit) and returns a plain spec that the whole synchronous pipeline — validation, rules, recap, backend `validateFormData` — consumes unchanged.
  - `fk-form-render` expands automatically, with a loading state and an inline alert when a reference cannot be resolved.
  - The Form.io converter maps `form` components to `nested-form` bricks (their reference kept as `specRef`).

## 0.3.0

### Minor Changes

- e48934e: Multi-file uploads and a much lighter render bundle.

  - The file brick now supports `multiple: true` in its configs: the value becomes an `UploadedFile[]`, each file has its own remove button (calling the upload service's `remove`), and an "+ Add a file" button appends more. The Form.io converter maps `multiple` file components to it (dataType `array`).
  - CodeMirror is now loaded lazily by `fk-code-editor`: it only downloads when a code editor is actually shown (Rules/JS panels in the builder). Render-only consumers no longer pay for it — the FormKrafter chunk of a typical app drops from ~1 MB to ~424 KB minified (~125 KB gzip).

### Patch Changes

- 973d369: Accessibility pass on the rendered form controls.

  - Select / multi-select now implement the WAI-ARIA combobox pattern: focusable trigger (`role="combobox"`, `aria-expanded`, `aria-controls`), listbox with per-option ids and `aria-activedescendant`, full keyboard support (ArrowUp/Down, Home/End, Enter, Escape with focus return, Tab closes), highlighted active option, accessible labels on chip-remove and clear buttons, `aria-invalid` when the field has an error.
  - Validation errors render as `role="alert"` live regions and native inputs (text family, textarea, number, date, radio group) carry `aria-invalid`.
  - Stepper steps are real buttons with `aria-current="step"`; tabs get `aria-selected`, roving tabindex and ArrowLeft/ArrowRight navigation.
  - Consistent `:focus-visible` outlines across all interactive controls.

## 0.2.0

### Minor Changes

- 700b6f9: New `convertFormioForm(form)` in the core: converts a Form.io form definition into a FormKrafter spec.

  - Inputs: textfield, textarea, number, currency, password, email, url, phoneNumber, datetime/day/time, checkbox, selectboxes, select (static values, multiple, remote url with valueProperty/template/searchField), radio, tags, hidden, file, signature, address.
  - Layout: panel/fieldset/well/container → group, columns → row + columns, tabs → tabs, datagrid/editgrid → data-grid, wizard display → stepper.
  - Validations (required, min/maxLength, min/max, pattern, customMessage) and simple conditionals (`show/when/eq` → hidden rule in json-logic) carry over.
  - Anything unmappable is reported in the returned `warnings` array instead of failing.

- 00bba5a: Recap brick, URL uploads and Form.io converter hardening.

  - New `recap` brick (output): live summary of every filled entry of the form — labels resolved per locale, option values shown as their labels, collections listed row by row, rule-hidden and `_`-private fields excluded. Powered by a new `rootSpec` prop available to all bricks.
  - New `UrlFileUploadService` in the core: multipart upload to a configurable URL (global default or per-brick `uploadUrl` config) with `remove()` support; the file brick now calls `remove` when a file is cleared and shows upload/delete errors.
  - Form.io converter: `dataSrc: "json"` select options, `validate.custom` auto-converted to a sandboxed custom validator, javascript `logic` triggers converted to rules, `filePattern`/`multiple`/storage URL mapping, empty validation bounds ignored, and conditional visibility now wins over the `hidden` flag.
  - radio and select-boxes bricks accept object-shaped options (`[{ label, value }]`) and store values while displaying labels.

## 0.1.1

### Patch Changes

- Fix internal dependency ranges: 0.1.0 was published with workspace dependencies resolved to the non-existent 0.0.1 (stale lockfile at publish time). No code changes.

## 0.1.0

### Minor Changes

- Initial public release of FormKrafter: framework-agnostic drag & drop form builder.

  - `formkrafter-core`: form specs, RFC 6902 ops with undo/redo, Ajv validation with localized messages, sandboxed rules engine (no eval), backend `validateFormData`, injectable services.
  - `formkrafter-wc`: Stencil web components — `fk-form-builder`, `fk-form-render`, 27 built-in bricks, theming via `--fk-*` tokens with dark mode, builder chrome i18n (en/fr), remote selects with auth-aware headers.
  - `formkrafter-react` / `formkrafter-vue`: generated bindings for the web components.
