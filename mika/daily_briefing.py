"""Compose the daily briefing directly from the configured sources."""

from datetime import date, datetime, time, timedelta, timezone
import json
from pathlib import Path
import re
import secrets
from time import time as current_time
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from mika.calendar_mcp import calendar_range
from mika.calendar_reminders import calendar_day_titles
from mika.google_agenda import GoogleAgendaError, selected_open_tasks
from mika.message_format import format_message
from mika.reaction_config import phrase_key
from mika.weather import WeatherUnavailable, daily_weather


RESOURCE = Path(__file__).resolve().parents[1] / "data" / "daily_briefing.json"
WEATHER_CODES = (
    {0},
    {1},
    {2},
    {3},
    {45, 48},
    {51, 53, 55},
    {61, 63, 65, 80, 81, 82},
    {71, 73, 75, 77, 85, 86},
    {"sleet"},
    {95},
    {56, 57},
    {66, 67},
    {96, 99},
)


def briefing_resources():
    return json.loads(RESOURCE.read_text(encoding="utf-8"))


def briefing_command(question, settings):
    addresses = {
        "mika",
        "miko",
        settings["assistantName"],
        settings["assistantAddress"],
    }
    phrase = without_address(phrase_key(question), {phrase_key(value) for value in addresses})
    for event in settings["eventReactions"]:
        if event["event"] == "daily-briefing" and event["enabled"]:
            phrases = event["phrases"][settings["communicationLanguage"]]
            if any(phrase == phrase_key(format_message(value, settings)) for value in phrases):
                return "briefing"
    normalized = " ".join(re.sub(r"[,.!?;:]+", " ", question.lower()).split())
    normalized = without_address(normalized, {value.lower().strip() for value in addresses})
    if any(
        re.fullmatch(pattern, normalized) for pattern in briefing_resources()["commands"]["tasks"]
    ):
        return "tasks"
    return None


def without_address(phrase, addresses):
    for address in sorted(addresses - {""}, key=len, reverse=True):
        if phrase.startswith(address + " "):
            return phrase[len(address) + 1 :]
    return phrase


def briefing_selection(connection, settings):
    selection = settings["googleAgendaSources"]
    try:
        if selection["connectionId"] and selection["connectionId"] == connection.connection_id():
            return selection
    except GoogleAgendaError:
        pass
    return {}


def briefing_now(clock):
    if clock is None:
        return datetime.now().astimezone()
    now = datetime.fromisoformat(clock["utc"])
    try:
        return now.astimezone(ZoneInfo(clock["timezone"]))
    except (ValueError, ZoneInfoNotFoundError):
        return now.astimezone(timezone(timedelta(minutes=clock["offset_minutes"])))


def automatic_briefing_state(store, day):
    with store.connection() as db:
        row = db.execute(
            "SELECT played, expires_at FROM daily_briefing_delivery WHERE day=?", (day,)
        ).fetchone()
    if row and row["played"]:
        return "played"
    if row and row["expires_at"] > current_time():
        return "busy"
    return "available"


def claim_automatic_briefing(store, day):
    token = secrets.token_urlsafe(24)
    now = current_time()
    with store.connection() as db:
        claimed = db.execute(
            """INSERT INTO daily_briefing_delivery VALUES (?, ?, ?, 0)
               ON CONFLICT(day) DO UPDATE SET token=excluded.token, expires_at=excluded.expires_at
               WHERE played=0 AND expires_at<=?""",
            (day, token, now + 300, now),
        ).rowcount
    return token if claimed else None


def update_automatic_briefing(store, day, token, action):
    if not isinstance(day, str) or date.fromisoformat(day).isoformat() != day:
        raise ValueError("Invalid daily briefing date.")
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{32}", token):
        raise ValueError("Invalid daily briefing token.")
    with store.connection() as db:
        if action == "played":
            result = db.execute(
                "UPDATE daily_briefing_delivery SET played=1, token=NULL WHERE day=? AND token=?",
                (day, token),
            )
        elif action == "release":
            result = db.execute(
                "DELETE FROM daily_briefing_delivery WHERE day=? AND token=?", (day, token)
            )
        else:
            result = db.execute(
                "UPDATE daily_briefing_delivery SET expires_at=? WHERE day=? AND token=?",
                (current_time() + 300, day, token),
            )
        return bool(result.rowcount)


def _date_fields(day, strings):
    return {
        "day": day.day,
        "month": strings["months"][day.month - 1],
        "year": day.year,
        "weekday": strings["weekdays"][day.weekday()],
    }


def _short_date(day, today, strings):
    template = "date_short" if day.year == today.year else "date_other_year"
    return strings[template].format(**_date_fields(day, strings))


def _title(value, markdown):
    if markdown:
        return re.sub(r"([\\\x60*_\[\]<>~|&])", r"\\\1", value)
    return value


def _task_entries(tasks, today, strings, markdown):
    entries = []
    for task in tasks:
        title = _title(task["title"] or strings["untitled_task"], markdown)
        if task["due"]:
            due = date.fromisoformat(task["due"])
            if due == today:
                label = strings["today"]
            else:
                label = _short_date(due, today, strings)
                if due < today:
                    label = f"{strings['overdue']}, {label}"
            title += f" ({label})"
        entries.append(title)
    return entries


