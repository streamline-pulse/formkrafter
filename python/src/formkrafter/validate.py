"""Form data validation — `validators/validator.ts` in the core, with Ajv replaced by the handful of keywords
`build_validation_schema` emits, evaluated the way Ajv and ajv-errors report them.

Same spec, same data: same error keys (`items[0].hs_code`), same messages, same warnings as the browser.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from functools import lru_cache, partial
from typing import Any

from formkrafter._js import FORMATS, UNDEFINED, compile_pattern, js_compare, js_truthy
from formkrafter._linear import LinearPattern
from formkrafter.checks import CheckContext, check_failure, check_problem
from formkrafter.countries import DIAL_CODES, is_country, is_e164
from formkrafter.identity import (
    PLATE_FORMATS,
    REGISTRY_FORMATS,
    check_company_registry,
    check_identity,
    check_plate,
    parse_mrz,
)
from formkrafter.lint import validation_warnings
from formkrafter.messages import default_validation_message
from formkrafter.moments import Moment, local_now, parse_moment
from formkrafter.rules import javascript_deciding, rule_effects
from formkrafter.spec import (
    BrickSpec,
    as_spec,
    build_validation_schema,
    configs_of,
    iterate_bricks,
    iterate_schema_bricks,
    required_validator,
    row_scope,
)
from formkrafter.texts import labelled
from formkrafter.unique import collect_unique_checks, repeated_answers

COMPILE_FAILURE_PREFIX = "the validation schema failed to compile, so the data was refused: "


class SpecNotSupported(ValueError):
    """The spec relies on something the Python port does not check: refused rather than half validated."""


class SchemaInvalid(ValueError):
    """The validation schema does not compile, in the spec or in a collection's row template: the data is refused."""


@dataclass(frozen=True)
class ErrorDetail:
    """One error with its validator, so an API can return a stable code and let the client word it."""

    validator: str
    message: str
    value: Any = None

    def to_dict(self) -> dict[str, Any]:
        return {"validator": self.validator, "value": self.value, "message": self.message}


@dataclass(frozen=True)
class ValidationResult:
    valid: bool
    errors: dict[str, str]
    details: dict[str, ErrorDetail] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """The result as the core's `validateFormData` returns it."""
        out: dict[str, Any] = {"valid": self.valid, "errors": dict(self.errors)}
        if self.warnings:
            out["warnings"] = list(self.warnings)
        return out


# JSON Schema keyword -> FormKrafter validator, for `ErrorDetail.validator`
_VALIDATOR_OF = {
    "type": "type",
    "minLength": "minLength",
    "maxLength": "maxLength",
    "minimum": "min",
    "maximum": "max",
    "pattern": "pattern",
    "minItems": "minItems",
    "maxItems": "maxItems",
    "dateRange": "dateRange",
    "mrzValid": "mrz",
    "rangeDates": "date",
    "countries": "country",
    "stars": "rating",
}
_FORMAT_VALIDATOR = {
    "email": "email",
    "uri": "url",
    "identity-iban": "iban",
    "date": "date",
    "datetime": "datetime",
    "time": "time",
    "country": "country",
    "phone-e164": "phone",
}
_COUNTS = ("minLength", "maxLength", "minItems", "maxItems")

# The formats the core registers on Ajv (validators/validator.ts); any other one fails the compilation.
_IDENTITY_FORMATS = ["fr-nir", "bj-npi", "fr-siren", "fr-siret", "bj-ifu", "iban"] + [
    f"digits-{n}" for n in range(1, 21)
]


def _is_moment(kind: str, value: Any) -> bool:
    moment = parse_moment(value)
    return moment is not None and moment.kind == kind


_FORMAT_CHECKS: dict[str, Callable[[str], bool]] = {
    **FORMATS,
    "country": is_country,
    "phone-e164": is_e164,
    **{kind: partial(_is_moment, kind) for kind in ("date", "datetime", "time")},
    **{f"identity-{name}": partial(check_identity, name) for name in _IDENTITY_FORMATS},
    **{f"plate-{rule.id}": partial(check_plate, rule.id) for rule in PLATE_FORMATS},
    **{f"registry-{rule.id}": partial(check_company_registry, rule.id) for rule in REGISTRY_FORMATS},
}


def _is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


