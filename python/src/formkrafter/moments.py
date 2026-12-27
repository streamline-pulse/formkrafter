"""Dates, times and their limits — `utils/moments.ts` in the core.

Forms hold ISO texts without an offset, on the organisation's clock. Everything is computed on the calendar
itself, so the browser, the phone and the servers find the same day.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal
from zoneinfo import ZoneInfo

MomentKind = Literal["date", "datetime", "time"]

DAY = 86_400
_UNITS = ("years", "months", "days", "hours", "minutes")
_MAX_GAP = 1_000_000
_BASES = ("today", "now", "field")


@dataclass(frozen=True)
class Moment:
    """Seconds on the local calendar since 1970-01-01T00:00; since midnight for a time."""

    kind: MomentKind
    at: int

    @property
    def day(self) -> int:
        return self.at // DAY


def days_from_civil(year: int, month: int, day: int) -> int:
    """Days since 1970-01-01 of a proleptic Gregorian date."""
    y = year - 1 if month <= 2 else year
    era = y // 400
    yoe = y - era * 400
    doy = (153 * (month + (-3 if month > 2 else 9)) + 2) // 5 + day - 1
    doe = yoe * 365 + yoe // 4 - yoe // 100 + doy
    return era * 146_097 + doe - 719_468


def civil_from_days(days: int) -> tuple[int, int, int]:
    z = days + 719_468
    era = z // 146_097
    doe = z - era * 146_097
    yoe = (doe - doe // 1460 + doe // 36_524 - doe // 146_096) // 365
    doy = doe - (365 * yoe + yoe // 4 - yoe // 100)
    mp = (5 * doy + 2) // 153
    month = mp + (3 if mp < 10 else -9)
    return yoe + era * 400 + (1 if month <= 2 else 0), month, doy - (153 * mp + 2) // 5 + 1


def days_in_month(year: int, month: int) -> int:
    if month == 2:
        return 29 if year % 4 == 0 and (year % 100 != 0 or year % 400 == 0) else 28
    return 30 if month in (4, 6, 9, 11) else 31


def iso_weekday(days: int) -> int:
    """1 = Monday … 7 = Sunday."""
    return (days + 3) % 7 + 1


_FIRST_DAY = days_from_civil(1, 1, 1)
_LAST_DAY = days_from_civil(9999, 12, 31)

_MOMENT = re.compile(
    r"(?:([0-9]{4})-([0-9]{2})-([0-9]{2}))?(?:(T)?([0-9]{2}):([0-9]{2})(?::([0-9]{2})(?:\.[0-9]{1,9})?)?)?"
)


def parse_moment(text: Any) -> Moment | None:
    """Reads `2026-12-31`, `2026-12-31T17:00[:00]` or `17:00[:00]`; None for a day or an hour that does not exist."""
    if not isinstance(text, str) or not text:
        return None
    match = _MOMENT.fullmatch(text)
    if not match:
        return None
    y, mo, d, separator, h, mi, s = match.groups()
    # The T stands between a date and a time, and only there.
    if (y is not None and h is not None) != (separator is not None):
        return None

    seconds = 0
    if h is not None:
        hour, minute, second = int(h), int(mi), int(s or 0)
        if hour > 23 or minute > 59 or second > 59:
            return None
        seconds = hour * 3600 + minute * 60 + second
        if y is None:
            return Moment("time", seconds)
    year, month, day = int(y), int(mo), int(d)
    if year < 1 or not 1 <= month <= 12 or not 1 <= day <= days_in_month(year, month):
        return None
    return Moment("date" if h is None else "datetime", days_from_civil(year, month, day) * DAY + seconds)


def _clock_text(seconds: int) -> str:
    return f"{seconds // 3600:02d}:{seconds // 60 % 60:02d}"


def format_iso_moment(moment: Moment) -> str:
    """The moment as forms hold it, to the minute."""
    if moment.kind == "time":
        return _clock_text(max(0, moment.at))
    year, month, day = civil_from_days(moment.day)
    date = f"{year:04d}-{month:02d}-{day:02d}"
    return date if moment.kind == "date" else f"{date}T{_clock_text(moment.at % DAY)}"


def format_moment(moment: Moment, pattern: str) -> str:
    """The moment as people read it, the date in the order of `pattern` (`DD/MM/YYYY`)."""
    if moment.kind == "time":
        return _clock_text(max(0, moment.at))
    year, month, day = civil_from_days(moment.day)
    date = pattern.replace("YYYY", f"{year:04d}", 1).replace("MM", f"{month:02d}", 1).replace("DD", f"{day:02d}", 1)
    return date if moment.kind == "date" else f"{date} {_clock_text(moment.at % DAY)}"


def local_now(now: datetime | str | None = None, time_zone: str | None = None) -> Moment:
    """Now on the form's clock, to the minute.

    `now` is a local date and time (a text or a naive `datetime`), or an instant (an aware `datetime`) read in
    `time_zone`. Without `now`, the system's clock; without `time_zone`, the system's zone.
    """
    if isinstance(now, str):
        given = parse_moment(now)
        if given is None or given.kind == "time":
            raise ValueError(f"{now!r} is not a local date and time")
        return Moment("datetime", given.at - given.at % 60)
    if now is None or now.tzinfo is not None:
        now = (now or datetime.now(UTC)).astimezone(ZoneInfo(time_zone) if time_zone else None)
    day = days_from_civil(now.year, now.month, now.day)
    return Moment("datetime", day * DAY + now.hour * 3600 + now.minute * 60)


def answer_at(scope: Mapping[str, Any], path: str) -> Any:
    """An answer by its key, or inside one: `stay.to`."""
    if path in scope:
        return scope[path]
    current: Any = scope
    for part in path.split("."):
        if not isinstance(current, Mapping) or part not in current:
            return None
        current = current[part]
    return current


def _whole(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int | float) or value != value or abs(value) > _MAX_GAP:
        return None
    return int(value) if float(value).is_integer() else None


def limit_problem(limit: Any) -> str | None:
    """What is wrong with a limit, whatever the answers; None when it can be used."""
    if isinstance(limit, str):
        return None if parse_moment(limit) else "must be a date or a time that exists"
    if not isinstance(limit, Mapping) or "base" not in limit:
        return "must be a date, a time or a limit with a base"
    if limit["base"] not in _BASES:
        return "base must be today, now or field"
    if limit["base"] == "field" and not (isinstance(limit.get("field"), str) and limit["field"]):
        return "field must be the key of a field"
    for unit in _UNITS:
        if limit.get(unit) is not None and _whole(limit[unit]) is None:
            return f"{unit} must be a whole number"
    return None


def add_months(day: int, months: int) -> int:
    """The day number `months` later; the 31st plus one month is the last day of a shorter month."""
    year, month, day_of_month = civil_from_days(day)
    index = year * 12 + month - 1 + months
    year, month = index // 12, index % 12 + 1
    return days_from_civil(year, month, min(day_of_month, days_in_month(year, month)))


def _shifted(moment: Moment, bound: Mapping[str, Any]) -> Moment:
    years, months, days, hours, minutes = (_whole(bound.get(unit)) or 0 for unit in _UNITS)
    clock = hours * 3600 + minutes * 60
    if moment.kind == "time":
        return Moment("time", moment.at + clock)

    day = add_months(moment.day, years * 12 + months)
    kind: MomentKind = "datetime" if moment.kind == "date" and clock else moment.kind
    return Moment(kind, (day + days) * DAY + moment.at % DAY + clock)


def resolve_moment(limit: Any, scope: Mapping[str, Any], now: Moment) -> Moment | None:
    """The moment a limit stands for on these answers; None while the field it follows is empty or unreadable."""
    if isinstance(limit, str):
        return parse_moment(limit)
    if not isinstance(limit, Mapping):
        return None
    base: Moment | None
    if limit.get("base") == "field":
        base = parse_moment(answer_at(scope, str(limit.get("field"))))
    else:
        base = Moment("date", now.day * DAY) if limit.get("base") == "today" else now
    if base is None:
        return None
    moment = _shifted(base, limit)
    # Past the years a date can be written in, the limit says nothing.
    return moment if moment.kind == "time" or _FIRST_DAY <= moment.day <= _LAST_DAY else None


def align_limit(value: MomentKind, limit: Moment) -> Moment | None:
    """The limit read as the value is; None when they cannot be compared (a date with an hour)."""
    if value == "date":
        return None if limit.kind == "time" else Moment("date", limit.day * DAY)
    if value == "time":
        if limit.kind == "date":
            return None
        return Moment("time", limit.at if limit.kind == "time" else limit.at % DAY)
    return limit


def within_limit(value: Moment, limit: Moment, side: str) -> bool:
    """True when the value respects the limit; a limit that cannot be compared refuses nothing."""
    bound = align_limit(value.kind, limit)
    if bound is None:
        return True
    at = value.at % DAY if value.kind == "datetime" and bound.kind == "time" else value.at
    if side == "earliest":
        return at >= bound.at
    # A last day includes all its hours.
    return at <= bound.at + (DAY - 1 if value.kind == "datetime" and bound.kind == "date" else 0)


def _yearly(entry: str) -> tuple[int, int] | None:
    match = re.fullmatch(r"([0-9]{2})-([0-9]{2})", entry)
    if not match:
        return None
    month, day = int(match[1]), int(match[2])
    return (month, day) if 1 <= month <= 12 and 1 <= day <= days_in_month(2000, month) else None


def _fixed_day(text: Any) -> int | None:
    moment = parse_moment(text)
    return moment.day if moment and moment.kind == "date" else None


def closed_date_problem(entry: Any) -> str | None:
    if isinstance(entry, str):
        known = _fixed_day(entry) is not None or _yearly(entry) is not None
        return None if known else "must be a date, or MM-DD for every year"
    if not isinstance(entry, Mapping):
        return "must be a date or a period"
    start, end = _fixed_day(entry.get("from")), _fixed_day(entry.get("to"))
    if start is None or end is None:
        return "must have a date in from and to"
    return "must end after it starts" if start > end else None


def is_closed_date(day: int, entries: Sequence[Any]) -> bool:
    """True on a closed day: `2026-12-25`, `12-25` every year, or a period, both ends included."""
    for entry in entries:
        if isinstance(entry, Mapping):
            start, end = _fixed_day(entry.get("from")), _fixed_day(entry.get("to"))
            if start is not None and end is not None and start <= day <= end:
                return True
        elif isinstance(entry, str):
            every = _yearly(entry)
            if civil_from_days(day)[1:] == every if every else _fixed_day(entry) == day:
                return True
    return False
