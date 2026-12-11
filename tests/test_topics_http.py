"""HTTP confirmation, CSRF and active-context refresh for bulk history operations."""

import json
from pathlib import Path
import tempfile
import threading
import time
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

    def get(self, path, headers=None):
        with urlopen(Request(self.url + path, headers=headers or {})) as response:
            return json.load(response)

    def post(self, path, body, token=True, headers=None):
        headers = {"Content-Type": "application/json", **(headers or {})}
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

    def test_knowledge_projects_links_and_independent_bubbles(self):
        path = "/api/chat/knowledge"
        headers = {"X-Local-Token": server.APP_TOKEN}
        with self.assertRaises(HTTPError) as error:
            self.get(path)
        self.assertEqual(error.exception.code, 403)
        with self.assertRaises(HTTPError) as error:
            self.post(path, {"kind": "project", "action": "save", "title": "Blocked"}, token=False)
        self.assertEqual(error.exception.code, 403)

        def change(action, kind, **values):
            return self.post(path, {"action": action, "kind": kind, **values})

        def detail(kind, identifier):
            return self.get(f"{path}?kind={kind}&id={identifier}", headers)

        topic_path = "/api/chat/topics/change"
        topic = self.post(topic_path, {"action": "create", "title": "Camera"})["id"]
        second = self.post(topic_path, {"action": "create", "title": "Tripod"})["id"]
        self.post("/api/chat/topics/assign", {"ids": self.ids, "topics": [topic], "action": "add"})
        memory = change("save", "memory", title="Equipment", author="Tester")["id"]
        project = change("save", "project", title="Studio", summary="Plan the installation")["id"]
        entry = change(
            "save-entry", "memory", id=memory, content="Tripod", source=str(self.ids[0])
        )["entry"]
        change("save-overview", "memory", summary="Equipment and saved memories")
        change("save-entry", "memory", id="memories", content="I like photography")
        catalog = self.get(path + "?kind=memory", headers)
        self.assertEqual([item["id"] for item in catalog["items"]], ["memories", memory])
        self.assertEqual(catalog["summary"], "Equipment and saved memories")
        self.assertEqual(self.store.memories()[0]["content"], "I like photography")
        self.assertEqual(detail("memory", memory)["items"][0]["message_id"], self.ids[0])
        source = self.get(f"{path}?message={self.ids[0]}", headers)["source"]
        self.assertEqual(source["content"], "A camera question")
        self.assertEqual(detail("topic", topic)["related"][0]["id"], self.conversation)
        self.assertEqual(detail("topic", topic)["state"], "open")
        with self.store.lock, self.store.connection() as db:
            db.execute("UPDATE topics SET summary=? WHERE id=?", ("Photographic equipment", topic))
        found = self.get(path + "?kind=topic&query=photographic", headers)
        self.assertEqual([item["id"] for item in found["items"]], [topic])
        self.post(topic_path, {"action": "close", "topic": topic})
        self.assertEqual(detail("topic", topic)["state"], "closed")
        self.assertEqual(detail("conversation", self.conversation)["related"][0]["id"], topic)

        targets = {"conversation": self.conversation, "memory": memory, "topic": topic}
        for kind, identifier in targets.items():
            change("pin", kind, id=identifier)
            change("link", kind, id=project, target=identifier)
        change("pin", "project", id=project)
        with self.assertRaises(HTTPError):
            change("link", "topic", id=project, target="missing")
        self.assertEqual(len(self.get(path, headers)["pins"]), 4)
        self.assertEqual(detail("project", project)["summary"], "Plan the installation")
        self.assertCountEqual(
            [(item["kind"], item["id"]) for item in detail("project", project)["items"]],
            targets.items(),
        )
        self.assertEqual(self.store.active(), self.conversation)

        self.post(topic_path, {"action": "merge", "topic": topic, "target": second})
        self.assertTrue(detail("topic", second)["pinned"])
        self.assertIn(second, [item["id"] for item in detail("project", project)["items"]])
        change("unpin", "memory", id=memory)
        self.assertEqual(detail("memory", memory)["items"][0]["id"], entry)
        change("unlink", "memory", id=project, target=memory)
        self.assertFalse(detail("memory", memory)["projects"])
        change("delete", "project", id=project)
        self.assertEqual(detail("memory", memory)["items"][0]["content"], "Tripod")
        self.assertEqual(len(detail("conversation", self.conversation)["items"]), 2)
        reopened = server.Store(self.store.directory)
        self.assertEqual(reopened.knowledge_detail("memory", memory)["items"][0]["id"], entry)
        self.store.delete(self.conversation)
        self.assertIsNone(self.get(f"{path}?message={self.ids[0]}", headers)["source"])
        self.assertEqual(detail("memory", memory)["items"][0]["content"], "Tripod")

    def test_knowledge_catalog_sorts_symbols_before_digits_and_letters(self):
        names = ["Ab", "A10", "A2", "A_1", "A__0", "10", "2", "™", "_Mix"]
        for title in names:
            self.store.change_knowledge({"action": "save", "kind": "memory", "title": title})
        catalog = self.get("/api/chat/knowledge?kind=memory", {"X-Local-Token": server.APP_TOKEN})
        self.assertEqual(catalog["items"][0]["id"], "memories")
        self.assertEqual(
            [item["title"] for item in catalog["items"][1:]],
            ["_Mix", "™", "2", "10", "A__0", "A_1", "A2", "A10", "Ab"],
        )

    def test_knowledge_overview_counts_visible_messages(self):
        headers = {"X-Local-Token": server.APP_TOKEN}
        path = "/api/chat/knowledge?overview=1"
        self.assertEqual(self.get(path, headers)["counts"]["message"], len(self.ids))
        self.store.delete(self.conversation)
        self.assertEqual(self.get(path, headers)["counts"]["message"], 0)

    def test_memory_bubble_activity_follows_saved_content(self):
        knowledge_path = "/api/chat/knowledge"
        headers = {"X-Local-Token": server.APP_TOKEN}
        later = "2026-01-02T12:00:00+00:00"
        self.post(knowledge_path, {"action": "pin", "kind": "memory", "id": "memories"})
        with patch("mika.storage.now", return_value=later):
            self.store.save_memory(None, "Use a tripod.")
        pins = self.get(knowledge_path, headers)["pins"]
        self.assertEqual(pins[0]["activity_at"], later)

    def test_store_upgrade_removes_test_bubbles_and_keeps_pinned_projects(self):
        project = self.store.change_knowledge(
            {"action": "save", "kind": "project", "title": "Studio"}
        )["id"]
        self.store.change_knowledge({"action": "pin", "kind": "project", "id": project})
        source = self.store.change_topic("create", title="Old project topic")
        target = self.store.change_topic("create", title="New topic")
        with self.store.connection() as db:
            db.executescript("""
                PRAGMA user_version=3;
                CREATE TABLE project_bubble (
                    topic_id TEXT PRIMARY KEY REFERENCES topics(id));
                CREATE TABLE project_records (
                    topic_id TEXT REFERENCES project_bubble(topic_id), content TEXT);
                CREATE VIRTUAL TABLE project_records_search USING fts5(
                    content, content='project_records');
                CREATE TABLE project_bubble_kind_activity (
                    topic_id TEXT REFERENCES project_bubble(topic_id));
            """)
            db.execute("INSERT INTO project_bubble VALUES (?)", (source,))
            for table, values in (
                ("project_records", (source, "Temporary record")),
                ("project_bubble_kind_activity", (source,)),
            ):
                placeholders = ", ".join("?" for _ in values)
                db.execute(f"INSERT INTO {table} VALUES ({placeholders})", values)

        reopened = server.Store(self.store.directory)
        self.assertEqual([item["id"] for item in reopened.knowledge_pins()], [project])
        self.assertEqual(reopened.change_topic("merge", topic=source, target=target), target)
        with reopened.connection() as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 4)
            self.assertIsNone(
                db.execute("SELECT name FROM sqlite_master WHERE name='project_bubble'").fetchone()
            )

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
