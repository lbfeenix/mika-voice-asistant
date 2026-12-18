"""Browser-local time, independent of geolocation and server timezone."""

from datetime import datetime, timedelta, timezone
import json
import re


def validate_clock(value):
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValueError("Invalid local time data.")
    zone, offset, utc = value.get("timezone", ""), value.get("offset_minutes"), value.get("utc")
    if (
        not isinstance(zone, str)
        or len(zone) > 100
        or (zone and not re.fullmatch(r"[A-Za-z0-9_+./-]+", zone))
    ):
        raise ValueError("Invalid browser time zone.")
    if (
        type(offset) is not int
        or not -840 <= offset <= 840
        or not isinstance(utc, str)
        or len(utc) > 40
    ):
        raise ValueError("Invalid browser time or offset.")
    try:
        stamp = datetime.fromisoformat(utc.replace("Z", "+00:00"))
        if stamp.tzinfo is None or not 2000 <= stamp.year <= 2200:
            raise ValueError()
        local = stamp.astimezone(timezone(timedelta(minutes=offset)))
    except (ValueError, OverflowError):
        raise ValueError("Invalid browser time.") from None
    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    return {
        "utc": stamp.astimezone(timezone.utc).isoformat(timespec="seconds"),
        "timezone": zone,
        "offset_minutes": offset,
        "local": local.isoformat(timespec="seconds"),
        "weekday": days[local.weekday()],
    }


def clock_instructions(clock):
    if clock is None:
        return (
            " Current server-local date and time (no browser time supplied): "
            + datetime.now().astimezone().isoformat(timespec="minutes")
            + "."
        )
    return (
        " Current user date, local time and time zone from the browser (JSON): "
        + json.dumps(clock, ensure_ascii=False)
        + ". For this question they take priority over server time and older dates in history. "
        "Interpret today, tomorrow, yesterday and evening in this time zone unless the user specifies another. "
        "These values come from the clock on the user device."
    )
