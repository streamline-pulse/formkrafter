# @streamline-pulse/formkrafter-react-native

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
- Updated dependencies [ff1099f]
- Updated dependencies [bb7c2fd]
- Updated dependencies [d21b525]
  - @streamline-pulse/formkrafter-core@0.46.0

## 0.45.0

### Minor Changes

- 5a710a7: `<fk-form-builder>` takes a `height`, in any CSS unit. Its palette, its canvas and its property panel then scroll apart:
  the toolbar and the search of the palette stay in sight. Without it, the builder still grows with what it holds.

### Patch Changes

- Updated dependencies [8253360]
- Updated dependencies [5a710a7]
  - @streamline-pulse/formkrafter-core@0.45.0

## 0.44.0

### Minor Changes

- 1a10fe5: `unique` says who may give the answer again: the same person once their request is over (`own`, the default), or nobody
  (`"value": "never"`). The builder asks it, and each question to the host carries it as `reuse`, in the browser and from
  `collectUniqueChecks`.

### Patch Changes

- Updated dependencies [1a10fe5]
  - @streamline-pulse/formkrafter-core@0.44.0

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

- dd7f5f6: More checks, set in the builder and applied again by the server: `step`, `decimals`, `minWords`, `maxWords`, `inOptions`,
  `fileTypes`, `maxFileSize`, and the number of rows of a data grid. A file that would be refused is no longer uploaded.
  `unique` asks the host through `services.uniquenessService`, and `collectUniqueChecks` gives the server what to look up.

  `{label}` in a message is the name of the field (`configs.errorLabel`, or its label). `configs.validateOn` shows the errors
  while typing, when the field is left or once the form is submitted. `configs.trim` and `configs.textCase` tidy a text, and
  `configs.thousands` sets the thousands of a number apart.

  A `stepper` now checks each step before the next one opens; `"validateSteps": false` keeps the former behaviour.

### Patch Changes

- Updated dependencies [582b707]
- Updated dependencies [fa2063a]
- Updated dependencies [bbb5090]
- Updated dependencies [dd7f5f6]
  - @streamline-pulse/formkrafter-core@0.43.0

## 0.42.0

### Minor Changes

- 4f2e662: Dependent lists, and the OHADA company number of 2019.

  - A choice its list no longer has is removed when the answer the list follows changes, in the form and in the rows of a grid. Saved answers are never touched when a form is opened, and a list that cannot be read changes nothing.
  - The builder sets the filter of a catalog list by choosing a field or a value; the written `optionsRef` is still there. `contextFields` names the answers the host gives beside the fields.
  - An option with `retired: true` is no longer offered, and still shows its label in the answers that have it.
  - An answer goes into an `optionsRef` query encoded. React Native fills in the ref too, and shows the label of a saved choice before the list is opened.
  - `ohada-rccm` accepts the 2019 nomenclature (`TG-LFW-01-2014-G10-00020`) as well as the older one, whatever spaces and dashes are typed.
  - New in the core: `ChoiceKeeper`, `parseOptionsRef`, `resolveOptionsRef`, `writeOptionsRef`.

### Patch Changes

- Updated dependencies [4f2e662]
  - @streamline-pulse/formkrafter-core@0.42.0

## 0.41.0

### Minor Changes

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

- 76c3e0e: A row of a data grid keeps what belongs to it when the rows above it change.

  - On the web, a file sent from a row went to the next one, or was lost, when a row above was
    removed before the file arrived.
  - A row moved with its arrow buttons keeps the keyboard focus, so it can be moved again.

- 76c3e0e: The currency of an amount and the unit of a measure on screen are the ones stored.

  - A currency or a unit chosen before the number was typed stayed on screen, but the default one was
    stored. It is now stored with the number, and stays when the number is cleared and typed again.
  - On the web, changing the currency of an amount stored the right one, but could show another.

### Patch Changes

- Updated dependencies [3cb2780]
- Updated dependencies [46590cf]
  - @streamline-pulse/formkrafter-core@0.41.0

## 0.40.0

### Patch Changes

