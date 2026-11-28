"""Resolve direct calendar questions and render tool results locally."""

from datetime import date
import json
from pathlib import Path
import re


RESOURCE = Path(__file__).resolve().parents[1] / "data" / "calendar_queries.json"


def calendar_request(question, clock):
    question = " ".join(re.sub(r"[,.!?;:]+", " ", question.casefold()).split())
    resources = json.loads(RESOURCE.read_text(encoding="utf-8"))
    for language in resources.values():
        directions = "|".join(map(re.escape, language["directions"]))
        units = "|".join(map(re.escape, language["units"]))
        counts = "|".join(map(re.escape, language["counts"]))
        periods = []

        def period(match):
            direction, count, unit = match.groups()
            count = int(count) if count and count.isdecimal() else language["counts"].get(count, 1)
            periods.append((language["directions"][direction], count, language["units"][unit]))
            return "period"

        candidate = re.sub(
            rf"\b({directions})(?: ([0-9]{{1,4}}|{counts}))? ({units})\b", period, question
        )
        if not periods or not re.fullmatch(language["question"], candidate):
            continue
        if len(periods) == 1:
            direction, count, unit = periods[0]
        elif set(periods) == {("current", 1, "weekend"), ("next", 1, "weekend")}:
            direction, count, unit = "both", 1, "weekend"
        else:
            continue
        return {
            "direction": direction,
            "count": count,
            "unit": unit,
            "time_zone": (clock and clock.get("timezone")) or "UTC",
        }
    return None


def calendar_answer(result, language):
    resources = json.loads(RESOURCE.read_text(encoding="utf-8"))
    strings = resources.get(language, resources["en"])
    if result.get("rangeTooLong"):
        return strings["range_too_long"]
    if result.get("isError"):
        return strings["failed"]
    return "\n\n".join(
        _format_range(period["date"], period["endDate"], period, strings)
        for period in result["periods"]
    )


def _format_range(first, last, result, strings):

    def formatted(value):
        day = date.fromisoformat(value[:10])
        return strings["date"].format(day=day.day, month=day.month, year=day.year)

    lines = [
        strings["heading"].format(
            start=formatted(first),
            end=formatted(last),
        )
    ]
    if result.get("isError"):
        return "\n\n".join([*lines, strings["failed"]])

    events = result["events"]
    if events:
        entries = []
        for event in events:
            start = formatted(event["start"])
            time = strings["all_day"] if event["allDay"] else event["start"][11:16]
            title = re.sub(r"([\\`*_\[\]<>])", r"\\\1", event["title"] or strings["untitled"])
            entries.append(f"- {start} {time} – {title}")
        lines.append("\n".join(entries))
    else:
        lines.append(strings["empty"])
    if result["unavailableCalendars"]:
        lines.append(strings["partial"])
    if result["truncated"]:
        lines.append(strings["truncated"])
    return "\n\n".join(lines)
