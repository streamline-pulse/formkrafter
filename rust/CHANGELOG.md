# Changelog

## Unreleased

- `country` must be a known ISO code, among the `countries` of the field; a `phone` with `countryPicker` must be an
  international number (`+2290197123456`), of one of its countries.
- `rating` must be a whole number from 1 to its `stars`.
- A required `consent` must be `true`: `false`, accepted until now, counts as missing and has its own message.
- `lint_spec` reports an image that says nothing to somebody who cannot see it (`image-without-text`), and no longer
  an image placed in a row.

## 0.3.0

Follows `@streamline-pulse/formkrafter-core` 0.44.0.

- `unique` says who may give the answer again: `UniqueCheck.reuse` is `own` (the same person, once their request is over)
  or `never` (the value of the validation).

## 0.2.0

Follows `@streamline-pulse/formkrafter-core` 0.43.0.

- Dates: `date`, `datetime`, `time` and `date-range` values must be real ones, and `earliest`, `latest`,
  `closedWeekdays` and `closedDates` are checked. `validate_form_data_with` takes
  `ValidateOptions`, whose `now` is what the limits that follow today read.
- The rules and the checks of a collection's row read the answers around it, as the renderers do (`row_scope`).
- The rules decide what is required, `check` compares an answer with the others, a field can carry several patterns,
  and a calculated field is refused when it does not hold its calculation.
- A rule that requires a field through JavaScript is refused, as one that hides it already was.
- `prepare_form_data` empties the hidden fields that ask for it and computes the calculated ones, before the validation.
- `default_form_data_at` reads the dates that start at today. JsonLogic knows `round`, `daysBetween`, `monthsBetween`
  and `yearsBetween`.
- `step`, `decimals`, `minWords`, `maxWords`, `inOptions`, `fileTypes` and `maxFileSize` are checked, and `minItems`
  counts a collection that was never opened as empty. `{label}` in a message is the name of the field.
- `collect_unique_checks` gives the answers to look up for the fields that carry `unique`.
- `prepare_form_data` tidies the texts (`trim`, `textCase`).
- `javascript_hiding` is now `javascript_deciding`, which takes the effect to look for.

## 0.1.2

Follows `@streamline-pulse/formkrafter-core` 0.42.0.

- `ohada-rccm` accepts the 2019 OHADA nomenclature (`TG-LFW-01-2014-G10-00020`) as well as the older one, whatever
  spaces and dashes are typed.

## 0.1.1

Follows `@streamline-pulse/formkrafter-core` 0.38.3.

- The row template of a collection is checked even when the data has no rows: a schema that does not compile
  returns `ValidateError::SchemaInvalid` whatever the data. `assert_schema_compiles` checks a spec without data.

## 0.1.0

First release, following `@streamline-pulse/formkrafter-core` 0.38.2.

- Validation schema, form data validation with error details, lint, default messages, JsonLogic rules and
  identifier checks (national and tax numbers, IBAN, plates, company registries, MRZ), at parity with the core
  through the shared fixtures in `parity/`.
- A schema that does not compile returns `ValidateError::SchemaInvalid` instead of accepting every submission.
- `assert_supported` refuses `pattern` validations Rust's `regex` cannot run (look-around, backreferences).
- An `mrz` value without a readable zone (`raw`) is invalid.
- Patterns follow JavaScript's `RegExp`: `.`, `\s`, `\b`, class escapes, `[]`/`[^]`, `\0`, `\cX`.