- Updated dependencies [14fc782]
  - @streamline-pulse/formkrafter-core@0.40.0

## 0.39.1

### Patch Changes

- @streamline-pulse/formkrafter-core@0.39.1

## 0.39.0

### Minor Changes

- 08ba18a: A content block can hold HTML (`format: "html"`): the web component shows it cleaned of scripts, handlers and unsafe links, the native renderer as plain text. FormIO content and HTML elements convert to it.

### Patch Changes

- Updated dependencies [08ba18a]
  - @streamline-pulse/formkrafter-core@0.39.0

## 0.38.5

### Patch Changes

- @streamline-pulse/formkrafter-core@0.38.5

## 0.38.4

### Patch Changes

- Updated dependencies [d7d2b7b]
  - @streamline-pulse/formkrafter-core@0.38.4

## 0.38.3

### Patch Changes

- Updated dependencies [d587420]
  - @streamline-pulse/formkrafter-core@0.38.3

## 0.38.2

### Patch Changes

- Updated dependencies [6df7652]
  - @streamline-pulse/formkrafter-core@0.38.2

## 0.38.1

### Patch Changes

- Updated dependencies [f062be5]
  - @streamline-pulse/formkrafter-core@0.38.1

## 0.38.0

### Patch Changes

- @streamline-pulse/formkrafter-core@0.38.0

## 0.37.0

### Patch Changes

- @streamline-pulse/formkrafter-core@0.37.0

## 0.36.0

### Minor Changes

- 7595c23: Dense rows for tables. `layout.labels: "hidden"` on a row hides its fields' labels from view and keeps them as accessible names, so a row of checkbox, select and url is one control high; a checkbox keeps its label beside the box. `layout.columns` also takes one track size per column, e.g. `["auto", "1fr", "2fr", "auto"]` (`auto`, `min-content`, `max-content`, `fr`, `px`, `rem`, `em`, `ch`, `%`, `minmax(a, b)`), so a checkbox column takes only its content and a four-field row stays on one line in a 560px container instead of wrapping under the 12rem minimum. In such a row each field keeps its column: a field hidden by a rule leaves its cell empty, so the next fields stay aligned. The row still stacks one field per line under 36rem. The number form of `layout.columns` is unchanged. The JSON schema accepts both forms and `layout.labels`.

  **Visible change to existing forms — select.** A select used to open a « Search… » box whatever its length, and always showed a « × » once a value was chosen. Two new configs control this, with defaults that change what existing forms show:

  - `configs.searchable`: `"auto"` (the default) shows the search box only above 7 options, or when the server searches (`remote` with `searchParam`); `true` or `false` forces it. A short list now opens as a plain list driven from the field itself: arrows, Home/End, Enter or Space to pick, a letter to jump. Set `searchable: true` to keep the previous behaviour. React Native follows the same rule.
  - `configs.clearable`: the « × » that empties a single select is now hidden when the field is required (it could only produce a « required » error); `clearable: true` brings it back, `clearable: false` hides it on an optional field. The trigger also carries `aria-required`.

  The bundle size in the web components README was measured at v0.5.0 (~205 KB gzipped for the renderer). It now gives the eager cost measured on v0.34.0 by a new `bun run size:eager` script: about 145–155 KB gzipped before a form shows, whether a page imports only the renderer or every component, and about 355–370 KB counting the lazily loaded chunks (code editor, map). `styles.css` is 2.7 KB gzipped, not 1.6 KB.

### Patch Changes

- Updated dependencies [7595c23]
  - @streamline-pulse/formkrafter-core@0.36.0

## 0.35.0

### Minor Changes

- b1c7c82: Forms written by a language model. `schema/form-spec.strict.schema.json` (exported as `@streamline-pulse/formkrafter-core/schema/form-spec.strict.schema.json`) is the AI profile of the form spec, accepted by OpenAI strict structured output: a root `{ form }`, one closed definition per brick id (a `select` has its `options`), every property present and nullable when optional, and rules as `hiddenWhen` / `disabledWhen` holding a JsonLogic subset (`var`, `==`, `!=`, `!`, `>`, `>=`, `<`, `<=`, `in`, `and`, `or`, `+`, `if`). It is generated from the new brick catalog (`BRICK_CATALOG`, with `AI_EXCLUDED_BRICKS` naming the bricks a model does not write and why). `fromStrictSpec(output)` turns the model's output into a canonical spec that `fk-form-render` and `validateFormData` take unchanged. The canonical `form-spec.schema.json` does not change. New guide: « Generating forms with an LLM ».

