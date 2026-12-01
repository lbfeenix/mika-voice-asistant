"""Received notification history survives delivery, deletion and restarts."""

from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
import sqlite3
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.notifications import NotificationHistory
from mika.reminders import ReminderScheduler
from mika.file_storage import restore_backup
from mika.storage import Store


class NotificationTests(unittest.TestCase):
    def test_codex_limits_are_unread_without_a_browser_and_survive_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            store.patch_settings({"uiLanguage": "cs"})
            scheduler = ReminderScheduler(directory)
            reset = int(time.time()) + 3600
            payload = {
                "rateLimits": {
                    "primary": {"usedPercent": 91, "resetsAt": reset, "windowDurationMins": 300},
                    "secondary": {
                        "usedPercent": 81.5,
                        "resetsAt": reset + 604800,
                        "windowDurationMins": 10080,
                    },
                }
            }
            with (
                patch.object(server, "ROOT", Path(__file__).resolve().parents[1]),
                patch.object(server, "data_store", return_value=store),
                patch.object(server, "reminder_scheduler", return_value=scheduler),
            ):
                monitor = server.CodexLimitMonitor(
                    directory, record_alerts=server.record_codex_limit_notifications
                )
                monitor.enabled = True
                monitor.account = "test-account"
                with patch.object(monitor.ledger.path.__class__, "replace", side_effect=OSError):
                    with self.assertRaises(OSError):
                        monitor._accept(payload)
                self.assertEqual(monitor.snapshot()["events"], [])
                self.assertEqual(scheduler.notifications.summary(), {"latest": 2, "unread": 2})

                monitor._accept(payload)
                self.assertEqual(len(monitor.snapshot()["events"]), 2)
                monitor._accept(payload)
                self.assertEqual(monitor.snapshot()["events"], [])

            restarted = ReminderScheduler(directory)
            self.assertEqual(restarted.list(), [])
            items = restarted.notifications.browse()["items"]
            self.assertEqual(
                [item["text"] for item in items],
                [
                    "Codex · Týdenní limit · Zbývá: 18,5 %",
                    "Codex · Pětihodinový limit · Zbývá: 9 %",
                ],
            )
            self.assertTrue(all(item["readAt"] is None for item in items))

    def test_legacy_migration_preserves_ids_read_state_and_source_links(self):
        with tempfile.TemporaryDirectory() as directory:
            now = datetime.now(timezone.utc).isoformat()
            reminder = dict(id="due", text="Original", dueAt=now, createdAt=now, status="completed")
            Path(directory, "reminders.json").write_text(json.dumps([reminder]), encoding="utf-8")
            with closing(sqlite3.connect(Path(directory, "notifications.sqlite3"))) as db, db:
                db.execute(
                    "CREATE TABLE notifications (id INTEGER PRIMARY KEY, reminder_id TEXT, "
                    "text TEXT, fired_at TEXT, read_at TEXT)"
                )
                db.executemany(
                    "INSERT INTO notifications VALUES (?, ?, ?, ?, ?)",
                    [
                        (4, "due", "Original", now, now),
                        (9, "removed", "Deleted source", now, None),
                    ],
                )
            store = Store(directory)
            scheduler = ReminderScheduler(directory)
            self.assertEqual(scheduler.list(), [reminder])
            self.assertEqual(scheduler.notifications.summary(), {"latest": 9, "unread": 1})
            self.assertEqual(scheduler.notifications.browse()["items"][1]["readAt"], now)
            with tempfile.TemporaryDirectory() as restored:
                name = next(Path(directory, "backups").glob("*.zip")).name
                restore_backup(store.directory / "backups", name, restored)
                restored_scheduler = ReminderScheduler(restored)
                self.assertEqual(restored_scheduler.list(), [reminder])
                self.assertEqual(
                    restored_scheduler.notifications.browse(), scheduler.notifications.browse()
                )
            scheduler.delete("due")
            scheduler.notifications.mark_read(9)
            restarted = ReminderScheduler(directory)
            self.assertEqual(restarted.list(), [])
            self.assertEqual(restarted.notifications.summary(), {"latest": 9, "unread": 0})
            with restarted.notifications.connection() as db:
                self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(
                    db.execute("SELECT COUNT(*) FROM reminders WHERE deleted=1").fetchone()[0], 2
                )
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute("DELETE FROM reminders WHERE id='due'")
            self.assertEqual(restarted.notifications.browse()["items"][0]["reminderId"], "removed")

    def test_failed_migration_rolls_back_and_can_be_retried(self):
        with tempfile.TemporaryDirectory() as directory:
            now = datetime.now(timezone.utc).isoformat()
            reminder = dict(id="due", text="Original", dueAt=now, createdAt=now, status="pending")
            Path(directory, "reminders.json").write_text(json.dumps([reminder]), encoding="utf-8")
            legacy = Path(directory, "notifications.sqlite3")
            legacy.write_bytes(b"Invalid database")
            with self.assertRaises(OSError):
                ReminderScheduler(directory)
            with closing(sqlite3.connect(Path(directory, "conversations.sqlite3"))) as db, db:
                self.assertEqual(db.execute("SELECT COUNT(*) FROM reminders").fetchone()[0], 0)
                self.assertIsNone(
                    db.execute(
                        "SELECT 1 FROM metadata WHERE key='reminder_storage_migrated'"
                    ).fetchone()
                )
            legacy.unlink()
            self.assertEqual(ReminderScheduler(directory).list(), [reminder])

    def test_backup_restores_reminders_history_and_read_state(self):
        with tempfile.TemporaryDirectory() as directory, tempfile.TemporaryDirectory() as restored:
            now = datetime.now(timezone.utc)
            due = dict(
                id="due",
                text="Original",
                dueAt=(now - timedelta(minutes=1)).isoformat(),
                createdAt=now.isoformat(),
                status="pending",
            )
            Path(directory, "reminders.json").write_text(json.dumps([due]), encoding="utf-8")
            # Store initialization must migrate before its first automatic backup.
            store = Store(directory)
            scheduler = ReminderScheduler(directory)
            scheduler.deliver("due", lambda reminder: None)
            scheduler.notifications.mark_read(1)
            scheduler.delete("due")
            future = scheduler.create("Future", (now + timedelta(days=1)).isoformat())
            name = store.backup()
            restore_backup(Path(directory, "backups"), name, restored)
            restored_store = Store(restored)
            restored_scheduler = ReminderScheduler(restored)
            self.assertEqual(restored_scheduler.list(), [future])
            self.assertEqual(
                restored_scheduler.notifications.browse(), scheduler.notifications.browse()
            )
            with restored_store.connection() as db:
                source = db.execute(
                    "SELECT status, deleted FROM reminders WHERE id='due'"
                ).fetchone()
                self.assertEqual(tuple(source), ("completed", 1))
                self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
            self.assertFalse(Path(restored, "notifications.sqlite3").exists())
            self.assertFalse(Path(restored, "reminders.json").exists())

    def test_read_changes_wake_notification_updates(self):
        with tempfile.TemporaryDirectory() as directory:
            scheduler = ReminderScheduler(directory)
            scheduler.notifications.record([{"id": "one", "text": "Reminder"}])
            with (
                patch.object(server, "native_reminders_enabled", return_value=False),
                patch.object(
                    scheduler.notifications,
                    "summary",
                    side_effect=[{"latest": 1, "unread": 1}, {"latest": 1, "unread": 0}],
                ),
            ):
                result = server.wait_reminder_events(scheduler, timeout=1)
            self.assertEqual(result["notifications"], {"latest": 1, "unread": 0})
            self.assertEqual(result["events"], [])

    def test_reading_does_not_acknowledge_or_repeat_failed_native_delivery(self):
        with tempfile.TemporaryDirectory() as directory:
            now = datetime.now(timezone.utc)
            item = {
                "id": "due",
                "text": "Take a break",
                "status": "pending",
                "dueAt": (now - timedelta(minutes=1)).isoformat(),
                "createdAt": now.isoformat(),
            }
            Path(directory, "reminders.json").write_text(json.dumps([item]), encoding="utf-8")
            scheduler = ReminderScheduler(directory)

            def fail(reminder):
                raise OSError("Delivery failed.")

            with self.assertRaises(OSError):
                scheduler.deliver("due", fail)
            scheduler.notifications.mark_read(1)
            self.assertEqual(scheduler.list()[0]["status"], "pending")
            self.assertTrue(scheduler.deliver("due", lambda reminder: None))
            self.assertEqual(scheduler.notifications.summary(), {"latest": 1, "unread": 0})
            self.assertEqual(scheduler.list()[0]["status"], "completed")

    def test_delivery_retries_and_deletion_preserve_independent_read_state(self):
        with tempfile.TemporaryDirectory() as directory:
            now = datetime.now(timezone.utc)
            item = {
                "id": "due",
                "text": "Call the dentist",
                "status": "pending",
                "dueAt": (now - timedelta(minutes=1)).isoformat(),
                "createdAt": now.isoformat(),
            }
            Path(directory, "reminders.json").write_text(json.dumps([item]), encoding="utf-8")
            scheduler = ReminderScheduler(directory)
            scheduler.drain_events()
            scheduler.drain_events()
            scheduler.deliver("due", lambda reminder: None)
            history = scheduler.notifications
            self.assertEqual(history.summary(), {"latest": 1, "unread": 1})
            scheduler.delete("due")
            scheduler = ReminderScheduler(directory)
            self.assertEqual(scheduler.notifications.browse()["items"][0]["text"], item["text"])
            self.assertEqual(scheduler.notifications.mark_read(1)["unread"], 0)
            read_at = scheduler.notifications.browse()["items"][0]["readAt"]
            scheduler.notifications.mark_read(1)
            self.assertEqual(NotificationHistory(directory).browse()["items"][0]["readAt"], read_at)
            self.assertEqual(scheduler.list(), [])

    def test_cursor_pagination_during_new_arrivals(self):
        with tempfile.TemporaryDirectory() as directory:
            history = NotificationHistory(directory)
            history.record([{"id": str(index), "text": str(index)} for index in range(45)])
            first = history.browse()
            history.record([{"id": "new", "text": "New arrival"}])
            second = history.browse(first["nextCursor"])
            third = history.browse(second["nextCursor"])
            identifiers = [item["id"] for page in (first, second, third) for item in page["items"]]
            self.assertEqual(identifiers, list(range(45, 0, -1)))
            self.assertIsNone(third["nextCursor"])
            self.assertEqual(history.summary()["unread"], 46)
            with self.assertRaises(ValueError):
                history.mark_read(True)
            with self.assertRaises(ValueError):
                history.mark_read(1000)
            with self.assertRaises(ValueError):
                history.browse(-1)

    def test_http_read_requires_token_and_does_not_complete_delivery(self):
        with tempfile.TemporaryDirectory() as directory:
            scheduler = ReminderScheduler(directory)
            scheduler.notifications.record([{"id": "one", "text": "<b>Reminder</b>"}])
            http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{http.server_port}/api/notifications"
            try:
                with patch.object(server, "REMINDERS", scheduler):
                    with urlopen(base) as response:
                        page = json.load(response)
                    self.assertEqual(page["summary"]["unread"], 1)
                    request = Request(
                        base,
                        data=json.dumps({"action": "read", "id": 1}).encode(),
                        headers={"Content-Type": "application/json"},
                    )
                    with self.assertRaises(HTTPError) as error:
                        urlopen(request)
                    self.assertEqual(error.exception.code, 403)
                    request.add_header("X-Local-Token", page["csrf"])
                    with urlopen(request) as response:
                        self.assertEqual(json.load(response)["summary"]["unread"], 0)
                    self.assertEqual(scheduler.list(), [])
                    with self.assertRaises(HTTPError) as error:
                        urlopen(base + "?before=invalid")
                    self.assertEqual(error.exception.code, 400)
            finally:
                http.shutdown()
                http.server_close()


if __name__ == "__main__":
    unittest.main()
