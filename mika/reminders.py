"""Persistent local reminders and a backend-owned due-time scheduler."""

from datetime import datetime, timezone
import secrets
import threading
import time
import uuid

from mika.calendar_reminders import CalendarReminderQueue, GOOGLE_REMINDER_SOURCES
from mika.notifications import NotificationHistory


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
        self.voice_claim = None
        self.voice_priority = {}
        self.voice_failed = set()
        with self.notifications.connection() as db:
            self.items = [
                dict(row)
                for row in db.execute(
                    "SELECT id, text, due_at AS dueAt, status, created_at AS createdAt "
                    "FROM reminders WHERE deleted=0 ORDER BY rowid"
                )
            ]
        validate(self.items)

    def list(self):
        with self.lock:
            return [dict(item) for item in self.items]

    def _save(self, items):
        validate(items)
        with self.notifications.connection() as db:
            db.execute("UPDATE reminders SET deleted=1 WHERE deleted=0")
            db.executemany(
                "INSERT INTO reminders (id, text, due_at, status, created_at, deleted) "
                "VALUES (?, ?, ?, ?, ?, 0) ON CONFLICT(id) DO UPDATE SET "
                "text=excluded.text, due_at=excluded.due_at, status=excluded.status, "
                "created_at=excluded.created_at, deleted=0",
                [(i["id"], i["text"], i["dueAt"], i["status"], i["createdAt"]) for i in items],
            )
        self.items = items

    def create(self, text, due_at, notify=True):
        if not isinstance(text, str) or not isinstance(due_at, str):
            raise ValueError("Reminder text and due time are required.")
        try:
            parsed_due = datetime.fromisoformat(due_at.replace("Z", "+00:00"))
        except ValueError:
            raise ValueError("Reminder due time must be an ISO timestamp.") from None
        if (
            parsed_due.tzinfo is None
            or parsed_due <= datetime.now(timezone.utc)
            or parsed_due.year > 2100
        ):
            raise ValueError("Reminder due time must be in the future and before 2101.")
        if not text.strip() or len(text) > 1000:
            raise ValueError("Reminder text must contain 1 to 1,000 characters.")
        item = {
            "id": uuid.uuid4().hex,
            "text": text.strip(),
            "dueAt": due_at,
            "status": "pending",
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        with self.lock:
            self._save([*self.items, item])
            if notify:
                self.events.append({"event": "reminder-created", "reminder": dict(item)})
        return dict(item)

    def delete(self, identifier, notify=True):
        with self.lock:
            item = next((entry for entry in self.items if entry["id"] == identifier), None)
            if item is None:
                raise ValueError("The reminder was not found.")
            self._save([entry for entry in self.items if entry["id"] != identifier])
            if self.voice_claim is not None and self.voice_claim[2]["id"] == identifier:
                self.voice_claim = None
            if notify and item["status"] == "pending":
                self.events.append({"event": "reminder-cancelled", "reminder": dict(item)})
        return dict(item)

    def acknowledge(self, identifier):
        with self.lock:
            item = next((entry for entry in self.items if entry["id"] == identifier), None)
            if item is None:
                raise ValueError("The reminder was not found.")
            if item["status"] == "completed":
                return dict(item)
            if item["status"] != "pending" or datetime.fromisoformat(
                item["dueAt"].replace("Z", "+00:00")
            ) > datetime.now(timezone.utc):
                raise ValueError("The reminder is not due.")
            completed = {**item, "status": "completed"}
            self._save([completed if entry["id"] == identifier else entry for entry in self.items])
            return dict(completed)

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
            items = [
                dict(item)
                for item in self.items
                if item["status"] == "pending"
                and datetime.fromisoformat(item["dueAt"].replace("Z", "+00:00")) <= now
            ]
            items.extend(self.google.due(now))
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
