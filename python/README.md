# formkrafter

FormKrafter for Python backends. The server validates a submission with the same spec the browser renders, and
reaches the same verdict: same error keys (`items[0].hs_code`), same messages, same warnings as
[`@streamline-pulse/formkrafter-core`](../packages/core).

```bash
pip install formkrafter            # no dependency
pip install "formkrafter[pydantic]"  # Pydantic models for specs built in code
```

```python
from formkrafter import validate_form_data

result = validate_form_data(spec, payload, locale="fr")
if not result.valid:
    # {"items[0].declared_value": "Minimum 0", "origin": "Ce champ est obligatoire"}
    return 422, result.errors
```

## What it does

| Function | Core equivalent |
|---|---|
| `build_validation_schema(spec, locale)` | `buildValidationSchema`: the same Ajv schema, key for key |
| `validate_form_data(spec, data, locale, rule_scope)` | `validateFormData`: empty strings and nulls count as missing, collections are validated row by row, fields hidden by rules are not checked. `time_zone` says where "today" is read (the `setFkTimeZone` of the browser), `now` replaces the clock |
| `prepare_form_data(spec, data, rule_scope)` | `prepareFormData`: empties the hidden fields that ask for it, tidies the texts and computes the calculated ones. Run it before `validate_form_data`, with the same `time_zone` or `now` |
| `collect_unique_checks(spec, data, locale, rule_scope)` | `collectUniqueChecks`: the answers to look up among the submissions you hold, for the fields that carry `unique`; `validate_form_data` only refuses the ones given twice in the same table |
| `lint_spec(spec)` | `lintSpec`: keyless inputs, validations without a dataType, duplicate keys, empty collections |
| `register_validation_messages(locale, messages)` | `registerValidationMessages` |
| `jsonlogic.apply(logic, data)` | `jsonLogic.apply` from `json-logic-js` 2.0.5, JavaScript coercions included |
| `get_affected_properties(rules, data)`, `is_rule_active`, `hidden_keys(spec, data)`, `rule_effects(spec, data)` | `getAffectedProperties`, and what the rules hide and require |
| `check_identity(format, value)`, `check_iban`, `format_iban` | `checkIdentity`, `checkIban`, `formatIban` (NIR, NPI, SIREN, SIRET, IFU, IBAN, `digits-<n>`) |
| `check_plate`, `format_plate`, `check_company_registry`, `format_company_registry` | same names (plates FR/BJ/CI/SN, RCCM OHADA, RCS) |
| `parse_mrz(text)` | `parseMrz`: TD3 passports and TD1 identity cards, every check digit |
| `default_form_data`, `iterate_bricks`, `iterate_schema_bricks`, `resolve_localized_text` | same names in camelCase |

`validate_form_data` returns a `ValidationResult`:

- `valid`, `errors` (key → message) and `warnings`, as in the browser; `to_dict()` gives the core's shape;
- `details` (key → `ErrorDetail(validator, message, value)`), so an API can return a stable code and let the
  client word it: `{"items[0].declared_value": {"validator": "min", "value": 0, "message": "Minimum 0"}}`.

Every function takes a plain dict or a `formkrafter.models.BrickSpec`.

### Supported

- **Validations:** `required`, `min`/`max`, `minLength`/`maxLength`, `pattern`, `minItems`/`maxItems`, `email`, `url`,
  and for dates `earliest`/`latest` (fixed, or counted from today or another answer), `closedWeekdays`, `closedDates`.
- **Bricks:** panels, inputs, selects (multiple included), collections (data grids, nested at any depth), outputs.
  On top of those:
  - `national-id` and `tax-id` check their `idFormat`, `iban` its key;
  - `vehicle-plate` and `company-registry` check their format;
  - `country` checks its code, and a `phone` with `countryPicker` its international number, both against `countries`;
  - `rating` stays between 1 and its `stars`, and a required `consent` must be `true`;
  - `date`, `datetime`, `time` and both ends of a `date-range` must exist (no 31 February);
  - `date-range` must not end before it starts;
  - `mrz` must hold a readable zone whose check digits match.
- **Rules:** JsonLogic rules are evaluated on the submitted data (plus `rule_scope`): a field they hide is not
  checked, as in the browser. Rules that only disable, prefill or require never change the verdict, whatever
  their language.

An `mrz` value must carry its zone (`raw`), and the zone must read with matching check digits: a bare
`valid` flag does not pass, in the browser or on the server.

A schema that does not compile, in the spec or in a collection's row template, refuses the data: the browser
returns `valid: false`, the server raises `SchemaInvalid`. An invalid `pattern`, a `minLength` that is not a
number, or an `idFormat`, `plateFormat` or `registryFormat` the core does not know is one such case.
`assert_schema_compiles(spec)` checks it without data, to refuse such a spec when it is saved.

`pattern` validations run in linear time, as in the core: a crafted value cannot hang the server on a
pattern like `^([a-z]+\s?)*$`. Backreferences and lookbehind have no linear-time form and are refused.

The details that usually make a Python port drift are reproduced:

- Ajv's `email` and `uri` formats, copied verbatim;
- the browser's `RegExp`: `$` never matches before a trailing newline, `.` stops at every line terminator,
  `\d`, `\w` and `\b` are ASCII, `\s` is JavaScript's whitespace, and `[`, `&`, `~` are literal in a class;
- `String(1e-7)` is `1e-7`;
- the core compares lengths in code points;
- JsonLogic's `==`, `<` and `+` coerce like JavaScript (`"1" == 1`, `[2] < 10`), `[]` is falsy, and strings
  are indexed by UTF-16 units.

### Refused

JavaScript never runs server-side. `validate_form_data` raises `SpecNotSupported` rather than half-validating a
spec where JavaScript decides the verdict:

- **custom validators** (`validator: "custom"`): move the check to the server, or to a declarative validation;
- **JavaScript rules, or `code` effects, that hide or require data-carrying fields**: write the condition in JsonLogic.

The other JavaScript rules (a `disabled` effect, a note) are accepted.

`build_validation_schema` and `lint_spec` work on every spec. `assert_supported(spec)` checks up front, for
instance in the tests that cover the specs a backend serves.

## Parity with the core

`parity/cases.json`, at the repository root, holds specs and data samples. The core compiles and validates them:

```bash
bun scripts/parity.ts             # from the repository root: rewrites parity/expected.json
uv run pytest                     # the port must reach the same schemas, lint issues and verdicts
```

CI regenerates the fixtures and fails when they are stale, so a change in the core shows up in the Python tests.
`formkrafter.CORE_VERSION` names the core release a version follows.

### In your own project

`formkrafter.testing` checks your specs against the real core, through Node and your web app's installed
`@streamline-pulse/formkrafter-core`:

```python
from formkrafter.testing import assert_matches_core


def test_served_forms_match_the_browser():
    assert_matches_core(SPEC, samples=[VALID, {}, {"items": []}], locales=["fr", "en"], node_project="../web")
```

`export_contract(spec, locales)` returns the spec with its schema per locale. Write it where your web tests read
it to assert that `buildValidationSchema(spec, locale)` gives the same.
