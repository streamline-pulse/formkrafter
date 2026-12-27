# Changelog

## Unreleased

- Dates: `date`, `datetime`, `time` and `date-range` values must be real ones, and `earliest`, `latest`,
  `closedWeekdays` and `closedDates` are checked. `validate_form_data_with` takes
  `ValidateOptions`, whose `now` is what the limits that follow today read.
- The rules and the checks of a collection's row read the answers around it, as the renderers do (`row_scope`).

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
