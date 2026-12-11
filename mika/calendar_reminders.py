"""Synchronize Google event reminders and keep their local delivery state."""

from datetime import datetime, time as datetime_time, timedelta, timezone
import hashlib
import json
import threading
import time

from mika.google_agenda import GoogleAgendaError, selected_open_tasks
from mika.name_order import name_sort_key


SYNC_INTERVALS = (30, 60, 300, 600, 1800, 3600)
GOOGLE_SOURCE = "google-calendar"
GOOGLE_TASK_SOURCE = "google-tasks"
GOOGLE_REMINDER_SOURCES = {GOOGLE_SOURCE, GOOGLE_TASK_SOURCE}
CALENDAR_LOOKAHEAD = timedelta(days=29)


def _key(*parts):
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()[:32]


def _utc(value):
    return value.astimezone(timezone.utc).isoformat()


def calendar_occurrence_key(account, source, event):
    original = event.get("originalStartTime", {})
    value = original.get("dateTime") or original.get("date")
    if original.get("dateTime"):
        stamp = datetime.fromisoformat(value)
        value = _utc(stamp) if stamp.tzinfo else (value, original.get("timeZone"))
    if event.get("iCalUID") and (value or not original):
        return _key(account, event["iCalUID"], value)
    return _key(source, event["id"])


def event_reminders(account, source, events, now):
    rows = []
    for event in events:
        start = event["start"]
        if not isinstance(start, datetime):
            continue
        text = " ".join((event.get("summary") or "").split())[:1000]
        if not text:
            continue
        occurrence = calendar_occurrence_key(account, source, event)
        for minutes in event["reminderMinutes"]:
            expires = start if minutes else start + timedelta(minutes=1)
            if expires <= now:
                continue
            rows.append(
                (
                    source,
                    "gcal-" + _key(occurrence, minutes),
                    occurrence,
                    text,
                    _utc(start - timedelta(minutes=minutes)),
                    _utc(expires),
                )
            )
    return rows


def _event_has_ended(event, now, today):
    end = event["end"]
    return end <= now if isinstance(end, datetime) else end <= today


def upcoming_events(agenda, calendars, now, today):
    """Read ongoing and upcoming events, including entries without reminders."""
    # All-day dates are interpreted in the Google calendar's time zone.
    since = now - timedelta(days=2)
    until = now + CALENDAR_LOOKAHEAD
    items = {}
    unavailable = 0
    for calendar in calendars:
        try:
            events = agenda.events(calendar, since, until)
        except GoogleAgendaError:
            unavailable += 1
            continue
        for event in events:
            start = event["start"]
            all_day = not isinstance(start, datetime)
            if _event_has_ended(event, now, today):
                continue
            identifier = calendar_occurrence_key("", calendar, event)
            title = " ".join((event.get("summary") or "").split())
            if identifier not in items or (title and not items[identifier]["title"]):
                items[identifier] = {
                    "start": start.isoformat(),
                    "allDay": all_day,
                    "title": title,
                }
    return {"events": list(items.values()), "unavailable": unavailable}


def sidebar_agenda(agenda, selection, now, today, zone):
    """Return up to five ongoing or future events and today's dedicated entries."""
    limit = 5
    utc_midnight = datetime.combine(today, datetime_time.min, timezone.utc)
    calendars = selection["calendarIds"]
    colors = selection.get("calendarColors", {})
    names = {}
    if calendars:
        try:
            names = {
                row["id"]: row.get("summaryOverride") or row.get("summary") or row["id"]
                for row in agenda.calendars()
                if row.get("id")
            }
        except GoogleAgendaError:
            pass

    items = {}
    unavailable = 0
    for calendar in calendars:
        candidates = {}
        source = {"name": names.get(calendar, calendar), "color": colors.get(calendar)}
        cutoff = None
        try:
            for event in agenda.iter_events(calendar, utc_midnight - timedelta(days=1)):
                start = event["start"]
                all_day = not isinstance(start, datetime)
                stamp = datetime.combine(start, datetime_time.min, zone) if all_day else start
                stamp = stamp.astimezone(timezone.utc)
                if cutoff is not None and stamp > cutoff:
                    break
                if _event_has_ended(event, now, today):
                    continue
                identifier = calendar_occurrence_key("", calendar, event)
                title = " ".join((event.get("summary") or "").split())
                candidates[identifier] = (stamp, start, all_day, title)
                if len(candidates) == limit and cutoff is None:
                    # Google orders all-day events in the source calendar's time zone.
                    # Allow for differences between that zone and the display zone.
                    cutoff = stamp + timedelta(days=2)
        except GoogleAgendaError:
            unavailable += 1
            continue
        for identifier, (stamp, start, all_day, title) in candidates.items():
            _, row = items.setdefault(
                identifier,
                (
                    stamp,
                    {
                        "start": start.isoformat(),
                        "allDay": all_day,
                        "title": title,
                        "calendars": [],
                    },
                ),
            )
            if title and not row["title"]:
                row["title"] = title
            row["calendars"].append(source)

    closest = sorted(items.values(), key=lambda item: (item[0], name_sort_key(item[1]["title"])))
    events = [row for _, row in closest[:limit]]
    for row in events:
        row["calendars"].sort(key=lambda source: name_sort_key(source["name"]))
    result = {"events": events, "hasCalendars": bool(calendars)}
    for key, output in (("holidayCalendarIds", "holidays"), ("nameDayCalendarIds", "nameDays")):
        result[output], failed = calendar_day_titles(agenda, selection.get(key, []), today, zone)
        unavailable += failed
    lists = selection.get("taskListIds", [])
    if lists:
        result["tasks"], result["unavailableTaskLists"] = selected_open_tasks(agenda, lists)
        result["hasTaskLists"] = True
    return {**result, "unavailable": unavailable}


