"""Read-only access to Google Calendar and Google Tasks for the local agenda."""

from datetime import date, datetime, timezone
import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from mika.name_order import name_sort_key

CALENDAR_API = "https://www.googleapis.com/calendar/v3"
TASKS_API = "https://tasks.googleapis.com/tasks/v1"
READ_SCOPES = (
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
    "https://www.googleapis.com/auth/calendar.events.readonly",
    "https://www.googleapis.com/auth/tasks.readonly",
)
CALENDAR_SOURCE_KEYS = ("calendarIds", "holidayCalendarIds", "nameDayCalendarIds")


def _valid_source_id(identifier):
    return (
        isinstance(identifier, str)
        and 0 < len(identifier) <= 1024
        and not any(ord(character) < 32 for character in identifier)
    )


def valid_sources(value):
    required = {"connectionId", "calendarIds", "taskListIds"}
    optional = (set(CALENDAR_SOURCE_KEYS) - required) | {"calendarColors"}
    if not isinstance(value, dict) or not required <= value.keys() <= required | optional:
        return False
    connection_id = value["connectionId"]
    if not isinstance(connection_id, str) or not re.fullmatch(r"(?:[0-9a-f]{32})?", connection_id):
        return False
    assigned = set()
    for name in (*CALENDAR_SOURCE_KEYS, "taskListIds"):
        identifiers = value.get(name, [])
        if not isinstance(identifiers, list) or not all(
            _valid_source_id(identifier) for identifier in identifiers
        ):
            return False
        if len(set(identifiers)) != len(identifiers):
            return False
        if name in CALENDAR_SOURCE_KEYS:
            if assigned.intersection(identifiers):
                return False
            assigned.update(identifiers)
    colors = value.get("calendarColors", {})
    return isinstance(colors, dict) and all(
        _valid_source_id(identifier)
        and isinstance(color, str)
        and re.fullmatch(r"#[a-fA-F0-9]{6}", color)
        for identifier, color in colors.items()
    )


class GoogleAgendaError(RuntimeError):
    def __init__(self, message, *, status=None):
        super().__init__(message)
        self.status = status


def _event_time(value):
    if value.get("dateTime"):
        stamp = datetime.fromisoformat(value["dateTime"].replace("Z", "+00:00"))
        if stamp.tzinfo is None:
            raise ValueError("Google Calendar returned an event time without an offset.")
        return stamp
    return date.fromisoformat(value["date"])


def _reminder_minutes(reminders):
    if not isinstance(reminders, list):
        raise ValueError("Invalid Google Calendar reminders.")
    minutes = set()
    for reminder in reminders:
        value = reminder.get("minutes")
        if type(value) is not int or not 0 <= value <= 40320:
            raise ValueError("Invalid Google Calendar reminder offset.")
        minutes.add(value)
    return sorted(minutes)


