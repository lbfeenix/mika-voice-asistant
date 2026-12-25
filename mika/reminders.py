"""Persistent local reminders and a backend-owned due-time scheduler."""

from datetime import datetime, timezone
import secrets
import threading
import time

from mika.calendar_reminders import CalendarReminderQueue, GOOGLE_REMINDER_SOURCES
from mika.notifications import NotificationHistory
from mika.schedules import Schedules, SOURCE as SCHEDULE_SOURCE


MAX_REMINDERS = 500
VOICE_PRIORITY_SECONDS = 5
VOICE_CLAIM_SECONDS = 180


def validate(items):
    if not isinstance(items, list) or len(items) > MAX_REMINDERS:
        raise ValueError("Reminders must be a list of at most 500 items.")
    identifiers = set()
    for item in items:
        if not isinstance(item, dict) or set(item) != {
            "id",
            "text",
            "dueAt",
            "status",
            "createdAt",
        }:
            raise ValueError("Invalid reminder fields.")
        if (
            not isinstance(item["id"], str)
            or not item["id"]
            or len(item["id"]) > 80
            or item["id"] in identifiers
        ):
            raise ValueError("Reminder IDs must be unique.")
        identifiers.add(item["id"])
        if (
            not isinstance(item["text"], str)
            or not item["text"].strip()
            or len(item["text"]) > 1000
            or any(ord(c) < 32 for c in item["text"])
        ):
            raise ValueError("Reminder text must contain 1 to 1,000 characters.")
        if item["status"] not in ("pending", "completed", "cancelled"):
            raise ValueError("Invalid reminder status.")
        for key in ("dueAt", "createdAt"):
            value = item[key]
            if not isinstance(value, str):
                raise ValueError("Reminder times must be ISO timestamps.")
            try:
                parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            except ValueError:
                raise ValueError("Reminder times must be ISO timestamps.") from None
            if parsed.tzinfo is None:
                raise ValueError("Reminder times must include a timezone.")


