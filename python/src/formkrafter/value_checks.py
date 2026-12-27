"""The checks that read the value alone and that JSON Schema has no keyword for — `validators/value-checks.ts`."""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

from formkrafter._js import _JS_SPACES, js_string, js_trim
from formkrafter.texts import resolve_localized_text

_MEGABYTE = 1024 * 1024
_SPACES = re.compile(f"[{_JS_SPACES}]+")


def _is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool) and math.isfinite(value)


def _is_whole(steps: float) -> bool:
    """True when a value falls on a whole number of steps, give or take what floating point loses."""
    size = abs(steps)
    return size >= 1e15 or abs(size - math.floor(size + 0.5)) <= 1e-9 * max(1, size)


def _word_count(text: str) -> int:
    return len([word for word in _SPACES.split(text) if word])


def _every_file(value: Any, passes: Callable[[Mapping[str, Any]], bool]) -> bool:
    files = value if isinstance(value, list) else [value]
    return all(isinstance(file, Mapping) and passes(file) for file in files)


def _size_of(file: Mapping[str, Any]) -> float | None:
    """The bytes of a file: what it says, or what it carries when that is more; None when it says nothing."""
    size, url = file.get("size"), file.get("url")
    said = size if _is_number(size) else None
    comma = url.find(";base64,") if isinstance(url, str) and url.startswith("data:") else -1
    if not isinstance(url, str) or comma < 0:
        return said
    return max(said or 0, len(url[comma + 8 :].rstrip("=")) * 3 // 4)


def _types_of(accept: Any) -> list[str]:
    if not isinstance(accept, str):
        return []
    return [kind for kind in (js_trim(part).lower() for part in accept.split(",")) if kind]


def _is_accepted(file: Mapping[str, Any], accepted: list[str]) -> bool:
    """The same reading as the `accept` of a file input: `.pdf`, `image/*`, `image/png`."""
    name, kind = file.get("name"), file.get("type")
    lower = name.lower() if isinstance(name, str) else ""
    mime = js_trim(kind.lower().split(";")[0]) if isinstance(kind, str) else ""

    def matches(candidate: str) -> bool:
        if candidate.startswith("."):
            return lower.endswith(candidate)
        if candidate.endswith("/*"):
            return mime.startswith(candidate[:-1])
        return candidate in ("*", mime)

    return any(map(matches, accepted))


def _file_fits(limit: float) -> Callable[[Mapping[str, Any]], bool]:
    def fits(file: Mapping[str, Any]) -> bool:
        size = _size_of(file)
        return size is not None and size <= limit * _MEGABYTE

    return fits


def _in_options(options: list[str], value: Any) -> bool:
    items = value if isinstance(value, list) else [value]
    return all(isinstance(item, str | int | float) and js_string(item) in options for item in items)


def _count_problem(rule: Any) -> str | None:
    whole = _is_number(rule) and float(rule).is_integer() and rule >= 0
    return None if whole else "must be a whole number, 0 or more"


def _decimals_problem(rule: Any) -> str | None:
    return None if _count_problem(rule) is None and rule <= 10 else "must be a whole number from 0 to 10"


def _above_zero(problem: str) -> Callable[[Any], str | None]:
    return lambda rule: None if _is_number(rule) and rule > 0 else problem


@dataclass(frozen=True)
class ValueCheck:
    problem: Callable[[Any], str | None]
    passes: Callable[[Any, Any], bool]


VALUE_CHECKS: dict[str, ValueCheck] = {
    "step": ValueCheck(
        _above_zero("must be a number above 0"),
        lambda rule, value: not _is_number(value) or _is_whole(value / rule),
    ),
    "decimals": ValueCheck(
        _decimals_problem,
        lambda rule, value: not _is_number(value) or _is_whole(value * 10 ** int(rule)),
    ),
    "minWords": ValueCheck(
        _count_problem, lambda rule, value: not isinstance(value, str) or _word_count(value) >= rule
    ),
    "maxWords": ValueCheck(
        _count_problem, lambda rule, value: not isinstance(value, str) or _word_count(value) <= rule
    ),
    "inOptions": ValueCheck(lambda rule: None if isinstance(rule, list) else "must be a list", _in_options),
    "maxFileSize": ValueCheck(
        _above_zero("must be a number of megabytes above 0"),
        lambda rule, value: _every_file(value, _file_fits(rule)),
    ),
    "fileTypes": ValueCheck(
        lambda rule: None if _types_of(rule) else "must list file types, such as .pdf, image/*",
        lambda rule, value: _every_file(value, lambda file: _is_accepted(file, _types_of(rule))),
    ),
}


def _read_path(record: Mapping[str, Any], path: str) -> Any:
    if "." not in path:
        return record.get(path)
    current: Any = record
    for segment in path.split("."):
        if not isinstance(current, Mapping):
            return None
        current = current.get(segment)
    return current


def listed_options(configs: Mapping[str, Any], locale: str | None = None) -> list[str] | None:
    """The values a choice can take, when the form itself lists them."""
    if "options" not in configs or configs.get("optionsSource") not in (None, "", "static"):
        return None
    raw = resolve_localized_text(configs["options"], locale)
    if not isinstance(raw, list):
        lines = (js_trim(line) for line in ("" if raw is None else js_string(raw)).split("\n"))
        return [line for line in lines if line] or None

    label_key = configs.get("labelKey")
    value_key = configs.get("valueKey")
    label_path = label_key if isinstance(label_key, str) and label_key else "label"
    value_path = value_key if isinstance(value_key, str) and value_key else "value"
    values = []
    for item in raw:
        if not isinstance(item, Mapping):
            label = value = item if item is not None else "null"
        else:
            named, held = _read_path(item, label_path), _read_path(item, value_path)
            label = named if named is not None else held
            value = held if held is not None else named
        if label is not None and js_string(label) != "":
            values.append(js_string(value))
    return values or None
