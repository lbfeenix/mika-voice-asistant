"""HTTP confirmation, CSRF and active-context refresh for bulk history operations."""

import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server


class TopicHttp(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        store = server.Store(Path(directory.name))
        self.store = store
        for name, value in [("DATA", store), ("TOPICS", None), ("AUTH", Mock(catalog=[]))]:
            replacement = patch.object(server, name, value)
            replacement.start()
            self.addCleanup(replacement.stop)
        original = dict(server.CHAT)

        def restore():
            if server.TOPICS:
                server.TOPICS.stop()
            server.CHAT.clear()
            server.CHAT.update(original)

        self.addCleanup(restore)
        server.reset_chat()
        self.conversation = store.active()
        store.patch_settings({"topicDailyCalls": 0})
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)
        self.url = f"http://127.0.0.1:{self.http.server_port}"
        turn = store.begin_turn(self.conversation, "A camera question", "test")
        store.finish_turn(turn, "A camera answer", [])
        server.load_conversation(self.conversation)
        self.ids = [m["id"] for m in store.messages(self.conversation)]

    def get(self, path):
        with urlopen(self.url + path) as response:
            return json.load(response)

    def post(self, path, body, token=True):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["X-Local-Token"] = server.APP_TOKEN
        with urlopen(Request(self.url + path, json.dumps(body).encode(), headers)) as response:
            return json.load(response)

    def test_assignment_browse_and_csrf(self):
        topic = self.post("/api/chat/topics/change", {"action": "create", "title": "Camera"})["id"]
        result = self.post(
            "/api/chat/topics/assign", {"ids": self.ids, "topics": [topic], "action": "add"}
        )
        messages = self.get("/api/chat/messages?topic=" + topic)["messages"]
        self.assertEqual(len(messages), 2)
        self.assertEqual(messages[0]["topics"][0]["origin"], "manual")
        self.post("/api/chat/topics/undo", {"undo": result["undo"]})
        self.assertFalse(self.get("/api/chat/messages?topic=" + topic)["messages"])
        with self.assertRaises(HTTPError) as error:
            self.post(
                "/api/chat/topics/assign",
                {"ids": self.ids, "topics": [topic], "action": "add"},
                False,
            )
        self.assertEqual(error.exception.code, 403)

    def test_deletion_requires_preview_and_refreshes_live_context(self):
        with self.assertRaises(HTTPError):
            self.post("/api/chat/messages/delete", {"ids": self.ids, "token": "unreviewed"})
        self.assertEqual(len(self.store.messages(self.conversation)), 2)
        preview = self.post("/api/chat/messages/preview-delete", {"ids": self.ids})
        self.assertEqual(len(self.store.messages(self.conversation)), 2)
        result = self.post(
            "/api/chat/messages/delete",
            {"ids": self.ids, "token": preview["token"], "delete_memories": False},
        )
        self.assertEqual(result["deleted"], 2)
        self.assertFalse(self.get("/api/chat/status")["history"])
        self.assertFalse(self.get("/api/chat/status")["saved_messages"])
        self.assertFalse(self.get("/api/chat/messages?include_deleted=1")["messages"])
        self.assertEqual(self.get("/api/chat/topics/status")["deleted_count"], 2)
        with self.store.connection() as db:
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM messages WHERE deleted_at IS NOT NULL").fetchone()[
                    0
                ],
                2,
            )

    def test_permanent_cleanup_requires_fresh_explicit_confirmation(self):
        preview = self.post("/api/chat/messages/preview-delete", {"ids": self.ids})
        self.post("/api/chat/messages/delete", {"ids": self.ids, "token": preview["token"]})
        cleanup = self.post("/api/chat/messages/preview-purge", {})
        self.assertEqual(cleanup["count"], 2)
        self.assertNotIn("messages", cleanup, "Cleanup must not become a deleted-message browser")
        with self.assertRaises(HTTPError):
            self.post("/api/chat/messages/purge", {"token": cleanup["token"]})
        with self.assertRaises(HTTPError) as error:
            self.post(
                "/api/chat/messages/purge", {"token": cleanup["token"], "confirmed": True}, False
            )
        self.assertEqual(error.exception.code, 403)
        self.assertEqual(self.store.deleted_message_count(), 2)
        result = self.post(
            "/api/chat/messages/purge", {"token": cleanup["token"], "confirmed": True}
        )
        self.assertEqual(result["purged"], 2)
        self.assertEqual(self.get("/api/chat/topics/status")["deleted_count"], 0)
        with self.store.connection() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM messages").fetchone()[0], 0)

    def test_recomputation_requires_confirmation_and_is_stoppable(self):
        with self.assertRaises(HTTPError):
            self.post("/api/chat/topics/recompute", {"mode": "all"})
        self.post("/api/chat/topics/recompute", {"mode": "all", "confirmed": True})
        self.post("/api/chat/topics/stop", {})
        self.assertIsNone(self.get("/api/chat/topics/status")["job"])
        self.assertEqual(self.get("/api/chat/topics/status")["calls_today"], 0)

    def test_edits_wait_for_foreground_response(self):
        server.CHAT_LOCK.acquire()
        try:
            with self.assertRaises(HTTPError) as error:
                self.post("/api/chat/messages/preview-delete", {"ids": self.ids})
            self.assertEqual(error.exception.code, 409)
        finally:
            server.CHAT_LOCK.release()

    def test_new_script_is_served(self):
        with urlopen(self.url + "/topics.js") as response:
            self.assertEqual(response.status, 200)
            self.assertIn(b"messageDeleteConfirmation", response.read())


if __name__ == "__main__":
    unittest.main()
