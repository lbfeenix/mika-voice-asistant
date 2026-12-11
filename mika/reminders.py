"""Persistent local reminders and a backend-owned due-time scheduler."""

from datetime import datetime, timezone
import secrets
import threading
import time
import uuid

from mika.calendar_reminders import CalendarReminderQueue, GOOGLE_REMINDER_SOURCES
from mika.notifications import NotificationHistory


MAX_REMINDERS = 500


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
    def __init__(self, directory):
        self.lock = threading.RLock()
        self.events = []
        self.notifications = NotificationHistory(directory)
        self.google = CalendarReminderQueue(self.notifications)
        self.google_claims = {}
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
            return events + [
                {"event": "reminder-fired", "reminder": dict(item)}
                for item in (self.due_items() if include_due else [])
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
            now_monotonic = time.monotonic()
            self.google_claims = {
                identifier: claim
                for identifier, claim in self.google_claims.items()
                if claim[1] > now_monotonic
            }
            items.extend(
                item for item in self.google.due(now) if item["id"] not in self.google_claims
            )
            self.notifications.record(items)
            return items

    def claim_google(self, identifier):
        with self.lock:
            item = next(
                (
                    item
                    for item in self.due_items()
                    if item["id"] == identifier and item.get("source") in GOOGLE_REMINDER_SOURCES
                ),
                None,
            )
            if item is None:
                return None
            token = secrets.token_urlsafe(24)
            self.google_claims[identifier] = (token, time.monotonic() + 180, item)
            return {"token": token, "item": item}

    def finish_google(self, identifier, token, played):
        with self.lock:
            claim = self.google_claims.get(identifier)
            if claim is None or token != claim[0]:
                raise ValueError("The Google reminder claim has expired.")
            completed = self.google.acknowledge(claim[2]) if played else None
            del self.google_claims[identifier]
            return completed

    def deliver(self, identifier, sender):
        with self.lock:
            item = next((item for item in self.due_items() if item["id"] == identifier), None)
            if item is None:
                return False
            sender(item)
            if item.get("source") in GOOGLE_REMINDER_SOURCES:
                self.google.acknowledge(item)
            else:
                self.acknowledge(identifier)
            return True

    def close(self):
        """Keep the scheduler lifecycle compatible with the server."""