def _list_section(label, entries, markdown):
    if markdown:
        return label + "\n\n" + "\n".join(f"- {entry}" for entry in entries)
    return label + ". " + ". ".join(entry.rstrip(".") for entry in entries) + "."


def _event_time(event, today, strings):
    if event["allDay"]:
        return strings["all_day"]
    start, end = datetime.fromisoformat(event["start"]), datetime.fromisoformat(event["end"])
    start_time, end_time = start.strftime("%H:%M"), end.strftime("%H:%M")
    if end.date() != today:
        end_time = _short_date(end.date(), today, strings) + " " + end_time
    if start.date() < today:
        return strings["in_progress_until"].format(end=end_time)
    if start == end:
        return start_time
    return f"{start_time}–{end_time}"


def _section(name, entries, failed, strings, markdown):
    lines = []
    if entries:
        lines.append(_list_section(strings[name], entries, markdown))
    elif not failed:
        lines.append(strings[name + "_empty"])
    if failed:
        lines.append(strings[name + "_unavailable"])
    return lines, bool(entries) or not failed


def compose_briefing(
    connection, get_settings, clock, location, *, kind="briefing", markdown=False, cancel_event=None
):
    settings = get_settings()
    language = settings["communicationLanguage"]
    strings = briefing_resources()[language]
    now = briefing_now(clock)
    if location is None and settings.get("staticLocation", "").strip():
        location = {"mode": "static", "text": settings["staticLocation"]}
    today, zone = now.date(), now.tzinfo
    with connection.lock:
        selection = briefing_selection(connection, settings)
        names = (
            selection.get("nameDayCalendarIds", [])
            if settings["dailyBriefingDate"] and kind == "briefing"
            else []
        )
        calendars = (
            selection.get("calendarIds", [])
            if settings["dailyBriefingCalendar"] and kind == "briefing"
            else []
        )
        lists = (
            selection.get("taskListIds", [])
            if settings["dailyBriefingTasks"] or kind == "tasks"
            else []
        )
        try:
            agenda = connection.agenda() if names or calendars or lists else None
        except GoogleAgendaError:
            agenda = None

    include_date = kind == "briefing" and settings["dailyBriefingDate"]
    date_line = strings["date"].format(**_date_fields(today, strings)) if include_date else ""
    name_lines = []
    if names:
        values, failed = (
            calendar_day_titles(agenda, names, today, zone) if agenda else (None, len(names))
        )
        if values:
            name_lines.append(
                strings["name_days"].format(
                    names=", ".join(_title(name, markdown) for name in values)
                )
            )
        elif not failed:
            name_lines.append(strings["name_days_empty"])
        if failed:
            name_lines.append(strings["name_days_unavailable"])

    has_weather = False
    weather_line = ""
    if (
        kind == "briefing"
        and settings["dailyBriefingWeather"]
        and settings["weatherEnabled"]
        and location
    ):
        start = datetime.combine(today, time.min, zone)
        end = datetime.combine(today + timedelta(days=1), time.min, zone)
        try:
            forecast = daily_weather(
                location,
                language,
                settings["weatherProvider"],
                int(settings["weatherRefreshMinutes"]),
                start,
                end,
            )
        except WeatherUnavailable:
            forecast = None
        if forecast:
            has_weather = True
            index = next(
                (i for i, codes in enumerate(WEATHER_CODES) if forecast["code"] in codes), -1
            )
            minimum, maximum = round(forecast["minimum"]), round(forecast["maximum"])
            temperature = strings["weather_range" if minimum != maximum else "weather_temperature"]
            template = strings["weather_remaining" if forecast["remaining"] else "weather"]
            weather_line = template.format(
                condition=strings["weather_conditions"][index],
                temperature=temperature.format(minimum=minimum, maximum=maximum),
            )
        else:
            weather_line = strings["weather_unavailable"]

    events_lines, task_lines = [], []
    has_events, has_tasks = False, False
    if calendars:
        result = (
            calendar_range(agenda, calendars, today, today, zone, cancel_event, limit=None)
            if agenda
            else {
                "events": [],
                "unavailableCalendars": len(calendars),
            }
        )
        entries = [
            f"{_event_time(event, today, strings)}, "
            + _title(event["title"] or strings["untitled_event"], markdown)
            for event in result["events"]
        ]
        events_lines, has_events = _section(
            "calendar", entries, result["unavailableCalendars"], strings, markdown
        )
    if lists:
        tasks, failed = selected_open_tasks(agenda, lists) if agenda else ([], len(lists))
        task_lines, has_tasks = _section(
            "tasks", _task_entries(tasks, today, strings, markdown), failed, strings, markdown
        )
    elif kind == "tasks":
        task_lines = [strings["tasks_unconfigured"]]

    with connection.lock:
        if briefing_selection(connection, get_settings()) != selection:
            name_lines = [strings["name_days_unavailable"]] if names else []
            events_lines = [strings["calendar_unavailable"]] if calendars else []
            if lists:
                task_lines = [strings["tasks_unavailable"]]
            has_events = has_tasks = False
    lines = [date_line, *name_lines, weather_line, *events_lines, *task_lines]
    return {
        "date": today.isoformat(),
        "text": ("\n\n" if markdown else " ").join(filter(None, lines)) or strings["no_sections"],
        "hasContent": bool(include_date or has_weather or has_events or has_tasks),
    }
