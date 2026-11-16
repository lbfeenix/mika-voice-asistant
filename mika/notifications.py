"""Persistent received notifications, independent of reminder delivery state."""

from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
import sqlite3


class NotificationHistory:
    def __init__(self, directory):
        self.path = Path(directory) / "notifications.sqlite3"
        with self.connection() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                reminder_id TEXT NOT NULL UNIQUE,
                text TEXT NOT NULL,
                fired_at TEXT NOT NULL,
                read_at TEXT
            )""")

    @contextmanager
    def connection(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        except sqlite3.Error as error:
            raise OSError("Could not access notification history.") from error
        finally:
            db.close()

    def record(self, items):
        if not items:
            return
        now = datetime.now(timezone.utc).isoformat()
        with self.connection() as db:
            db.executemany(
                "INSERT INTO notifications (reminder_id, text, fired_at) "
                "SELECT ?, ?, ? WHERE NOT EXISTS "
                "(SELECT 1 FROM notifications WHERE reminder_id = ?)",
                [(item["id"], item["text"], now, item["id"]) for item in items],
            )

    def summary(self):
        with self.connection() as db:
            row = db.execute("""SELECT COALESCE(MAX(id), 0) AS latest,
                COUNT(*) FILTER (WHERE read_at IS NULL) AS unread FROM notifications""").fetchone()
            return dict(row)

    def browse(self, before=None, limit=20):
        if before is not None and (type(before) is not int or before < 1):
            raise ValueError("Invalid notification cursor.")
        if type(limit) is not int or not 1 <= limit <= 100:
            raise ValueError("Invalid notification page size.")
        with self.connection() as db:
            rows = db.execute(
                "SELECT id, text, fired_at AS firedAt, read_at AS readAt FROM notifications "
                "WHERE (? IS NULL OR id < ?) ORDER BY id DESC LIMIT ?",
                (before, before, limit + 1),
            ).fetchall()
            items = [dict(row) for row in rows[:limit]]
            return {
                "items": items,
                "nextCursor": items[-1]["id"] if len(rows) > limit else None,
                "summary": self.summary(),
            }

    def mark_read(self, identifier):
        if type(identifier) is not int or identifier < 1:
            raise ValueError("Invalid notification ID.")
        with self.connection() as db:
            result = db.execute(
                "UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ?",
                (datetime.now(timezone.utc).isoformat(), identifier),
            )
            if not result.rowcount:
                raise ValueError("The notification was not found.")
        return self.summary()
