"""The answers no other submission may hold — `utils/unique.ts` in the core."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any, Literal

from formkrafter._js import js_string
from formkrafter.calculate import without_empty
from formkrafter.messages import default_validation_message
from formkrafter.rules import get_affected_properties
from formkrafter.spec import BrickSpec, as_spec, configs_of, row_scope
from formkrafter.texts import labelled, resolve_localized_text


@dataclass(frozen=True)
class UniqueCheck:
    """An answer to look up. `key` is where it is, as errors are keyed (`items[0].code`), and `field` the field it
    answers (`items.code`). `reuse` says who may give it again: `own`, whoever gave it, once what they gave it for is
    over, or `never`, nobody. The host applies it: it alone knows who answers, and what is over."""

    key: str
    field: str
    value: Any
    message: str
    reuse: Literal["own", "never"] = "own"


def _unique_of(brick: BrickSpec) -> Mapping[str, Any] | None:
    validations = brick.get("validations") or []
    return next((v for v in validations if isinstance(v, Mapping) and v.get("validator") == "unique"), None)


def _has_unique(brick: BrickSpec) -> bool:
    return _unique_of(brick) is not None or any(map(_has_unique, brick.get("children") or []))


def collect_unique_checks(
    spec: Any, data: Any, locale: str | None = None, rule_scope: Mapping[str, Any] | None = None
) -> list[UniqueCheck]:
    """The answers to look up before a submission is accepted: the fields that carry `unique`, neither empty nor
    hidden, rows of collections included. The host compares each value with the submissions it holds."""
    plain = as_spec(spec)
    if not plain or not _has_unique(plain):
        return []
    checks: list[UniqueCheck] = []

    def walk(brick: BrickSpec, present: Mapping[str, Any], scope: Mapping[str, Any], at: str, field: str) -> None:
        rules = brick.get("rules")
        if rules and get_affected_properties(rules, scope, "skip").get("hidden") is True:
            return
        configs, kind = configs_of(brick), brick.get("type")
        key = None if kind == "panel" else configs.get("key")
        validation = _unique_of(brick)
        if key and kind == "input" and validation and key in present:
            message = resolve_localized_text(validation.get("message"), locale)
            if not isinstance(message, str):
                message = default_validation_message("unique", locale)
            named = labelled(message, configs, locale)
            reuse: Literal["own", "never"] = "never" if validation.get("value") == "never" else "own"
            checks.append(UniqueCheck(f"{at}{key}", f"{field}{key}", present[key], named, reuse))
        children = brick.get("children") or []
        if kind != "collection":
            for child in children:
                walk(child, present, scope, at, field)
            return
        rows = present.get(key) if key else None
        for index, row in enumerate(rows if isinstance(rows, list) else []):
            cells = without_empty(row if isinstance(row, Mapping) else {})
            inside = row_scope(brick, scope, cells)
            for child in children:
                walk(child, cells, inside, f"{at}{key}[{index}].", f"{field}{key}.")

    present = without_empty(data if isinstance(data, Mapping) else {})
    walk(plain, present, {**present, **(rule_scope or {})}, "", "")
    return checks


def repeated_answers(checks: Iterable[UniqueCheck]) -> dict[str, str]:
    """The answers given twice in the same submission, on two rows of a table: the later ones, with their message."""
    seen: set[tuple[str, str, str]] = set()
    errors: dict[str, str] = {}
    for check in checks:
        value = check.value
        if value is None or isinstance(value, Mapping | list):
            continue
        kind = "boolean" if isinstance(value, bool) else "text" if isinstance(value, str) else "number"
        answer = (check.field, kind, js_string(value))
        if answer in seen:
            errors[check.key] = check.message
        seen.add(answer)
    return errors