_TYPE_CHECKS: dict[str, Callable[[Any], bool]] = {
    "string": lambda v: isinstance(v, str),
    "number": _is_number,
    "integer": lambda v: _is_number(v) and math.isfinite(v) and float(v).is_integer(),
    "boolean": lambda v: isinstance(v, bool),
    "object": lambda v: isinstance(v, Mapping),
    "array": lambda v: isinstance(v, list),
    "null": lambda v: v is None,
}


def _failing_keywords(prop: Mapping[str, Any], value: Any, patterns: Mapping[str, Any]) -> Iterator[str]:
    """The keywords of a property schema that the value fails, each applied to the types Ajv applies it to."""
    types = prop.get("type")
    allowed = types if isinstance(types, list) else [types]
    if not (prop.get("nullable") and value is None) and not any(
        _TYPE_CHECKS.get(str(t), lambda _: False)(value) for t in allowed
    ):
        yield "type"
    if isinstance(value, str):
        if "minLength" in prop and len(value) < prop["minLength"]:
            yield "minLength"
        if "maxLength" in prop and len(value) > prop["maxLength"]:
            yield "maxLength"
        if "pattern" in prop and not patterns[prop["pattern"]].search(value):
            yield "pattern"
        if "format" in prop and not _FORMAT_CHECKS[prop["format"]](value):
            yield "format"
        if "countries" in prop and not _among_countries(prop, value):
            yield "countries"
    if _is_number(value):
        if "stars" in prop and not (math.isfinite(value) and float(value).is_integer() and 1 <= value <= prop["stars"]):
            yield "stars"
        if "minimum" in prop and value < prop["minimum"]:
            yield "minimum"
        if "maximum" in prop and value > prop["maximum"]:
            yield "maximum"
    if isinstance(value, list):
        if "minItems" in prop and len(value) < prop["minItems"]:
            yield "minItems"
        if "maxItems" in prop and len(value) > prop["maxItems"]:
            yield "maxItems"
    if prop.get("rangeDates") and isinstance(value, Mapping):
        ends = (value.get("from", UNDEFINED), value.get("to", UNDEFINED))
        if any(js_truthy(end) and not _is_moment("date", end) for end in ends):
            yield "rangeDates"
    if prop.get("dateRange") and isinstance(value, Mapping):
        start, end = value.get("from", UNDEFINED), value.get("to", UNDEFINED)
        if js_truthy(start) and js_truthy(end) and js_compare(start, end) not in (-1, 0):
            yield "dateRange"
    if prop.get("mrzValid") and isinstance(value, Mapping) and not _mrz_valid(value):
        yield "mrzValid"


def _among_countries(prop: Mapping[str, Any], value: str) -> bool:
    if prop["format"] == "country":
        return value in prop["countries"]
    return value.startswith(tuple(f"+{DIAL_CODES[code]}" for code in prop["countries"]))


def _mrz_valid(value: Mapping[str, Any]) -> bool:
    """The stored flag is client data: the zone it came from must be readable and consistent."""
    if value.get("valid") is not True:
        return False
    raw = value.get("raw")
    if not isinstance(raw, str):
        return False
    parsed = parse_mrz(raw)
    return parsed is not None and parsed.valid


@lru_cache(maxsize=256)
def _linear_pattern(pattern: str) -> LinearPattern:
    compile_pattern(pattern)  # the syntax check; matching never runs on the backtracking engine
    return LinearPattern(pattern, compile_pattern)


def _compile(schema: Mapping[str, Any]) -> dict[str, Any]:
    """The checks Ajv runs when it compiles the schema (meta-schema, regular expressions); raises on failure."""
    patterns: dict[str, Any] = {}
    for key, prop in schema["properties"].items():
        if "format" in prop and prop["format"] not in _FORMAT_CHECKS:
            raise ValueError(f'unknown format "{prop["format"]}" ignored in schema at path "#/properties/{key}"')
        for keyword in _COUNTS:
            if keyword in prop:
                n = prop[keyword]
                if not _is_number(n) or not math.isfinite(n) or n < 0 or not float(n).is_integer():
                    raise ValueError(f"schema is invalid: data/properties/{key}/{keyword} must be integer >= 0")
        for keyword in ("minimum", "maximum"):
            if keyword in prop and (not _is_number(prop[keyword]) or not math.isfinite(prop[keyword])):
                raise ValueError(f"schema is invalid: data/properties/{key}/{keyword} must be number")
        for index, check in enumerate(prop.get("checks", [])):
            problem = check_problem(check)
            if problem:
                raise ValueError(
                    f"schema is invalid: data/properties/{key}/checks/{index} ({check['validator']}) {problem}"
                )
        more = [check["value"] for check in prop.get("checks", []) if check["validator"] == "pattern"]
        for pattern in [prop["pattern"], *more] if "pattern" in prop else []:
            try:
                patterns[pattern] = _linear_pattern(pattern)
            except Exception as error:  # re.error, or regex.error with the optional module
                raise ValueError(f"Invalid regular expression: /{pattern}/: {error}") from error
    return patterns


