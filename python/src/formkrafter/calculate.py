"""Formulas: what a calculated field holds and what a check between fields reads — `utils/logic.ts` and
`utils/calculate.ts` in the core."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from formkrafter import jsonlogic
from formkrafter._js import UNDEFINED, js_string, strict_equals, to_number
from formkrafter.moments import Moment, format_iso_moment

_KNOWN = frozenset(
    [
        *"round daysBetween monthsBetween yearsBetween".split(),
        *"== === != !== > >= < <= !! ! % in cat substr + * - / min max merge".split(),
        *"if ?: and or var missing missing_some filter map reduce all none some".split(),
    ]
)
_ARITHMETIC = frozenset(["+", "-", "*", "/", "%", "min", "max", "round"])


def _unknown_operation(logic: Any) -> str | None:
    if isinstance(logic, list):
        return next((name for name in map(_unknown_operation, logic) if name is not None), None)
    if not jsonlogic.is_logic(logic):
        return None
    name, args = next(iter(logic.items()))
    if name not in _KNOWN:
        return str(name)
    return _unknown_operation(args if isinstance(args, list) else [args])


def logic_problem(logic: Any) -> str | None:
    """What is wrong with a formula, whatever the answers; None when it can be evaluated."""
    if not jsonlogic.is_logic(logic):
        return "must be a JsonLogic expression"
    name = _unknown_operation(logic)
    return None if name is None else f'unknown operation "{name}"'


def logic_scope(scope: Mapping[str, Any], now: Moment) -> dict[str, Any]:
    """The answers, with what a formula reads beside them."""
    text = format_iso_moment(now)
    return {**scope, "_today": text[:10], "_now": text}


def apply_logic(logic: Any, scope: Mapping[str, Any]) -> Any:
    """The result, or UNDEFINED when the expression cannot be evaluated on these answers."""
    try:
        return jsonlogic.apply(logic, scope)
    except jsonlogic.JsonLogicError:
        return UNDEFINED


def is_empty(value: Any) -> bool:
    return value is UNDEFINED or value is None or (isinstance(value, str) and value == "")


def without_empty(data: Mapping[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in data.items() if not is_empty(value)}


def _without_empty_cells(value: Any) -> Any:
    if not isinstance(value, list):
        return value
    return [
        {key: _without_empty_cells(cell) for key, cell in without_empty(row).items()}
        if isinstance(row, Mapping)
        else row
        for row in value
    ]


def _plain_variable(logic: Any) -> Any:
    if not isinstance(logic, Mapping) or list(logic) != ["var"]:
        return UNDEFINED
    args = logic["var"] if isinstance(logic["var"], list) else [logic["var"]]
    return args[0] if len(args) == 1 else UNDEFINED


def _needing_answers(logic: Any, numeric: bool = False) -> Any:
    """Null counts as 0 in a subtraction: where a number is expected, an unanswered question becomes "NaN",
    which spreads, so that the result stays empty until it can be known."""
    if isinstance(logic, list):
        return [_needing_answers(item, numeric) for item in logic]
    if not jsonlogic.is_logic(logic):
        return logic
    operation, raw = next(iter(logic.items()))
    args = raw if isinstance(raw, list) else [raw]
    if operation == "var":
        return {"var": [args[0], "NaN"]} if numeric and len(args) == 1 else logic
    if operation in ("if", "?:"):
        last = len(args) - 1
        return {operation: [_needing_answers(a, numeric and (i % 2 == 1 or i == last)) for i, a in enumerate(args)]}
    needed = {operation: [_needing_answers(arg, operation in _ARITHMETIC) for arg in args]}
    if operation != "cat":
        return needed
    # A text made of answers waits for them all.
    names = [name for name in map(_plain_variable, args) if name is not UNDEFINED]
    return {"if": [{"missing": names}, None, needed]} if names else needed


def _is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _typed(result: Any, data_type: Any, decimals: Any) -> Any:
    if is_empty(result):
        return UNDEFINED
    value = result
    if data_type in ("number", "integer") and isinstance(value, str):
        value = to_number(value)
    if _is_number(value):
        if not math.isfinite(value):
            return UNDEFINED
        if _is_number(decimals):
            value = jsonlogic.round_to(value, decimals)
    match data_type:
        case "number" | "integer":
            return value if _is_number(value) else UNDEFINED
        case "string":
            return UNDEFINED if isinstance(value, list | Mapping) else js_string(value)
        case "boolean":
            return value if isinstance(value, bool) else UNDEFINED
        case "array":
            return value if isinstance(value, list) else UNDEFINED
        case "object":
            return value if isinstance(value, Mapping) else UNDEFINED
    return value


def calculation_of(configs: Mapping[str, Any]) -> Mapping[str, Any] | None:
    calculation = configs.get("calculate")
    return calculation if isinstance(calculation, Mapping) and calculation.get("logic") is not None else None


def calculate(calculation: Mapping[str, Any], data_type: Any, scope: Mapping[str, Any], now: Moment) -> Any:
    """What the calculation gives on these answers; UNDEFINED while an answer it needs is missing."""
    logic = calculation.get("logic")
    if logic_problem(logic) is not None:
        return UNDEFINED
    answers = {key: _without_empty_cells(value) for key, value in scope.items()}
    result = apply_logic(_needing_answers(logic), logic_scope(answers, now))
    return _typed(result, data_type, calculation.get("decimals"))


def same_value(a: Any, b: Any) -> bool:
    """Two values of a field that say the same thing."""
    if _is_number(a) and _is_number(b):
        return bool(abs(a - b) <= 1e-9 * max(1, abs(a), abs(b)))
    if is_empty(a) or is_empty(b):
        return is_empty(a) and is_empty(b)
    if isinstance(a, list) or isinstance(b, list):
        if not (isinstance(a, list) and isinstance(b, list)) or len(a) != len(b):
            return False
        return all(same_value(x, y) for x, y in zip(a, b, strict=True))
    if isinstance(a, Mapping) and isinstance(b, Mapping):
        return all(same_value(a.get(key, UNDEFINED), b.get(key, UNDEFINED)) for key in {**a, **b})
    return strict_equals(a, b)
