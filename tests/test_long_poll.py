"""Long polling waits for changes without repeating unchanged chat history."""

import json
import threading
import time
import unittest
from unittest.mock import Mock, patch
from urllib.request import urlopen

from mika import server


class ChatUpdates(unittest.TestCase):
    def test_resource_changes_wake_the_existing_event_request(self):
        scheduler = Mock()
        scheduler.drain_events.return_value = []
        policy = Mock()
        policy.status.side_effect = [
            {"active": False, "released": False, "metrics": {"cpu": 1}},
            {"active": False, "released": False, "metrics": {"cpu": 2}},
            {"active": True, "released": False},
        ]
        with patch.object(server, "RESOURCES", policy), patch.object(server.time, "sleep") as sleep:
            result = server.wait_reminder_events(scheduler, timeout=1)
        sleep.assert_called_once()
        self.assertTrue(result["resources"]["active"])
        self.assertNotIn("metrics", result["resources"])
        self.assertEqual(result["events"], [])

    def test_silent_reminder_changes_wake_the_wait(self):
        scheduler = Mock()
        scheduler.list.side_effect = [[], [{"id": "new"}]]
        scheduler.drain_events.return_value = []
        self.assertEqual(server.wait_reminder_events(scheduler)["items"], [{"id": "new"}])

    def test_reminder_wait_includes_list_and_preserves_delivery(self):
        scheduler = Mock()
        scheduler.drain_events.side_effect = [[], [{"event": "reminder-fired"}]]
        scheduler.list.return_value = [{"id": "due"}]
        result = server.wait_reminder_events(scheduler, timeout=1)
        self.assertEqual(result["events"], [{"event": "reminder-fired"}])
        self.assertEqual(result["items"], [{"id": "due"}])
        scheduler.acknowledge.assert_not_called()

    def test_empty_reminder_wait_expires(self):
        scheduler = Mock()
        scheduler.drain_events.return_value = []
        scheduler.list.return_value = []
        started = time.monotonic()
        result = server.wait_reminder_events(scheduler, timeout=0.03)
        self.assertGreaterEqual(time.monotonic() - started, 0.03)
        self.assertEqual(result["events"], [])

    def test_timeout_omits_unchanged_history(self):
        with patch.object(server, "chat_updates", return_value=("{}", "same")):
            started = time.monotonic()
            result = server.wait_chat_updates("same", timeout=0.03)
        self.assertGreaterEqual(time.monotonic() - started, 0.03)
        self.assertEqual(result, {"revision": "same"})

    def test_http_wait_wakes_on_change_and_other_requests_still_work(self):
        state = ['{"chat":{"text":"first"},"auth":{}}', "first"]
        sampled = threading.Event()

        def snapshot():
            sampled.set()
            return tuple(state)

        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{http.server_port}"
        replies = []

        def request_update():
            with urlopen(base + "/api/chat/updates?revision=first", timeout=3) as response:
                replies.append(json.load(response))

        try:
            with patch.object(server, "chat_updates", side_effect=snapshot):
                worker = threading.Thread(target=request_update)
                worker.start()
                self.assertTrue(sampled.wait(1))
                self.assertEqual(replies, [])
                with urlopen(base + "/api/status", timeout=1) as response:
                    self.assertEqual(response.status, 200)
                state[:] = ['{"chat":{"text":"second"},"auth":{"connected":true}}', "second"]
                worker.join(2)
                self.assertFalse(worker.is_alive())
                self.assertEqual(replies[0]["chat"]["text"], "second")
                self.assertTrue(replies[0]["auth"]["connected"])
                self.assertEqual(replies[0]["revision"], "second")
        finally:
            http.shutdown()
            http.server_close()

    def test_initial_snapshot_returns_without_waiting(self):
        with patch.object(server, "chat_updates", return_value=('{"chat":{"history":[]}}', "new")):
            self.assertEqual(
                server.wait_chat_updates(""), {"chat": {"history": []}, "revision": "new"}
            )


if __name__ == "__main__":
    unittest.main()