### Patch Changes

- Updated dependencies [b1c7c82]
  - @streamline-pulse/formkrafter-core@0.35.0

## 0.34.0

### Minor Changes

- ccf34aa: Rows lay out the fields that are shown. A field hidden by a rule used to keep its column (its empty `<fk-brick-render>` host stayed in the row) and a gap in its group; the host is now hidden, so the fields still shown share the row and hidden bricks add no space. A row, column or group whose bricks are all hidden is hidden too, legend included. A row is a grid: it wraps when a column would be narrower than `--fk-row-min` (12rem) and shows one field per line under 36rem, and a group no longer pushes the page sideways on a phone. Labels, controls, hints and errors share tracks across a row and a data-grid row, so a two-line label or a hint under one field no longer shifts the controls, and a checkbox sits on the line of its neighbours' controls. Data-grid cells keep regular columns.

  Checkboxes, radio buttons and select boxes show their `configs.description` and the required mark, like the other fields. A select shows its chosen value on two lines at most, with the whole label as a tooltip. The required mark, the submit button and the MRZ and range parts read the theme tokens (`--fk-color-danger`, `--fk-color-primary`, the new `--fk-color-on-primary`, …), so they follow dark mode.

  New `layout` on a brick spec: `layout.columns` on a row gives it that many equal columns (a lone field keeps its share), `layout.span` on a child sets how many it takes. `lintSpec` reports a content brick placed in a row (`content-in-row`); the Python port reports it too.

### Patch Changes

- Updated dependencies [ccf34aa]
  - @streamline-pulse/formkrafter-core@0.34.0

## 0.33.0

### Patch Changes

- Updated dependencies [6b2a74f]
  - @streamline-pulse/formkrafter-core@0.33.0

## 0.32.1

### Patch Changes

- @streamline-pulse/formkrafter-core@0.32.1

## 0.32.0

### Minor Changes

- d6a2946: React Native: the document brick can pick a file or take a photo when the host installs `services.filePickerService` (camera or document picker), then sends it to the document reader like the web brick.

### Patch Changes

- Updated dependencies [d6a2946]
  - @streamline-pulse/formkrafter-core@0.32.0

## 0.31.1

### Patch Changes

- Updated dependencies [c44ceec]
  - @streamline-pulse/formkrafter-core@0.31.1

## 0.31.0

### Patch Changes

- Updated dependencies [b6833bc]
  - @streamline-pulse/formkrafter-core@0.31.0

## 0.30.0

### Minor Changes

- e369763: Measures and registries: a `measure` brick (number + unit in a family, with the base-unit equivalent kept for totals), a `vehicle-plate` brick (per-country formats, formatted on blur) and a `company-registry` brick (OHADA RCCM, French RCS, generic), with their validator formats `plate-*` / `registry-*`.

### Patch Changes

- Updated dependencies [e369763]
  - @streamline-pulse/formkrafter-core@0.30.0

## 0.29.0

### Minor Changes

- 90dec4b: Documents: a `document` brick reads a scanned or uploaded document through the host's `services.documentReaderService` (default `FetchDocumentReaderService` posting the file to `readUrl`), shows the text and the requested fields (`fields`, editable), and can fill other form keys (`fills`). Bricks can now patch several form keys at once through `onDataPatch`.

### Patch Changes

- Updated dependencies [90dec4b]
  - @streamline-pulse/formkrafter-core@0.29.0

## 0.28.1

### Patch Changes

- @streamline-pulse/formkrafter-core@0.28.1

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

### Patch Changes

- Updated dependencies [9f0dd16]
  - @streamline-pulse/formkrafter-core@0.28.0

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

### Patch Changes

