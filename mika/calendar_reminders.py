"""Synchronize Google event reminders and keep their local delivery state."""

from datetime import datetime, timedelta, timezone
import hashlib
import json
import threading
import time

from mika.google_agenda import GoogleAgendaError


SYNC_INTERVALS = (30, 60, 300, 600, 1800, 3600)
GOOGLE_SOURCE = "google-calendar"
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


def upcoming_events(agenda, calendars, now, today):
    """Read the selected calendars for display, including entries without reminders."""
    until = now + CALENDAR_LOOKAHEAD
    items = {}
    unavailable = 0
    for calendar in calendars:
        try:
            events = agenda.events(calendar, now - timedelta(days=1), until)
        except GoogleAgendaError:
            unavailable += 1
            continue
        for event in events:
            start = event["start"]
            all_day = not isinstance(start, datetime)
            if (all_day and start < today) or (not all_day and start < now):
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
                        "source": GOOGLE_SOURCE,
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
        with self.connection.lock:
            if calendars and (
                not account
                or not self.connection.status()["connected"]
                or self.connection.connection_id() != account
            ):
                calendars = []
            sources = {calendar: _key(account, calendar) for calendar in calendars}
            with self.lock, self.scheduler.lock:
                if generation != self.generation or self.closed.is_set():
                    return delay
                self.scheduler.google.retain(sources.values())
            try:
                agenda = self.connection.agenda() if sources else None
            except GoogleAgendaError:
                with self.lock, self.scheduler.lock:
                    if generation == self.generation:
                        self.scheduler.google.active.clear()
                return delay
        for calendar, source in sources.items():
            with self.lock:
                if generation != self.generation or self.closed.is_set():
                    break
            now = self.clock()
            try:
                events = agenda.events(
                    calendar, now - timedelta(minutes=1), now + CALENDAR_LOOKAHEAD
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
        return delay
