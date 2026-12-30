"""Specs: walking the brick tree, localized text and the validation schema — `utils/brick-spec.ts` in the core."""

from __future__ import annotations

import math
from collections.abc import Iterator, Mapping
from datetime import datetime
from typing import Any

from formkrafter._js import to_number
from formkrafter.checks import calculated_check, schema_check
from formkrafter.countries import parse_country_list
from formkrafter.messages import default_validation_message
from formkrafter.moments import Moment, MomentKind, align_limit, format_iso_moment, local_now, resolve_moment
from formkrafter.texts import labelled, resolve_localized_text

BrickSpec = Mapping[str, Any]


def as_spec(spec: Any) -> BrickSpec | None:
    """A spec as a plain mapping: dicts pass through, Pydantic models (`formkrafter.models`) are dumped."""
    if spec is None or isinstance(spec, Mapping):
        return spec
    dump = getattr(spec, "model_dump", None)
    if dump is None:
        raise TypeError(f"expected a brick spec (mapping or Pydantic model), got {type(spec).__name__}")
    dumped: BrickSpec = dump(by_alias=True, exclude_none=True)
    return dumped


def truthy(value: Any) -> bool:
    """JavaScript truthiness: an empty list or object is true, "" and 0 are false."""
    if isinstance(value, list | dict):
        return True
    return bool(value)


def configs_of(brick: BrickSpec) -> Mapping[str, Any]:
    configs = brick.get("configs")
    return configs if isinstance(configs, Mapping) else {}


def iterate_bricks(spec: Any, path: str = "0") -> Iterator[tuple[BrickSpec, str]]:
    """Every brick of the tree with its path ("0.1.2"), collections included (`iterateBricks`)."""
    spec = as_spec(spec)
    if not spec:
        return
    yield spec, path
    for index, child in enumerate(spec.get("children") or []):
        yield from iterate_bricks(child, f"{path}.{index}")


def iterate_schema_bricks(spec: Any) -> Iterator[BrickSpec]:
    """The bricks whose data sits at this level: a collection is yielded, its rows are not (`iterateSchemaBricks`)."""
    spec = as_spec(spec)
    if not spec:
        return
    yield spec
    if spec.get("type") == "collection":
        return
    for child in spec.get("children") or []:
        yield from iterate_schema_bricks(child)


def _starting_moment(value: Any, kind: MomentKind, now: Moment) -> Any:
    if not isinstance(value, Mapping) or "base" not in value:
        return value
    moment = resolve_moment(value, {}, now)
    aligned = moment and align_limit(kind, moment)
    return format_iso_moment(Moment(kind, aligned.at)) if aligned else _MISSING


def _starting_value(brick: BrickSpec, value: Any, now: Moment) -> Any:
    brick_id = brick.get("id")
    if brick_id in _MOMENT_BRICKS:
        return _starting_moment(value, _MOMENT_BRICKS[brick_id], now)
    if brick_id != "date-range" or not isinstance(value, Mapping):
        return value
    ends = {end: _starting_moment(at, "date", now) for end, at in value.items()}
    return {end: at for end, at in ends.items() if at is not _MISSING}


def default_form_data(spec: Any, *, now: datetime | str | None = None, time_zone: str | None = None) -> dict[str, Any]:
    """The `defaultValue` of every keyed brick at this level, first brick wins (`defaultFormData`).

    A date can start at today, at now or some days away (`{"base": "today", "days": 1}`), read in `time_zone`.
    """
    instant = local_now(now, time_zone)
    defaults: dict[str, Any] = {}
    for brick in iterate_schema_bricks(spec):
        configs = configs_of(brick)
        key: Any = configs.get("key")
        value = configs.get("defaultValue", _MISSING)
        if not truthy(key) or value is _MISSING or key in defaults:
            continue
        value = _starting_value(brick, value, instant)
        if value is not _MISSING:
            defaults[key] = value
    return defaults


_MISSING = object()

# The bricks whose value is a date or an hour, with the format it must have
_MOMENT_BRICKS: dict[Any, MomentKind] = {"date": "date", "datetime": "datetime", "time": "time"}


def row_scope(collection: BrickSpec, outer: Mapping[str, Any], row: Mapping[str, Any]) -> dict[str, Any]:
    """What the rules and the checks of a collection's row read: the row, then the answers around it.

    A field of the row hides the outer answer of the same key, even while it is empty (`rowScope`).
    """
    own = {
        configs_of(brick).get("key")
        for child in collection.get("children") or []
        for brick in iterate_schema_bricks(child)
    }
    return {**{key: value for key, value in outer.items() if key not in own}, **row}


# validator -> JSON Schema keyword, for those that take a number
_NUMERIC = {
    "minLength": "minLength",
    "maxLength": "maxLength",
    "min": "minimum",
    "max": "maximum",
    "minItems": "minItems",
    "maxItems": "maxItems",
}


def required_validator(brick: BrickSpec) -> str:
    """The default message of an empty required field: a consent has its own."""
    return "consent" if brick.get("id") == "consent" else "required"


def rating_stars(configs: Mapping[str, Any]) -> int:
    """How many stars a rating shows: `configs.stars`, from 2 to 10; 5 when it is not a number."""
    stars = to_number(configs.get("stars"))
    return min(10, math.floor(min(stars, 10) + 0.5)) if stars >= 1.5 else 5