- Updated dependencies [13d3dd7]
- Updated dependencies [c6d935d]
- Updated dependencies [3c9d0e3]
- Updated dependencies [763eea6]
  - @streamline-pulse/formkrafter-core@0.27.0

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

### Patch Changes

- Updated dependencies [fd2ec53]
  - @streamline-pulse/formkrafter-core@0.26.0

## 0.25.0

### Patch Changes

- Updated dependencies [875742a]
  - @streamline-pulse/formkrafter-core@0.25.0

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

### Patch Changes

- Updated dependencies [72b4fa0]
  - @streamline-pulse/formkrafter-core@0.24.0

## 0.23.0

### Minor Changes

- 6ef62cd: **`notes`: remind the reviewer of the previous verdict.** When an applicant
  resubmits after a review, the next reviewer had no trace of what was flagged
  the first time. `<fk-form-review>` and `<fk-form-render>` take `notes`, an
  annotation map shown as a muted "Flagged in the previous review" reminder
  under the fields, while the new review starts empty.

### Patch Changes

- Updated dependencies [6ef62cd]
  - @streamline-pulse/formkrafter-core@0.23.0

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

### Patch Changes

- Updated dependencies [aa54f34]
- Updated dependencies [13333b1]
  - @streamline-pulse/formkrafter-core@0.22.0

## 0.21.0

### Patch Changes

- Updated dependencies [dbc57f0]
  - @streamline-pulse/formkrafter-core@0.21.0

## 0.20.0

### Patch Changes

- Updated dependencies [0031564]
  - @streamline-pulse/formkrafter-core@0.20.0

## 0.19.0

### Minor Changes

- 2b1c1d6: Accept `disabled` alongside `readOnly`

  `fk-form-render` takes a `disabled` prop with the same effect as `readOnly`.
  Both render every control with the HTML `disabled` attribute, never `readonly`:
  `readonly` has no meaning on a select, a checkbox or a radio, so honouring the
  HTML distinction would lock text fields one way and everything else another.
  Layout and navigation stay interactive either way.

### Patch Changes

- @streamline-pulse/formkrafter-core@0.19.0

## 0.18.1

### Patch Changes

- @streamline-pulse/formkrafter-core@0.18.1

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

- 4faed26: Bring the native renderer up to the web surface

  `FormRenderer` takes `readOnly`, `FormEngine` accepts an `onValidityChange`
  callback fired on construction and on every change, and required fields carry an
  asterisk plus a spoken "(required)" in their accessibility label.

  Native bricks now receive their `validations`, which the walker never passed
  before — that is what made a required marker impossible.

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

- Updated dependencies [7ebaee6]
- Updated dependencies [c4e444f]
- Updated dependencies [e1fc027]
  - @streamline-pulse/formkrafter-core@0.18.0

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

- Updated dependencies [23c3cab]
  - @streamline-pulse/formkrafter-core@0.17.1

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

### Patch Changes

- Updated dependencies [8c70ae9]
  - @streamline-pulse/formkrafter-core@0.17.0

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

### Patch Changes

- Updated dependencies [40aa70f]
  - @streamline-pulse/formkrafter-core@0.16.0

## 0.15.2

### Patch Changes

- Updated dependencies [442868b]
  - @streamline-pulse/formkrafter-core@0.15.2

## 0.15.1

### Patch Changes

- Updated dependencies [53196e1]
  - @streamline-pulse/formkrafter-core@0.15.1

## 0.15.0

### Patch Changes

- Updated dependencies [124eb56]
  - @streamline-pulse/formkrafter-core@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [b9ea5c5]
  - @streamline-pulse/formkrafter-core@0.14.0

## 0.13.4

### Patch Changes

- Updated dependencies [fb4b1ce]
  - @streamline-pulse/formkrafter-core@0.13.4

## 0.13.3

### Patch Changes

- 8d4fa0a: Rules now apply to bricks inside a data grid row: the grid rendered its
  rows through its own mini-walker, which looked bricks up in the registry
  but never resolved their rules — a field hidden or disabled by a rule
  showed up anyway, unlike the web grid. Row rendering now goes through
  the same renderBrick path as the form walker, so the two cannot drift.
  - @streamline-pulse/formkrafter-core@0.13.3

