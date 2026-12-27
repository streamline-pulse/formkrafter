"""Texts written in several languages, and the name of a field in its messages."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from formkrafter._js import js_string


def is_localized_object(value: Any) -> bool:
    return isinstance(value, Mapping) and len(value) > 0 and all(isinstance(entry, str) for entry in value.values())


def resolve_localized_text(value: Any, locale: str | None = None) -> Any:
    """`{"fr": "…", "en": "…"}` in the locale, else its first entry; any other value as is."""
    if not is_localized_object(value):
        return value
    if locale and locale in value:
        return value[locale]
    return next(iter(value.values()))


def labelled(message: str, configs: Mapping[str, Any], locale: str | None) -> str:
    """`{label}` in a message is the name of the field: `configs.errorLabel`, or its label."""
    if "{label}" not in message:
        return message
    for name in ("errorLabel", "label"):
        text = resolve_localized_text(configs.get(name), locale)
        if isinstance(text, str) and text:
            return message.replace("{label}", text)
    key = configs.get("key")
    return message.replace("{label}", "" if key is None else js_string(key))