def build_validation_schema(spec: Any, locale: str | None = None) -> dict[str, Any] | None:
    """The Ajv schema of the spec's top level, exactly as `buildValidationSchema` builds it.

    It holds `nullable` and ajv-errors `errorMessage` keywords; collections are a single `array` property,
    their rows being validated one by one by `validate_form_data`.
    """
    spec = as_spec(spec)
    if not spec:
        return None

    properties: dict[str, Any] = {}
    required: list[str] = []
    required_messages: dict[str, str] = {}

    def message_of(raw: Any) -> str | None:
        resolved = resolve_localized_text(raw, locale)
        return resolved if isinstance(resolved, str) else None

    def message_or_default(raw: Any, validator: str, value: Any = None) -> str:
        message = message_of(raw)
        return default_validation_message(validator, locale, value) if message is None else message

    for brick in iterate_schema_bricks(spec):
        configs = configs_of(brick)
        key: Any = configs.get("key")
        data_type = (
            "array" if configs.get("multiple") is True and brick.get("dataType") == "object" else brick.get("dataType")
        )
        if not truthy(key) or not truthy(data_type) or data_type == "void":
            continue

        validations = [v for v in brick.get("validations") or [] if isinstance(v, Mapping)]
        is_required = next((v for v in validations if v.get("validator") == "required"), None)

        prop: dict[str, Any] = {"type": data_type, "nullable": is_required is None}
        # A table that was never opened has no row.
        if brick.get("type") == "collection" and any(
            v.get("validator") == "minItems" and v.get("value") is not None for v in validations
        ):
            prop["missingIsEmpty"] = True
        messages: dict[str, str] = {"type": default_validation_message("type", locale)}
        checks: list[dict[str, Any]] = []

        for validation in validations:
            validator, value = validation.get("validator"), validation.get("value")
            message = message_or_default(validation.get("message"), str(validator), value)
            if validator in _NUMERIC and value is not None:
                keyword = _NUMERIC[validator]
                prop[keyword] = to_number(value)
                messages[keyword] = message
            elif validator == "pattern" and isinstance(value, str) and value and "pattern" not in prop:
                prop["pattern"] = value
                messages["pattern"] = message
            elif validator == "email":
                prop["format"] = "email"
                messages["format"] = message
            elif validator == "url":
                prop["format"] = "uri"
                messages["format"] = message
            elif validator == "pattern" and not isinstance(value, str):
                continue
            elif check := schema_check(validation, message_of(validation.get("message")), configs, locale):
                checks.append(check)

        # Identity bricks: the rule comes from the brick, not from a validation to tick.
        brick_id = brick.get("id")
        if brick_id == "iban":
            prop["format"] = "identity-iban"
            messages["format"] = default_validation_message("iban", locale)
        id_format = configs.get("idFormat")
        if brick_id in ("national-id", "tax-id") and isinstance(id_format, str) and id_format:
            prop["format"] = f"identity-{id_format}"
            messages["format"] = default_validation_message("identity", locale)
        moment = _MOMENT_BRICKS.get(str(brick_id))
        if moment and data_type == "string":
            prop["format"] = moment
            messages["format"] = default_validation_message(moment, locale)
        if brick_id == "date-range":
            prop["rangeDates"] = True
            messages["rangeDates"] = default_validation_message("date", locale)
            prop["dateRange"] = True
            messages["dateRange"] = default_validation_message("dateRange", locale)
        if brick_id == "vehicle-plate":
            plate = configs.get("plateFormat")
            prop["format"] = f"plate-{plate if isinstance(plate, str) and plate else 'generic'}"
            messages["format"] = default_validation_message("plate", locale)
        if brick_id == "company-registry":
            registry = configs.get("registryFormat")
            prop["format"] = f"registry-{registry if isinstance(registry, str) and registry else 'generic'}"
            messages["format"] = default_validation_message("registry", locale)
        if brick_id == "country":
            prop["format"] = "country"
            messages["format"] = default_validation_message("country", locale)
        if brick_id == "phone" and configs.get("countryPicker") is True:
            prop["format"] = "phone-e164"
            messages["format"] = default_validation_message("phone", locale)
        if prop.get("format") in ("country", "phone-e164") and (
            countries := parse_country_list(configs.get("countries"))
        ):
            prop["countries"] = countries
            messages["countries"] = default_validation_message("country", locale)
        # Without `stars`, it may be a brick the app registered under this id, with its own scale.
        if brick_id == "rating" and configs.get("stars") is not None:
            prop["stars"] = rating_stars(configs)
            messages["stars"] = default_validation_message("rating", locale, prop["stars"])
        if brick_id == "consent":
            prop["missingUnlessTrue"] = True
        if brick_id == "mrz":
            prop["mrzValid"] = True
            messages["mrzValid"] = default_validation_message("mrz", locale)

        calculated = calculated_check(configs, data_type, locale)
        if calculated:
            checks.append(calculated)
        if checks:
            prop["checks"] = checks

        prop["errorMessage"] = {keyword: labelled(text, configs, locale) for keyword, text in messages.items()}
        properties[key] = prop

        if is_required is not None:
            required.append(key)
            required_messages[key] = labelled(
                message_or_default(is_required.get("message"), required_validator(brick)), configs, locale
            )

    schema: dict[str, Any] = {"type": "object", "properties": properties, "required": required}
    if required_messages:
        schema["errorMessage"] = {"required": required_messages}
    schema["additionalProperties"] = False
    return schema