def _detail(keyword: str, prop: Mapping[str, Any], message: str) -> ErrorDetail:
    if keyword == "format":
        name = prop["format"]
        if name in _FORMAT_VALIDATOR:
            return ErrorDetail(_FORMAT_VALIDATOR[name], message)
        family, _, variant = name.partition("-")
        return ErrorDetail(family, message, variant)
    if keyword == "type":
        return ErrorDetail("type", message, prop.get("type"))
    if keyword in ("dateRange", "rangeDates", "mrzValid"):
        return ErrorDetail(_VALIDATOR_OF[keyword], message)
    return ErrorDetail(_VALIDATOR_OF[keyword], message, prop.get(keyword))


def _strip_empty(data: Any) -> dict[str, Any]:
    if not isinstance(data, Mapping):
        return {}
    return {k: v for k, v in data.items() if v != "" and v is not None}


def _row_spec(collection: BrickSpec) -> BrickSpec:
    return {
        "type": "panel",
        "id": "collection-row",
        "name": "Row",
        "configs": {"key": f"{configs_of(collection).get('key') or 'collection'}_row"},
        "children": collection.get("children") or [],
    }


def _levels(spec: BrickSpec) -> Iterator[BrickSpec]:
    """The spec and the row template of every collection under it, at any depth."""
    yield spec
    for brick in iterate_schema_bricks(spec):
        if brick.get("type") == "collection":
            yield from _levels(_row_spec(brick))


def _has_key(brick: BrickSpec) -> bool:
    return any(configs_of(b).get("key") for b, _ in iterate_bricks(brick))


def assert_supported(spec: Any) -> None:
    """Raise `SpecNotSupported` when validating the spec needs JavaScript, which the server does not run.

    Refused: custom validators (`validator: "custom"`) and rules that hide or require a data-carrying brick
    through JavaScript. JsonLogic rules are evaluated; the other JavaScript rules cannot change the verdict and
    are accepted.
    """
    spec = as_spec(spec)
    if not spec:
        return
    for brick, path in iterate_bricks(spec):
        for validation in brick.get("validations") or []:
            if (
                isinstance(validation, Mapping)
                and validation.get("validator") == "custom"
                and validation.get("customValidator")
            ):
                raise SpecNotSupported(
                    f"{path} ({brick.get('name')}): JavaScript custom validators do not run server-side"
                )
        for target, does in (("hidden", "hides"), ("required", "requires")):
            rules = list(javascript_deciding(brick, target))
            if rules and _has_key(brick):
                raise SpecNotSupported(
                    f"{path} ({brick.get('name')}): rule {rules[0]!r} {does} fields with JavaScript, "
                    "which does not run server-side"
                )


def _compiled(spec: BrickSpec, locale: str | None) -> tuple[Mapping[str, Any] | None, dict[str, Any]]:
    schema = build_validation_schema(spec, locale)
    if not schema:
        return None, {}
    try:
        return schema, _compile(schema)
    except ValueError as error:
        raise SchemaInvalid(f"{COMPILE_FAILURE_PREFIX}{error}") from error


def assert_schema_compiles(spec: Any, locale: str | None = None) -> None:
    """Raise `SchemaInvalid` when the schema of the spec, or of a collection's row template, does not compile.

    `validate_form_data` checks it first; call it alone to refuse such a spec when it is saved.
    """
    spec = as_spec(spec)
    if spec:
        for level in _levels(spec):
            _compiled(level, locale)


def _is_missing(prop: Mapping[str, Any], data: Mapping[str, Any], key: str) -> bool:
    if key not in data:
        return True
    value = data[key]
    # A consent that is not given is an answer that is missing.
    if prop.get("missingUnlessTrue"):
        return value is not True
    # A period with one end is a period not given yet.
    return bool(prop.get("dateRange")) and isinstance(value, Mapping) and not (value.get("from") and value.get("to"))


