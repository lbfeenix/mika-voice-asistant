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
        memory = change(
            "save",
            "memory",
            title="Equipment",
            author="Tester",
            content="Tripod",
            source=str(self.ids[0]),
        )["id"]
        project = change("save", "project", title="Studio", summary="Plan the installation")["id"]
        change("save-overview", "memory", summary="Equipment and saved memories")
        general = change("save", "memory", content="I like photography")["id"]
        catalog = self.get(path + "?kind=memory", headers)
        self.assertEqual([item["id"] for item in catalog["items"]], [memory, general])
        self.assertEqual(catalog["summary"], "Equipment and saved memories")
        self.assertEqual(self.store.memories()[0]["content"], "I like photography")
        self.assertEqual(detail("memory", memory)["message_id"], self.ids[0])
        self.assertEqual(detail("memory", memory)["author"], "user")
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
        change("link-memory", "topic", id=memory, target=topic)
        change("link-memory", "memory", id=memory, target=general)
        with self.assertRaises(HTTPError):
            change("link", "topic", id=project, target="missing")
        self.assertEqual(len(self.get(path, headers)["pins"]), 4)
        self.assertEqual(detail("project", project)["summary"], "Plan the installation")
        change(
            "save",
            "project",
            id=project,
            title="Studio",
            summary="Plan the installation",
            author="Tester",
        )
        self.assertEqual(detail("project", project)["author"], "user")
        self.assertCountEqual(
            [(item["kind"], item["id"]) for item in detail("project", project)["items"]],
            targets.items(),
        )
        self.assertEqual(self.store.active(), self.conversation)

        self.post(topic_path, {"action": "merge", "topic": topic, "target": second})
        self.assertTrue(detail("topic", second)["pinned"])
        self.assertIn(second, [item["id"] for item in detail("project", project)["items"]])
        self.assertCountEqual(
            [item["id"] for item in detail("memory", memory)["items"]], [second, general]
        )
        change("unlink-memory", "topic", id=memory, target=second)
        change("unpin", "memory", id=memory)
        self.assertEqual(detail("memory", memory)["items"][0]["id"], general)
        change("unlink", "memory", id=project, target=memory)
        self.assertFalse(detail("memory", memory)["projects"])
        change("delete", "project", id=project)
        self.assertEqual(detail("memory", memory)["content"], "Tripod")
        self.assertEqual(len(detail("conversation", self.conversation)["items"]), 2)
        reopened = server.Store(self.store.directory)
        self.assertEqual(reopened.knowledge_detail("memory", memory)["items"][0]["id"], general)
        self.store.delete(self.conversation)
        self.assertIsNone(self.get(f"{path}?message={self.ids[0]}", headers)["source"])
        self.assertEqual(detail("memory", memory)["content"], "Tripod")

    def test_knowledge_catalog_sorts_symbols_before_digits_and_letters(self):
        names = ["Ab", "A10", "A2", "A_1", "A__0", "10", "2", "™", "_Mix"]
        for title in names:
            self.store.change_knowledge(
                {"action": "save", "kind": "memory", "title": title, "content": "Saved text"}
            )
        catalog = self.get("/api/chat/knowledge?kind=memory", {"X-Local-Token": server.APP_TOKEN})
        self.assertEqual(
            [item["title"] for item in catalog["items"]],
            ["_Mix", "™", "2", "10", "A__0", "A_1", "A2", "A10", "Ab"],
        )

    def test_deleting_a_topic_keeps_messages_and_removes_only_its_links(self):
        store = self.store
        path = "/api/chat/topics/change"
        topic = self.post(path, {"action": "create", "title": "Camera"})["id"]
        other = self.post(path, {"action": "create", "title": "Equipment"})["id"]
        store.assign_topics(self.ids, [topic, other], "add")
        store.change_topic("resume", topic=topic)
        project = store.change_knowledge({"action": "save", "kind": "project", "title": "Studio"})[
            "id"
        ]
        memory = store.save_memory(None, "Camera preference")
        store.change_knowledge({"action": "pin", "kind": "topic", "id": topic})
        store.change_knowledge({"action": "link", "id": project, "kind": "topic", "target": topic})
        store.change_knowledge(
            {"action": "link-memory", "id": memory, "kind": "topic", "target": topic}
        )
        with store.connection() as db:
            db.execute(
                "INSERT INTO knowledge_conversation_topics VALUES (?, ?)",
                (self.conversation, topic),
            )
        snapshot = store.topic_snapshot(store.effective_settings())
        delete = {"action": "delete", "topic": topic}
        with self.assertRaises(HTTPError) as error:
            self.post(path, delete, token=False)
        self.assertEqual(error.exception.code, 403)
        self.assertEqual(self.post(path, delete)["id"], topic)

        self.assertEqual([item["id"] for item in store.browse_knowledge("topic")["items"]], [other])
        messages = self.get("/api/chat/messages")["messages"]
        self.assertCountEqual([message["id"] for message in messages], self.ids)
        for message in messages:
            self.assertEqual([item["id"] for item in message["topics"]], [other])
        self.assertEqual(store.knowledge_pins(), [])
        self.assertEqual(store.knowledge_detail("project", project)["items"], [])
        self.assertEqual(store.knowledge_detail("memory", memory)["items"], [])
        related = store.knowledge_detail("conversation", self.conversation)["related"]
        self.assertEqual([item["id"] for item in related], [other])
        self.assertFalse(store.topic_context("", explicit_only=True))
        self.assertFalse(store.apply_topic_result(snapshot, {"topics": []}, 2))
        self.assertEqual(
            store.topic_snapshot(store.effective_settings())["messages"], snapshot["messages"]
        )

        replacement = self.post(path, {"action": "create", "title": "Camera"})["id"]
        self.assertNotEqual(replacement, topic)
        store.assign_topics(self.ids, [replacement], "add")
        self.assertEqual(len(self.get("/api/chat/messages?topic=" + replacement)["messages"]), 2)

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
        memory = self.store.save_memory(None, "Use a tripod.")
        self.post(knowledge_path, {"action": "pin", "kind": "memory", "id": memory})
        with patch("mika.storage.now", return_value=later):
            self.store.save_memory(memory, "Use a tripod outdoors.")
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
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 6)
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
