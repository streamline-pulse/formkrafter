"""The checks that depend on more than the value: the clock, the other answers — `validators/checks.ts` in the core."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from formkrafter.messages import default_validation_message
from formkrafter.moments import (
    Moment,
    align_limit,
    closed_date_problem,
    format_moment,
    is_closed_date,
    iso_weekday,
    limit_problem,
    parse_moment,
    resolve_moment,
    within_limit,
)

_DATE_LIMITS = ("earliest", "latest")
_DATE_CHECKS = (*_DATE_LIMITS, "closedWeekdays", "closedDates")


@dataclass(frozen=True)
class CheckContext:
    scope: Mapping[str, Any]
    now: Moment


def schema_check(validation: Mapping[str, Any], message: str | None, locale: str | None) -> dict[str, Any] | None:
    """The check a validation asks for, as the schema carries it; None for a rule the schema has a keyword for."""
    validator, value = validation.get("validator"), validation.get("value")
    if value is None or value == "" or validator not in _DATE_CHECKS:
        return None
    check: dict[str, Any] = {
        "validator": validator,
        "value": value,
        "message": default_validation_message(validator, locale, "{value}") if message is None else message,
    }
    if validator in _DATE_LIMITS:
        check["dateFormat"] = default_validation_message("dateFormat", locale)
    return check


def check_problem(check: Mapping[str, Any]) -> str | None:
    """What is wrong with a check, whatever the data; None when it can run."""
    validator, value = check["validator"], check["value"]
    if validator in _DATE_LIMITS:
        return limit_problem(value)
    if not isinstance(value, list):
        return "must be a list"
    if validator == "closedWeekdays":
        days = all(isinstance(d, int | float) and not isinstance(d, bool) and d in range(1, 8) for d in value)
        return None if days else "must list days from 1 (Monday) to 7 (Sunday)"
    return next((problem for problem in map(closed_date_problem, value) if problem), None)


def _moments_of(value: Any) -> list[Moment]:
    """The moments a value holds: itself, or the two ends of a period."""
    texts = [value.get("from"), value.get("to")] if isinstance(value, Mapping) else [value]
    return [moment for moment in map(parse_moment, texts) if moment is not None]


def _moment_failure(check: Mapping[str, Any], moment: Moment, context: CheckContext) -> str | None:
    validator, value = check["validator"], check["value"]
    message: str = check["message"]
    if validator in _DATE_LIMITS:
        limit = resolve_moment(value, context.scope, context.now)
        if limit is None or within_limit(moment, limit, validator):
            return None
        shown = align_limit(moment.kind, limit) or limit
        return message.replace("{value}", format_moment(shown, check["dateFormat"]), 1)
    if moment.kind == "time":
        return None
    closed = iso_weekday(moment.day) in value if validator == "closedWeekdays" else is_closed_date(moment.day, value)
    return message if closed else None


def check_failure(check: Mapping[str, Any], value: Any, context: CheckContext) -> str | None:
    """The message of the check when the value fails it; None when it passes."""
    for moment in _moments_of(value):
        message = _moment_failure(check, moment, context)
        if message is not None:
            return message
    return None
