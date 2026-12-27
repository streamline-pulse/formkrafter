"""The clock: where "today" is read."""

from datetime import UTC, datetime

import pytest

from formkrafter import SpecNotSupported, default_form_data, validate_form_data


def test_today_is_read_in_the_time_zone_of_the_host() -> None:
    spec = {
        "type": "panel",
        "id": "column",
        "children": [
            {
                "type": "input",
                "dataType": "string",
                "id": "date",
                "configs": {"key": "visit"},
                "validations": [{"validator": "earliest", "value": {"base": "today"}}],
            }
        ],
    }
    # 23:30 in Lomé (UTC), already the next day in Nairobi.
    now = datetime(2026, 12, 21, 23, 30, tzinfo=UTC)
    data = {"visit": "2026-12-21"}
    assert validate_form_data(spec, data, now=now, time_zone="Africa/Lome").valid
    assert not validate_form_data(spec, data, now=now, time_zone="Africa/Nairobi").valid
    assert not validate_form_data(spec, data, now="2026-12-22T08:00").valid


def test_a_date_starts_at_today_or_some_days_away() -> None:
    def at(brick_id: str, value: object) -> dict[str, object]:
        return {
            "type": "input",
            "dataType": "string",
            "id": brick_id,
            "configs": {"key": brick_id, "defaultValue": value},
        }

    children = [
        at("date", {"base": "today", "days": 1}),
        at("datetime", {"base": "now"}),
        at("time", {"base": "now", "hours": 1}),
        at("date-range", {"from": {"base": "today"}, "to": "2027-02-01"}),
    ]
    assert default_form_data({"type": "panel", "id": "column", "children": children}, now="2026-12-31T17:05") == {
        "date": "2027-01-01",
        "datetime": "2026-12-31T17:05",
        "time": "18:05",
        "date-range": {"from": "2026-12-31", "to": "2027-02-01"},
    }


def test_a_javascript_rule_that_requires_is_refused() -> None:
    effects = [{"property": {"target": "required", "type": "boolean"}, "boolean": True}]
    rules = [{"name": "r", "type": "javaScript", "code": "return true;", "effects": effects}]
    spec = {"type": "input", "dataType": "string", "id": "text", "configs": {"key": "a"}, "rules": rules}
    with pytest.raises(SpecNotSupported, match="requires fields with JavaScript"):
        validate_form_data(spec, {})
