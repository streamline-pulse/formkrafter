"""The clock: where "today" is read."""

from datetime import UTC, datetime

from formkrafter import validate_form_data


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
