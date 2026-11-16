"""Received notification history survives delivery, deletion and restarts."""

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.notifications import NotificationHistory
from mika.reminders import ReminderScheduler


class NotificationTests(unittest.TestCase):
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
