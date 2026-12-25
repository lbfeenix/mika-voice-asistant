"""Shared reminder schema and one-time migration into the main database."""

from datetime import datetime, timezone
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
        CREATE TABLE IF NOT EXISTS schedules (
            id TEXT PRIMARY KEY, title TEXT NOT NULL, prompt TEXT NOT NULL, anchor TEXT NOT NULL,
            zone TEXT NOT NULL, repeat TEXT NOT NULL, kind TEXT NOT NULL, historyDays INTEGER NOT NULL,
            webSearch INTEGER NOT NULL, next_due TEXT, enabled INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT '');
        CREATE TABLE IF NOT EXISTS scheduled_runs (
            id TEXT PRIMARY KEY, schedule_id TEXT NOT NULL, due_at TEXT NOT NULL,
            state TEXT NOT NULL, title TEXT NOT NULL, result TEXT NOT NULL DEFAULT '',
            delivered INTEGER NOT NULL DEFAULT 0, started_at TEXT);
        CREATE INDEX IF NOT EXISTS scheduled_runs_schedule ON scheduled_runs(schedule_id, due_at);
        CREATE TABLE IF NOT EXISTS google_event_reminders (
            source TEXT NOT NULL, id TEXT NOT NULL, occurrence TEXT NOT NULL, text TEXT NOT NULL,
            due_at TEXT NOT NULL, expires_at TEXT NOT NULL, PRIMARY KEY (source, id));
    """)
    db.execute("BEGIN IMMEDIATE")
    if db.execute("SELECT 1 FROM metadata WHERE key='reminder_storage_migrated'").fetchone():
        migrate_schedules(db)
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
    migrate_schedules(db)


def migrate_schedules(db):
    """Convert existing local reminders into one-time schedules, retaining notification IDs."""
    if "started_at" not in {row["name"] for row in db.execute("PRAGMA table_info(scheduled_runs)")}:
        db.execute("ALTER TABLE scheduled_runs ADD COLUMN started_at TEXT")
    if "created_at" not in {row["name"] for row in db.execute("PRAGMA table_info(schedules)")}:
        db.execute("ALTER TABLE schedules ADD COLUMN created_at TEXT NOT NULL DEFAULT ''")
    now = datetime.now(timezone.utc).isoformat()
    db.execute("UPDATE schedules SET created_at=? WHERE created_at=''", (now,))
    if db.execute("SELECT 1 FROM metadata WHERE key='local_reminders_scheduled'").fetchone():
        return
    for row in db.execute("SELECT * FROM reminders WHERE deleted=0").fetchall():
        due = datetime.fromisoformat(row["due_at"]).astimezone(timezone.utc)
        stamp = due.isoformat()
        pending = row["status"] == "pending"
        db.execute(
            """INSERT INTO schedules (id,title,prompt,anchor,zone,repeat,kind,historyDays,
            webSearch,next_due,enabled,created_at) VALUES (?,?,?,?,'UTC','once','reminder',0,0,?,?,?)""",
            (
                row["id"],
                row["text"][:120],
                row["text"],
                due.replace(tzinfo=None).isoformat(),
                stamp if pending else None,
                pending,
                row["created_at"],
            ),
        )
        if not pending:
            db.execute(
                """INSERT INTO scheduled_runs (id,schedule_id,due_at,state,title,result,delivered)
                VALUES (?,?,?,?,?,?,1)""",
                (
                    row["id"],
                    row["id"],
                    stamp,
                    "complete" if row["status"] == "completed" else "cancelled",
                    row["text"][:120],
                    row["text"],
                ),
            )
    db.execute("UPDATE reminders SET deleted=1 WHERE deleted=0")
    db.execute("INSERT INTO metadata VALUES ('local_reminders_scheduled','1')")
