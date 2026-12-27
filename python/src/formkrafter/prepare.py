"""The answers as the form's settings leave them — `utils/prepare.ts` in the core."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from formkrafter._js import UNDEFINED, js_trim
from formkrafter.calculate import calculate, calculation_of, same_value, without_empty
from formkrafter.moments import Moment, local_now
from formkrafter.rules import get_affected_properties
from formkrafter.spec import BrickSpec, as_spec, configs_of, row_scope
from formkrafter.validate import assert_supported

_MAX_PASSES = 50


@dataclass(frozen=True)
class _Level:
    now: Moment
    host: Mapping[str, Any]
    # The answers around a row, with the collection it belongs to
    outer: tuple[BrickSpec, Mapping[str, Any]] | None = None
    clears: bool = False


def _settle(root: BrickSpec, start: Mapping[str, Any], level: _Level) -> Mapping[str, Any]:
    data = start

    def answers() -> dict[str, Any]:
        present = without_empty(data)
        return row_scope(*level.outer, present) if level.outer else {**present, **level.host}

    def write(key: str, value: Any) -> None:
        nonlocal data
        if value is not UNDEFINED:
            data = {**data, key: value}
        elif key in data:
            data = {name: held for name, held in data.items() if name != key}

    def rows(brick: BrickSpec, key: str, clears: bool) -> None:
        held = data.get(key)
        if not isinstance(held, list):
            return
        template: BrickSpec = {"type": "panel", "children": brick.get("children") or []}
        inside = _Level(level.now, {}, (brick, answers()), clears)
        settled = [_settle(template, row, inside) if isinstance(row, Mapping) else row for row in held]
        if any(after is not before for after, before in zip(settled, held, strict=True)):
            write(key, settled)

    def walk(brick: BrickSpec, parent_hidden: bool, parent_clears: bool) -> None:
        rules = brick.get("rules")
        hidden = parent_hidden or (
            bool(rules) and get_affected_properties(rules, answers(), "skip").get("hidden") is True
        )
        configs = configs_of(brick)
        own = configs.get("clearWhenHidden")
        clears = own if isinstance(own, bool) else parent_clears
        key: Any = configs.get("key")
        kind = brick.get("type")
        if key and kind != "panel":
            if hidden and clears:
                write(key, UNDEFINED)
                return
            if kind == "input" and isinstance(data.get(key), str):
                text = tidy_text(configs, data[key])
                if text != data[key]:
                    write(key, text or UNDEFINED)
            calculation = calculation_of(configs)
            if calculation is not None and kind == "input" and calculation.get("manual") is not True:
                value = calculate(calculation, brick.get("dataType"), answers(), level.now)
                if not same_value(data.get(key, UNDEFINED), value):
                    write(key, value)
            if kind == "collection":
                rows(brick, key, clears)
        if kind == "collection":
            return
        for child in brick.get("children") or []:
            walk(child, hidden, clears)

    walk(root, False, level.clears)
    return data


def tidy_text(configs: Mapping[str, Any], text: str) -> str:
    """The text as `configs.trim` and `configs.textCase` (`upper`, `lower`) want it."""
    if configs.get("trim") is True:
        text = js_trim(text)
    case = configs.get("textCase")
    return text.upper() if case == "upper" else text.lower() if case == "lower" else text


def _is_tidied(configs: Mapping[str, Any]) -> bool:
    return configs.get("trim") is True or configs.get("textCase") in ("upper", "lower")


def _moving_parts(brick: BrickSpec) -> int:
    configs = configs_of(brick)
    own = (configs.get("clearWhenHidden") is True) + (calculation_of(configs) is not None) + _is_tidied(configs)
    sets_value = sum(
        any((effect.get("property") or {}).get("target") == "value" for effect in rule.get("effects") or [])
        for rule in brick.get("rules") or []
    )
    return own + sets_value + sum(_moving_parts(child) for child in brick.get("children") or [])


def prepare_form_data(
    spec: Any,
    data: Any,
    rule_scope: Mapping[str, Any] | None = None,
    *,
    now: datetime | str | None = None,
    time_zone: str | None = None,
) -> dict[str, Any]:
    """The answers with the hidden fields emptied (`configs.clearWhenHidden`), the texts tidied (`configs.trim`,
    `configs.textCase`) and the calculated fields computed (`configs.calculate`), rows of collections included.
    Run it on what a form sends, before `validate_form_data`: a calculated value that was tampered with is replaced
    instead of refused.

    A field whose calculation the person can overwrite (`manual`) keeps what was sent. Raises `SpecNotSupported`
    when the spec needs JavaScript.
    """
    plain = as_spec(spec)
    held: Mapping[str, Any] = data if isinstance(data, Mapping) else {}
    assert_supported(plain)
    parts = _moving_parts(plain) if plain else 0
    if not plain or not parts:
        return dict(held)
    level = _Level(local_now(now, time_zone), rule_scope or {})
    for _ in range(min(parts, _MAX_PASSES) + 1):
        settled = _settle(plain, held, level)
        if settled is held:
            break
        held = settled
    return dict(held)