def calendar_day_titles(agenda, calendars, today, zone):
    midnight = datetime.combine(today, datetime_time.min, zone)
    tomorrow = datetime.combine(today + timedelta(days=1), datetime_time.min, zone)
    utc_midnight = datetime.combine(today, datetime_time.min, timezone.utc)
    titles = set()
    unavailable = 0
    for calendar in calendars:
        try:
            # The API evaluates all-day dates in each source calendar's zone.
            events = agenda.events(
                calendar, utc_midnight - timedelta(days=1), utc_midnight + timedelta(days=2)
            )
        except GoogleAgendaError:
            unavailable += 1
            continue
        for event in events:
            start, end = event["start"], event["end"]
            matches = (
                start < tomorrow and end > midnight
                if isinstance(start, datetime)
                else start <= today < end
            )
            title = " ".join((event.get("summary") or "").split())
            if matches and title:
                titles.add(title)
    return sorted(titles, key=name_sort_key) if len(calendars) > unavailable else None, unavailable


def _task_reminder_window(today, remind_at):
    due = datetime.combine(today, datetime_time.fromisoformat(remind_at)).astimezone()
    expires = datetime.combine(today + timedelta(days=1), datetime_time.min).astimezone()
    return due, expires


def task_reminders(agenda, account, task_list, source, today, due, expires):
    rows = []
    for task in agenda.due_tasks(task_list, today):
        identifier = _key(account, task_list, task["id"], today.isoformat())
        title = " ".join((task.get("title") or "").split())
        if title:
            rows.append(
                (source, "gtask-" + identifier, identifier, title[:1000], _utc(due), _utc(expires))
            )
    return rows


class CalendarReminderQueue:
    """Called under the reminder scheduler lock."""

    def __init__(self, notifications):
        self.notifications = notifications
        self.active = set()

    def retain(self, sources):
        sources = set(sources)
        self.active.intersection_update(sources)
        with self.notifications.connection() as db:
            for row in db.execute("SELECT DISTINCT source FROM google_event_reminders").fetchall():
                if row["source"] not in sources:
                    db.execute(
                        "DELETE FROM google_event_reminders WHERE source=?", (row["source"],)
                    )

    def replace(self, source, rows):
        with self.notifications.connection() as db:
            db.execute("DELETE FROM google_event_reminders WHERE source=?", (source,))
            db.executemany(
                "INSERT OR REPLACE INTO google_event_reminders VALUES (?, ?, ?, ?, ?, ?)", rows
            )
        self.active.add(source)

    def due(self, now):
        if not self.active:
            return []
        with self.notifications.connection() as db:
            rows = db.execute(
                """SELECT g.source, g.id, g.occurrence, g.text, g.due_at AS dueAt, r.status
                   FROM google_event_reminders AS g LEFT JOIN reminders AS r ON r.id=g.id
                   WHERE g.due_at<=? AND g.expires_at>?
                   ORDER BY g.due_at DESC, g.source, g.id""",
                (_utc(now), _utc(now)),
            ).fetchall()
        seen = set()
        items = []
        for row in rows:
            if row["source"] not in self.active or row["occurrence"] in seen:
                continue
            seen.add(row["occurrence"])
            if row["status"] != "completed":
                items.append(
                    {
                        "id": row["id"],
                        "text": row["text"],
                        "dueAt": row["dueAt"],
                        "source": GOOGLE_TASK_SOURCE
                        if row["id"].startswith("gtask-")
                        else GOOGLE_SOURCE,
                        "status": "pending",
                    }
                )
        return items

    def acknowledge(self, item):
        self.notifications.record([item])
        with self.notifications.connection() as db:
            db.execute("UPDATE reminders SET status='completed' WHERE id=?", (item["id"],))
        return {**item, "status": "completed"}


