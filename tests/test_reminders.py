"""Reminder delivery survives polling and server restarts until acknowledged."""

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
import unittest

from mika.reminders import ReminderScheduler


class ReminderTests(unittest.TestCase):
    def test_delivery_is_persistent_and_acknowledgement_is_idempotent(self):
        with tempfile.TemporaryDirectory() as directory:
            now = datetime.now(timezone.utc)
            item = dict(
                id="due",
                text="Test reminder",
                status="pending",
                dueAt=(now - timedelta(minutes=1)).isoformat(),
                createdAt=now.isoformat(),
            )
            path = Path(directory) / "reminders.json"
            path.write_text(json.dumps([item]), encoding="utf-8")
            scheduler = ReminderScheduler(directory)
            self.assertEqual(scheduler.drain_events(), scheduler.drain_events())
            self.assertEqual(scheduler.list()[0]["status"], "pending")
            scheduler.close()
            scheduler = ReminderScheduler(directory)
            self.assertEqual(scheduler.drain_events()[0]["reminder"]["id"], "due")
            self.assertEqual(scheduler.acknowledge("due")["status"], "completed")
            self.assertEqual(scheduler.acknowledge("due")["status"], "completed")
            self.assertEqual(ReminderScheduler(directory).drain_events(), [])
            future = scheduler.create(
                "Future", (now + timedelta(hours=1)).isoformat(), notify=False
            )
            with self.assertRaises(ValueError):
                scheduler.acknowledge(future["id"])


if __name__ == "__main__":
    unittest.main()
