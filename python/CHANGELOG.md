# Changelog

## Unreleased

- `country` must be a known ISO code, among the `countries` of the field; a `phone` with `countryPicker` must be an
  international number (`+2290197123456`), of one of its countries.
- `rating` must be a whole number from 1 to its `stars`.
- A required `consent` must be `true`: `false`, accepted until now, counts as missing and has its own message.
- `lint_spec` reports an image that says nothing to somebody who cannot see it (`image-without-text`), and no longer
  an image placed in a row.

## 0.5.0

Follows `@streamline-pulse/formkrafter-core` 0.44.0.

- `unique` says who may give the answer again: `UniqueCheck.reuse` is `own` (the same person, once their request is over)
  or `never` (the value of the validation).

## 0.4.0

Follows `@streamline-pulse/formkrafter-core` 0.43.0.

- Dates: `date`, `datetime`, `time` and `date-range` values must be real ones, and `earliest`, `latest`,
  `closedWeekdays` and `closedDates` are checked. `validate_form_data` takes `time_zone` and `now` for the
  limits that follow today.
- The rules and the checks of a collection's row read the answers around it, as the renderers do (`row_scope`).
- The rules decide what is required, `check` compares an answer with the others, a field can carry several patterns,
  and a calculated field is refused when it does not hold its calculation.
- A rule that requires a field through JavaScript is refused, as one that hides it already was.
- `prepare_form_data` empties the hidden fields that ask for it and computes the calculated ones, before the validation.
- `default_form_data` reads the dates that start at today. JsonLogic knows `round`, `daysBetween`, `monthsBetween`
  and `yearsBetween`.
- `step`, `decimals`, `minWords`, `maxWords`, `inOptions`, `fileTypes` and `maxFileSize` are checked, and `minItems`
  counts a collection that was never opened as empty. `{label}` in a message is the name of the field.
- `collect_unique_checks` gives the answers to look up for the fields that carry `unique`.
- `prepare_form_data` tidies the texts (`trim`, `textCase`).

## 0.3.1

Follows `@streamline-pulse/formkrafter-core` 0.42.0.

- `ohada-rccm` accepts the 2019 OHADA nomenclature (`TG-LFW-01-2014-G10-00020`) as well as the older one, whatever
  spaces and dashes are typed.

## 0.3.0

Follows `@streamline-pulse/formkrafter-core` 0.38.3.

- A schema that does not compile raises `SchemaInvalid` instead of accepting every submission, including the
  row template of a collection with no rows; `assert_schema_compiles` checks a spec without data.
- `pattern` validations run in linear time instead of on `re`, which backtracks: a crafted value can no longer
  hang the server. Backreferences, lookbehind and patterns over 10 000 steps are refused.
- An `mrz` value without a readable zone (`raw`) is invalid; the core now agrees.
- Patterns follow JavaScript's `RegExp`: `.`, `\s`, `\b`, class escapes, `[]`/`[^]`, `\cX`.
- `Number("0x+1")` and `Number("0x1_0")` are NaN; JsonLogic indexes strings by UTF-16 units.
- An effect without target is keyed `"undefined"`, as in the core.
- `as_spec`, `configs_of` and `JavaScriptMode` are exported, like the Rust crate.
- The parity fixtures moved to `parity/` at the repository root, shared with the Rust port.

## 0.2.0

Follows `@streamline-pulse/formkrafter-core` 0.33.0.

- JsonLogic rules: `formkrafter.jsonlogic` evaluates them as `json-logic-js` does. A field that rules hide is
  not checked, as in the browser. `validate_form_data` takes a `rule_scope` for the variables rules read.
- Identifiers: `national-id`/`tax-id` formats, `iban`, `vehicle-plate`, `company-registry` and `mrz` are
  validated. The checks are public too (`check_identity`, `check_plate`, `parse_mrz`…).
- The server re-reads an MRZ instead of trusting the stored `valid` flag.
- `SpecNotSupported` is now raised only where JavaScript decides the verdict.
- Error details name identifier formats: `{"validator": "identity", "value": "bj-ifu"}`.

## 0.1.0

First release, following core 0.33.0: validation schema, form data validation with error details, lint,
messages, Pydantic models and `formkrafter.testing`.