## 0.13.2

### Patch Changes

- cdef80d: Under react-native-web the date bricks now render the browser's native
  date, time and datetime-local inputs — the community picker does nothing
  on web — with the same stored formats. The signature pad follows the
  theme: surface background, text-colored ink, and the background is baked
  into the serialized SVG so a dark-theme signature stays readable wherever
  the stored image is displayed.
  - @streamline-pulse/formkrafter-core@0.13.2

## 0.13.1

### Patch Changes

- c9622ff: Text on primary-colored buttons now uses the surface token instead of
  hardcoded white: on the dark theme the primary is a light teal and white
  text sat at 2.4:1 — the surface color reads at 7.3:1 dark and keeps the
  exact same look in light. Found by extending the axe scan to the dark
  scheme, which now runs in CI.
  - @streamline-pulse/formkrafter-core@0.13.1

## 0.13.0

### Minor Changes

- fb9adc8: The signature brick arrives on a `formkrafter-react-native/signature`
  entry point (react-native-svg as an optional peer), storing a data URL
  like the web brick — image/svg+xml here. Every relative import in the
  package now carries its .js extension: the packed-tarball smoke test
  caught the entry points failing strict ESM resolution, the exact bug
  class the web wrappers hit before their fix.

### Patch Changes

- @streamline-pulse/formkrafter-core@0.13.0

## 0.12.0

### Minor Changes

- 7f53e78: Grid rows now count in the global validate() verdict — the engine
  validates through core's validateFormData, which descends into
  collection rows, and a validation epoch in the snapshot makes the grid
  surface every row error after a global validation. The tabs layout
  arrives with its validate-before-leaving gate. The file brick lands on a
  new `formkrafter-react-native/file` entry point backed by
  expo-document-picker as an optional peer, uploading through core's
  fileUploadService with the same stored shape as the web. Validation is
  also memoized per change instead of running twice per keystroke.

### Patch Changes

- @streamline-pulse/formkrafter-core@0.12.0

## 0.11.1

### Patch Changes

- 5168dcc: The engine and renderers now guard against a missing spec — during a
  Metro fast refresh the spec module can be undefined for one frame, and
  it used to reach core's WeakMap-backed validator caches and crash with
  "WeakMap key must be an Object". Same protection the web renderer always
  had.
  - @streamline-pulse/formkrafter-core@0.11.1

## 0.11.0

### Patch Changes

- @streamline-pulse/formkrafter-core@0.11.0

## 0.10.1

### Patch Changes

- Updated dependencies [91b49e8]
  - @streamline-pulse/formkrafter-core@0.10.1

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

### Patch Changes

- Updated dependencies [e5b0da3]
  - @streamline-pulse/formkrafter-core@0.10.0

## 0.9.0

### Minor Changes

- 2c9e8de: Six more native bricks: recap, content, hidden, tags, select boxes and
  address — 24 of the 30 web bricks now render natively. The recap
  summarization (`collectRecapItems`, `RecapItem`) moves from the wc brick
  into core so both renderers share the exact same walk; wc consumes it
  from there.

### Patch Changes

- Updated dependencies [2c9e8de]
  - @streamline-pulse/formkrafter-core@0.9.0

## 0.8.0

### Minor Changes

- 5cdd4b6: The native renderer now covers real production forms: a stepper wizard
  with per-step validation, step navigation gating and submit (ported from
  fk-stepper), radio and multi-select bricks, and date/time/datetime bricks
  on a dedicated `formkrafter-react-native/date` entry point backed by
  `@react-native-community/datetimepicker` as an optional peer — apps opt
  in with `registerNativeDateBricks()`, everyone else never resolves the
  native module.

### Patch Changes

- @streamline-pulse/formkrafter-core@0.8.0

## 0.7.1

### Patch Changes

- @streamline-pulse/formkrafter-core@0.7.1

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

### Patch Changes

- Updated dependencies [66d9d05]
  - @streamline-pulse/formkrafter-core@0.7.0