class GoogleAgenda:
    def __init__(self, access_token):
        self._access_token = access_token

    def _items(self, url, **parameters):
        return [entry for _, entries in self._pages(url, **parameters) for entry in entries]

    def _pages(self, url, **parameters):
        seen_tokens = set()
        while True:
            request = Request(
                f"{url}?{urlencode(parameters)}",
                headers={
                    "Accept": "application/json",
                    "Authorization": f"Bearer {self._access_token}",
                },
            )
            try:
                with urlopen(request, timeout=15) as response:
                    page = json.load(response)
            except HTTPError as error:
                error.close()
                raise GoogleAgendaError(
                    f"Google rejected the agenda request (HTTP {error.code}).", status=error.code
                ) from None
            except (URLError, OSError):
                raise GoogleAgendaError("Could not reach Google agenda services.") from None
            except ValueError:
                raise GoogleAgendaError("Google returned an invalid agenda response.") from None

            if not isinstance(page, dict):
                raise GoogleAgendaError("Google returned an invalid agenda response.")
            entries = page.get("items", [])
            if not isinstance(entries, list) or any(
                not isinstance(entry, dict) for entry in entries
            ):
                raise GoogleAgendaError("Google returned invalid agenda items.")
            yield page, entries
            token = page.get("nextPageToken")
            if token is None:
                return
            if not isinstance(token, str) or not token or token in seen_tokens:
                raise GoogleAgendaError("Google returned an invalid agenda page token.")
            seen_tokens.add(token)
            parameters["pageToken"] = token

    def calendars(self):
        return self._items(
            f"{CALENDAR_API}/users/me/calendarList",
            fields="nextPageToken,items(id,summary,summaryOverride,timeZone,primary)",
            maxResults=250,
        )

    def events(self, calendar_id, start, end):
        """Read a complete window with recurring events already expanded by Google."""
        return list(self.iter_events(calendar_id, start, end))

    def iter_events(self, calendar_id, start, end=None):
        """Read expanded occurrences, ordered by start time for an open-ended search."""
        if start.utcoffset() is None or (end is not None and end.utcoffset() is None):
            raise ValueError("An increasing event window with timezone-aware bounds is required.")
        start = start.astimezone(timezone.utc).replace(microsecond=0)
        if end is None:
            window = {"orderBy": "startTime", "maxResults": 25}
        else:
            end = end.astimezone(timezone.utc).replace(microsecond=0)
            if start >= end:
                raise ValueError(
                    "An increasing event window with timezone-aware bounds is required."
                )
            window = {"timeMax": end.isoformat(timespec="seconds"), "maxResults": 2500}
        pages = self._pages(
            f"{CALENDAR_API}/calendars/{quote(calendar_id, safe='')}/events",
            timeMin=start.isoformat(timespec="seconds"),
            singleEvents="true",
            showDeleted="false",
            fields=(
                "nextPageToken,defaultReminders(minutes),"
                "items(id,iCalUID,originalStartTime,status,summary,start,end,"
                "reminders(useDefault,overrides(minutes)))"
            ),
            **window,
        )
        defaults = []
        try:
            for page, entries in pages:
                if "defaultReminders" in page:
                    defaults = _reminder_minutes(page["defaultReminders"])
                for entry in entries:
                    if entry.get("status") == "cancelled":
                        continue
                    event = dict(entry)
                    reminders = event.pop("reminders", {})
                    event["reminderMinutes"] = (
                        list(defaults)
                        if reminders.get("useDefault", "overrides" not in reminders)
                        else _reminder_minutes(reminders.get("overrides", []))
                    )
                    event["start"] = _event_time(event["start"])
                    event["end"] = _event_time(event["end"])
                    yield event
        except (AttributeError, KeyError, TypeError, ValueError):
            raise GoogleAgendaError("Google returned invalid event times or reminders.") from None

    def task_lists(self):
        return self._items(
            f"{TASKS_API}/users/@me/lists", fields="nextPageToken,items(id,title)", maxResults=100
        )

    def open_tasks(self, list_id):
        """Read all visible incomplete tasks and preserve their date-only deadlines."""
        entries = self._items(
            f"{TASKS_API}/lists/{quote(list_id, safe='')}/tasks",
            showAssigned="true",
            showCompleted="false",
            showDeleted="false",
            maxResults=100,
            fields="nextPageToken,items(id,title,status,due,deleted)",
        )
        tasks = []
        try:
            for entry in entries:
                if entry.get("status") != "needsAction" or entry.get("deleted"):
                    continue
                # Tasks stores a calendar date encoded in a timestamp. Do not shift it to a timezone.
                due = entry.get("due")
                tasks.append(
                    {**entry, "due": date.fromisoformat(due.split("T", 1)[0]) if due else None}
                )
        except (AttributeError, TypeError, ValueError):
            raise GoogleAgendaError("Google returned an invalid task due date.") from None
        return tasks

    def due_tasks(self, list_id, through):
        return [
            task
            for task in self.open_tasks(list_id)
            if task["due"] is not None and task["due"] <= through
        ]


def selected_open_tasks(agenda, lists):
    tasks = []
    unavailable = 0
    for identifier in lists:
        try:
            entries = agenda.open_tasks(identifier)
        except GoogleAgendaError:
            unavailable += 1
            continue
        tasks.extend(
            {
                "title": " ".join((entry.get("title") or "").split()),
                "due": entry["due"].isoformat() if entry["due"] else None,
            }
            for entry in entries
        )
    tasks.sort(key=lambda task: (name_sort_key(task["title"]), task["due"] or ""))
    return tasks, unavailable