def _validate_level(
    spec: BrickSpec, data: dict[str, Any], locale: str | None, context: CheckContext
) -> dict[str, ErrorDetail]:
    schema, patterns = _compiled(spec, locale)
    if not schema:
        return {}

    details: dict[str, ErrorDetail] = {}
    effects = rule_effects(spec, context.scope, javascript="skip")
    for key, prop in schema["properties"].items():
        value = data.get(key, UNDEFINED)
        if (
            value is UNDEFINED
            and prop.get("missingIsEmpty")
            and not effects.required.get(key, key in schema["required"])
        ):
            value = []
        if value is UNDEFINED:
            continue
        failing = set(_failing_keywords(prop, value, patterns))
        # ajv-errors reports in the order of `errorMessage`; an empty message is dropped like the core does
        for keyword, message in prop["errorMessage"].items():
            if keyword in failing and message:
                details[key] = _detail(keyword, prop, message)
                break
        for check in [] if failing else prop.get("checks", []):
            if check["validator"] == "pattern":
                failed = isinstance(value, str) and not patterns[check["value"]].search(value)
                message = check["message"] if failed else None
            else:
                message = check_failure(check, value, context)
            if message:
                rule = None if check["validator"] == "calculated" else check["value"]
                details[key] = ErrorDetail(check["validator"], message, rule)
                break
    required_messages = schema.get("errorMessage", {}).get("required", {})
    always = [key for key in schema["required"] if effects.required.get(key) is not False]
    by_rule = [
        key
        for key, required in effects.required.items()
        if required and key not in schema["required"] and key in schema["properties"]
    ]
    bricks = {configs_of(brick).get("key"): brick for brick in iterate_schema_bricks(spec)} if by_rule else {}
    for key in [*always, *by_rule]:
        if key in always:
            message = required_messages.get(key)
        else:
            brick = bricks[key]
            message = labelled(default_validation_message(required_validator(brick), locale), configs_of(brick), locale)
        if key not in details and message and _is_missing(schema["properties"][key], data, key):
            details[key] = ErrorDetail("required", message)
    # a field the rules hide is not checked (its rows still are, as in the core)
    for key in effects.hidden:
        details.pop(key, None)
    return details


def validate_form_data(
    spec: Any,
    data: Any,
    locale: str | None = None,
    rule_scope: Mapping[str, Any] | None = None,
    *,
    now: datetime | str | None = None,
    time_zone: str | None = None,
) -> ValidationResult:
    """Validate submitted data against a spec, as `validateFormData` does in the browser.

    Empty strings and nulls count as missing; collections are validated row by row, their errors keyed
    `items[0].field`; fields hidden by rules are not checked. `rule_scope` adds variables the rules read
    (merged over the data, as the core does).

    `time_zone` (`Africa/Lome`) is where "today" is read, by the limits that follow it: give the one the browser
    has (`setFkTimeZone`); `now` replaces the system's clock.

    Raises `SpecNotSupported` when the spec needs JavaScript, and `SchemaInvalid` when the schema of the spec or of
    a collection's row template does not compile.
    """
    spec = as_spec(spec)
    assert_supported(spec)
    assert_schema_compiles(spec, locale)
    present = _strip_empty(data)
    result = _validate(spec, present, locale, {**present, **(rule_scope or {})}, local_now(now, time_zone))
    repeated = repeated_answers(collect_unique_checks(spec, present, locale, rule_scope))
    missing = {key: message for key, message in repeated.items() if message and key not in result.errors}
    if not missing:
        return result
    details = {**result.details, **{key: ErrorDetail("unique", message) for key, message in missing.items()}}
    return ValidationResult(False, {**result.errors, **missing}, details, result.warnings)


def _validate(
    spec: BrickSpec | None, present: dict[str, Any], locale: str | None, scope: Mapping[str, Any], now: Moment
) -> ValidationResult:
    if not spec:
        return ValidationResult(True, {})
    details = _validate_level(spec, present, locale, CheckContext(scope, now))

    for brick in iterate_schema_bricks(spec):
        key: Any = configs_of(brick).get("key")
        if brick.get("type") != "collection" or not key or not isinstance(present.get(key), list):
            continue
        row_spec = _row_spec(brick)
        for index, row in enumerate(present[key]):
            cells = _strip_empty(row)
            row_details = _validate(row_spec, cells, locale, row_scope(brick, scope, cells), now).details
            for field_key, detail in row_details.items():
                details.setdefault(f"{key}[{index}].{field_key}", detail)

    warnings = validation_warnings(spec)
    errors = {key: detail.message for key, detail in details.items()}
    return ValidationResult(not errors, errors, details, warnings)
