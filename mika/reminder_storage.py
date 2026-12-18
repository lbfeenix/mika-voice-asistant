"""Shared reminder schema and one-time migration into the main database."""

import json
from pathlib import Path
import sqlite3


def ensure_source(db, item):
    """Keep a historical source when the original reminder is no longer available."""
    db.execute(
        "INSERT OR IGNORE INTO reminders (id, text, due_at, status, created_at, deleted) "
        "VALUES (?, ?, ?, ?, ?, 1)",
        (
            item["id"],
            item["text"],
            item.get("dueAt"),
            item.get("status", "unknown"),
            item.get("createdAt"),
        ),
    )


def initialize(db, directory):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS reminders (
            id TEXT PRIMARY KEY, text TEXT NOT NULL, due_at TEXT,
            status TEXT NOT NULL, created_at TEXT, deleted INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reminder_id TEXT NOT NULL UNIQUE REFERENCES reminders(id) ON DELETE RESTRICT,
            text TEXT NOT NULL, fired_at TEXT NOT NULL, read_at TEXT);
        CREATE TABLE IF NOT EXISTS google_event_reminders (
            source TEXT NOT NULL, id TEXT NOT NULL, occurrence TEXT NOT NULL, text TEXT NOT NULL,
            due_at TEXT NOT NULL, expires_at TEXT NOT NULL, PRIMARY KEY (source, id));
    """)
    db.execute("BEGIN IMMEDIATE")
    if db.execute("SELECT 1 FROM metadata WHERE key='reminder_storage_migrated'").fetchone():
        return

    directory = Path(directory)
    legacy_reminders = directory / "reminders.json"
    if legacy_reminders.exists():
        from mika.reminders import validate

        items = json.loads(legacy_reminders.read_text(encoding="utf-8"))
        validate(items)
        db.executemany(
            "INSERT OR IGNORE INTO reminders (id, text, due_at, status, created_at) "
            "VALUES (?, ?, ?, ?, ?)",
            [(i["id"], i["text"], i["dueAt"], i["status"], i["createdAt"]) for i in items],
        )

    legacy_notifications = directory / "notifications.sqlite3"
    if legacy_notifications.exists():
        source = sqlite3.connect(legacy_notifications.resolve().as_uri() + "?mode=ro", uri=True)
        source.row_factory = sqlite3.Row
        try:
            rows = source.execute("SELECT * FROM notifications ORDER BY id").fetchall()
        finally:
            source.close()
        for row in rows:
            ensure_source(db, {"id": row["reminder_id"], "text": row["text"]})
            db.execute(
                "INSERT INTO notifications (id, reminder_id, text, fired_at, read_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (row["id"], row["reminder_id"], row["text"], row["fired_at"], row["read_at"]),
            )
    db.execute("INSERT INTO metadata VALUES ('reminder_storage_migrated', '1')")