class ReminderScheduler:
    def __init__(self, directory, clock=time.monotonic):
        self.lock = threading.RLock()
        self.clock = clock
        self.events = []
        self.notifications = NotificationHistory(directory)
        self.google = CalendarReminderQueue(self.notifications)
        self.schedules = Schedules(self.notifications)
        self.voice_claim = None
        self.voice_priority = {}
        self.voice_failed = set()

    def list(self):
        """Reminder-tool view of the shared schedule collection."""
        items = []
        for schedule in self.schedules.list():
            if schedule["kind"] != "reminder":
                continue
            status = "cancelled"
            if schedule["enabled"] or (
                schedule["lastState"] == "complete"
                and not schedule["lastDelivered"]
                and not schedule["next_due"]
            ):
                status = "pending"
            elif (
                schedule["lastState"] == "complete"
                and schedule["lastDelivered"]
                and not schedule["next_due"]
            ):
                status = "completed"
            items.append(
                {
                    "id": schedule["id"],
                    "text": schedule["prompt"] or schedule["title"],
                    "dueAt": schedule["next_due"] or schedule["lastDue"],
                    "createdAt": schedule["created_at"],
                    "status": status,
                }
            )
        return items

    def save_schedule(self, body, now, notify=True):
        with self.lock:
            identifier = self.schedules.save(body, now)
            if notify and not body.get("id") and body["kind"] == "reminder":
                item = next(entry for entry in self.list() if entry["id"] == identifier)
                self.events.append({"event": "reminder-created", "reminder": item})
            return identifier

    def delete_schedule(self, identifier):
        with self.lock:
            if any(item["id"] == identifier for item in self.list()):
                self.delete(identifier)
            else:
                self.schedules.delete(identifier)

    def create(self, text, due_at, notify=True):
        if not isinstance(text, str) or not isinstance(due_at, str):
            raise ValueError("Reminder text and due time are required.")
        try:
            parsed_due = datetime.fromisoformat(due_at.replace("Z", "+00:00"))
        except ValueError:
            raise ValueError("Reminder due time must be an ISO timestamp.") from None
        now = datetime.now(timezone.utc)
        if parsed_due.tzinfo is None or parsed_due <= now or parsed_due.year > 2100:
            raise ValueError("Reminder due time must be in the future and before 2101.")
        if not text.strip() or len(text) > 1000 or any(ord(char) < 32 for char in text):
            raise ValueError("Reminder text must contain 1 to 1,000 characters.")
        due = parsed_due.astimezone(timezone.utc)
        with self.lock:
            identifier = self.save_schedule(
                {
                    "title": text.strip()[:120],
                    "prompt": text.strip(),
                    "anchor": due.replace(tzinfo=None).isoformat(),
                    "zone": "UTC",
                    "repeat": "once",
                    "kind": "reminder",
                    "historyDays": 0,
                    "webSearch": False,
                },
                now,
                notify=notify,
            )
            return next(entry for entry in self.list() if entry["id"] == identifier)

    def delete(self, identifier, notify=True):
        with self.lock:
            item = next((entry for entry in self.list() if entry["id"] == identifier), None)
            if item is None:
                raise ValueError("The reminder was not found.")
            self.schedules.delete(identifier)
            if self.voice_claim is not None and (
                self.voice_claim[2]["id"] == identifier
                or self.voice_claim[2].get("scheduleId") == identifier
            ):
                self.voice_claim = None
            if notify and item["status"] == "pending":
                self.events.append({"event": "reminder-cancelled", "reminder": dict(item)})
            return item

    def acknowledge(self, identifier):
        with self.lock:
            item = next((entry for entry in self.list() if entry["id"] == identifier), None)
            if item is None:
                raise ValueError("The reminder was not found.")
            if item["status"] == "completed":
                return item
            due = next((entry for entry in self.due_items() if entry["id"] == identifier), None)
            if due is None:
                raise ValueError("The reminder is not due.")
            self.schedules.acknowledge(due)
            return {**item, "status": "completed"}

    def drain_events(self, include_due=True):
        with self.lock:
            events, self.events = self.events, []
            due = self.due_items() if include_due else []
            if self.voice_claim is not None:
                return events
            return events + [
                {"event": "reminder-fired", "reminder": dict(item)}
                for item in due
                if item["id"] not in self.voice_failed
            ]

    def due_items(self):
        with self.lock:
            now = datetime.now(timezone.utc)
            self.schedules.materialize_reminders(now)
            items = self.google.due(now)
            items.extend(self.schedules.due())
            self.notifications.record(items)
            identifiers = {item["id"] for item in items}
            self.voice_failed.intersection_update(identifiers)
            self.voice_priority = {
                identifier: deadline
                for identifier, deadline in self.voice_priority.items()
                if identifier in identifiers
            }
            if self.voice_claim is not None:
                _, deadline, claimed = self.voice_claim
                if deadline > self.clock():
                    return [item for item in items if item["id"] != claimed["id"]]
                self.voice_claim = None
            return items

    def claim_voice(self, identifier):
        with self.lock:
            items = self.due_items()
            if self.voice_claim is not None or identifier in self.voice_failed:
                return None
            item = next((item for item in items if item["id"] == identifier), None)
            if item is None:
                return None
            token = secrets.token_urlsafe(24)
            self.voice_claim = (token, self.clock() + VOICE_CLAIM_SECONDS, item)
            return {"token": token, "item": item}

    def finish_voice(self, identifier, token, played, native_fallback=False):
        with self.lock:
            claim = self.voice_claim
            if claim is None or token != claim[0] or identifier != claim[2]["id"]:
                raise ValueError("The reminder playback claim has expired.")
            completed = self._complete(claim[2]) if played else None
            if not played and native_fallback:
                self.voice_failed.add(identifier)
            self.voice_claim = None
            return completed

    def _complete(self, item):
        if item.get("source") == SCHEDULE_SOURCE:
            return self.schedules.acknowledge(item)
        if item.get("source") in GOOGLE_REMINDER_SOURCES:
            return self.google.acknowledge(item)
        return self.acknowledge(item["id"])

    def deliver(self, identifier, sender, prefer_voice=False):
        with self.lock:
            item = next((item for item in self.due_items() if item["id"] == identifier), None)
            if item is None:
                return False
            if prefer_voice and identifier not in self.voice_failed:
                # Give an open page time to claim playback, including between queued reminders.
                now = self.clock()
                if self.voice_claim is not None:
                    self.voice_priority[identifier] = now + VOICE_PRIORITY_SECONDS
                    return False
                deadline = self.voice_priority.setdefault(identifier, now + VOICE_PRIORITY_SECONDS)
                if now < deadline:
                    return False
            sender(item)
            self._complete(item)
            return True

    def close(self):
        """Keep the scheduler lifecycle compatible with the server."""