class GoogleCalendarSync:
    def __init__(self, scheduler, connection, settings, clock=lambda: datetime.now(timezone.utc)):
        self.scheduler = scheduler
        self.connection = connection
        self.settings = settings
        self.clock = clock
        self.wake = threading.Event()
        self.closed = threading.Event()
        self.generation = 0
        self.lock = threading.Lock()
        self.thread = threading.Thread(target=self._loop, name="google-calendar-sync", daemon=True)

    def start(self):
        self.thread.start()

    def close(self):
        self.closed.set()
        self.wake.set()
        self.thread.join(timeout=2)

    def refresh(self, *, invalidate=True):
        with self.lock, self.scheduler.lock:
            self.generation += 1
            if invalidate:
                self.scheduler.google.active.clear()
        self.wake.set()

    def _loop(self):
        while not self.closed.is_set():
            self.wake.clear()
            started = time.monotonic()
            delay = 60
            try:
                delay = self.sync()
            except (OSError, RuntimeError, ValueError):
                with self.scheduler.lock:
                    self.scheduler.google.active.clear()
            self.wake.wait(max(0, delay - (time.monotonic() - started)))

    def sync(self):
        with self.lock:
            generation = self.generation
        settings = self.settings()
        selection = settings["googleAgendaSources"]
        delay = settings["googleCalendarSyncSeconds"]
        account = selection["connectionId"]
        calendars = selection["calendarIds"]
        task_time = settings.get("googleTaskReminderTime")
        lists = selection.get("taskListIds", []) if settings.get("googleTaskReminders") else []
        with self.connection.lock:
            if (calendars or lists) and (
                not account
                or not self.connection.status()["connected"]
                or self.connection.connection_id() != account
            ):
                calendars = []
                lists = []
            sources = {calendar: _key(account, calendar) for calendar in calendars}
            task_sources = {task_list: _key(account, "task", task_list) for task_list in lists}
            with self.lock, self.scheduler.lock:
                if generation != self.generation or self.closed.is_set():
                    return delay
                self.scheduler.google.retain([*sources.values(), *task_sources.values()])
            try:
                agenda = self.connection.agenda() if sources or task_sources else None
            except GoogleAgendaError:
                with self.lock, self.scheduler.lock:
                    if generation == self.generation:
                        self.scheduler.google.active.clear()
                return delay
        for identifier, source in sources.items():
            with self.lock:
                if generation != self.generation or self.closed.is_set():
                    break
            now = self.clock()
            try:
                events = agenda.events(
                    identifier, now - timedelta(minutes=1), now + CALENDAR_LOOKAHEAD
                )
                rows = event_reminders(account, source, events, self.clock())
            except (GoogleAgendaError, KeyError, TypeError, ValueError):
                with self.lock, self.scheduler.lock:
                    if generation == self.generation:
                        self.scheduler.google.active.discard(source)
                continue
            with self.lock, self.scheduler.lock:
                if generation != self.generation or self.closed.is_set():
                    break
                self.scheduler.google.replace(source, rows)
        if task_sources:
            delay = min(
                delay, self.sync_tasks(agenda, account, task_sources, task_time, generation)
            )
        return delay

    def sync_tasks(self, agenda, account, sources, task_time, generation):
        now = self.clock()
        today = now.astimezone().date()
        due, expires = _task_reminder_window(today, task_time)
        if now < due:
            return (due - now).total_seconds()
        for task_list, source in sources.items():
            with self.lock:
                if generation != self.generation or self.closed.is_set():
                    break
            try:
                rows = task_reminders(agenda, account, task_list, source, today, due, expires)
            except (GoogleAgendaError, KeyError, TypeError, ValueError):
                with self.lock, self.scheduler.lock:
                    if generation == self.generation:
                        self.scheduler.google.active.discard(source)
                continue
            with self.lock, self.scheduler.lock:
                if generation != self.generation or self.closed.is_set():
                    break
                self.scheduler.google.replace(source, rows)
        return max(0, (expires - self.clock()).total_seconds())
