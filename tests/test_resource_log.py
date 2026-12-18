"""Resource event files survive restarts and keep bounded, valid JSON records."""

from datetime import datetime
import json
from pathlib import Path
import tempfile
import unittest

from mika.resource_log import ResourceLog


class ResourceLogTests(unittest.TestCase):
    def setUp(self):
        directory = Path(__file__).resolve().parents[1] / "logs"
        directory.mkdir(exist_ok=True)
        self.directory = tempfile.TemporaryDirectory(prefix="resource-log-test-", dir=directory)
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "nested" / "resource-saving.jsonl"

    def test_append_after_restart_with_timezone_and_distinct_sessions(self):
        for event in ("monitor_started", "saving_started"):
            writer = ResourceLog(self.path)
            try:
                writer({"event": event, "reason": "memory"})
            finally:
                writer.close()
        rows = [json.loads(line) for line in self.path.read_text(encoding="utf-8").splitlines()]
        self.assertEqual([row["event"] for row in rows], ["monitor_started", "saving_started"])
        self.assertNotEqual(rows[0]["session"], rows[1]["session"])
        self.assertIsNotNone(datetime.fromisoformat(rows[0]["timestamp"]).utcoffset())
        self.assertGreater(rows[0]["pid"], 0)

    def test_rotation_keeps_three_backups_and_valid_json(self):
        writer = ResourceLog(self.path)
        try:
            writer({"event": "monitor_started"})
            writer.handler.maxBytes = 300
            for index in range(8):
                writer({"event": "saving_started", "index": index})
        finally:
            writer.close()
        files = list(self.path.parent.glob("resource-saving.jsonl*"))
        self.assertEqual(len(files), 4)
        for path in files:
            for line in path.read_text(encoding="utf-8").splitlines():
                self.assertIn("event", json.loads(line))
