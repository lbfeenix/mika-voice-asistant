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

    def test_project_bubble_links_to_topic_and_keeps_context_when_hidden(self):
        project_path = "/api/chat/project-bubble"
        topic_path = "/api/chat/topics/change"
        topic = self.post(topic_path, {"action": "create", "title": "Camera"})["id"]
        payload = {
            "topic_id": topic,
            "shared": False,
            "records": [
                {"kind": "status", "content": "Import is ready."},
                {"kind": "decision", "content": "Use animace for the camera."},
                {"kind": "source", "message_id": self.ids[0]},
            ],
        }
        with self.assertRaises(HTTPError) as error:
            self.post(project_path, payload, token=False)
        self.assertEqual(error.exception.code, 403)
        bubble = self.post(project_path, payload)["bubble"]
        decision, source = bubble["records"][1:]
        self.assertEqual(decision["origin"], "manual")
        self.assertIsNone(self.store.project_reference("Camera"))
        with self.assertRaises(HTTPError):
            self.post(project_path, payload)

        payload["revision"] = bubble["revision"]
        payload["records"] = bubble["records"]
        payload["records"][1]["content"] = "Use animace for the new camera."
        updated = self.post(project_path, payload)["bubble"]
        self.assertEqual(updated["records"][1]["created_at"], decision["created_at"])
        self.assertNotEqual(updated["records"][1]["updated_at"], decision["updated_at"])
        self.assertEqual(updated["records"][2]["updated_at"], source["updated_at"])

        self.post(topic_path, {"action": "resume", "topic": topic})
        self.post("/api/settings", {"values": {"projectBubblesVisible": False}})
        self.assertIs(self.store.effective_settings()["projectBubblesVisible"], False)
        self.assertEqual(self.store.project_reference("animace")["status"], "Import is ready.")
        headers = {"X-Local-Token": server.APP_TOKEN}
        self.assertTrue(self.get(project_path, headers)["bubble"]["active"])
        source_url = project_path + "/source?id=" + source["id"]
        self.assertEqual(self.get(source_url, headers)["content"], "A camera question")

        target = self.post(topic_path, {"action": "create", "title": "Animation"})["id"]
        self.post(topic_path, {"action": "merge", "topic": topic, "target": target})
        merged = self.get(project_path, headers)["bubble"]
        self.assertEqual(merged["topic_id"], target)
        self.assertTrue(merged["active"])
        self.assertEqual(merged["records"][1]["id"], decision["id"])
        preview = self.post("/api/chat/messages/preview-delete", {"ids": [self.ids[0]]})
        self.post("/api/chat/messages/delete", {"ids": [self.ids[0]], "token": preview["token"]})
        self.assertFalse(self.get(source_url, headers)["available"])
        restarted = server.Store(self.store.directory)
        self.assertEqual(restarted.project_bubble()["records"][2]["content"], "")
        self.post(topic_path, {"action": "clear-resume"})
        self.assertIsNone(self.store.project_reference("animace"))
        self.post(
            project_path, {"action": "remove", "topic_id": target, "revision": merged["revision"]}
        )
        self.assertIsNone(self.get(project_path, headers)["bubble"])

    def test_project_mcp_shares_only_the_opted_in_project_entries(self):
        topic = self.store.change_topic("create", title="Camera")
        payload = {
            "topic_id": topic,
            "shared": False,
            "records": [
                {"kind": "status", "content": "Příprava importu."},
                {"kind": "source", "message_id": self.ids[0]},
            ],
        }
        bubble = self.store.save_project_bubble(payload)
        path = "/mcp/projects"
        rpc = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
        with patch.dict("os.environ", {"MIKA_PROJECT_MCP_TOKEN": ""}):
            with self.assertRaises(HTTPError) as error:
                self.post(path, rpc, token=False)
            self.assertEqual(error.exception.code, 404)

        secret = "synthetic-project-token-for-test-only"
        headers = {"X-Mika-Project-Token": secret}
        with patch.dict("os.environ", {"MIKA_PROJECT_MCP_TOKEN": secret}):
            with self.assertRaises(HTTPError) as error:
                self.post(path, rpc, token=False)
            self.assertEqual(error.exception.code, 401)

            def call(name, arguments):
                result = self.post(
                    path,
                    {
                        **rpc,
                        "method": "tools/call",
                        "params": {"name": name, "arguments": arguments},
                    },
                    token=False,
                    headers=headers,
                )
                return result["result"]

            tools = self.post(path, rpc, token=False, headers=headers)["result"]["tools"]
            self.assertEqual(
                {tool["name"] for tool in tools}, {"read_project_record", "search_project_records"}
            )
            self.assertTrue(all(tool["annotations"]["readOnlyHint"] for tool in tools))
            query = {"query": "priprava"}
            self.assertFalse(call("search_project_records", query)["structuredContent"]["records"])
            self.store.save_project_bubble(
                {
                    **payload,
                    "revision": bubble["revision"],
                    "shared": True,
                    "records": bubble["records"],
                }
            )
            records = call("search_project_records", query)["structuredContent"]["records"]
            self.assertEqual([record["id"] for record in records], [bubble["records"][0]["id"]])
            self.assertEqual(
                call("read_project_record", {"id": records[0]["id"]})["structuredContent"][
                    "record"
                ]["content"],
                "Příprava importu.",
            )
            self.assertTrue(
                call("read_project_record", {"id": bubble["records"][1]["id"]})["isError"]
            )
            local = self.post(
                "/mcp",
                {
                    **rpc,
                    "method": "tools/call",
                    "params": {
                        "name": "read_project_record",
                        "arguments": {"id": bubble["records"][1]["id"]},
                    },
                },
                token=False,
                headers={"Authorization": "Bearer " + server.APP_TOKEN},
            )
            self.assertEqual(
                local["result"]["structuredContent"]["record"]["content"], "A camera question"
            )

    def test_project_bubbles_keep_separate_records_context_and_sharing(self):
        project_path = "/api/chat/project-bubble"
        topic_path = "/api/chat/topics/change"
        headers = {"X-Local-Token": server.APP_TOKEN}
        camera = self.store.change_topic("create", title="Camera")
        notes = self.store.change_topic("create", title="Notes")
        first = self.post(
            project_path,
            {
                "topic_id": camera,
                "shared": True,
                "records": [{"kind": "status", "content": "Ready for review."}],
            },
        )["bubble"]
        second = self.post(
            project_path,
            {
                "topic_id": notes,
                "shared": False,
                "records": [{"kind": "status", "content": "Notes for review."}],
            },
        )
        self.assertEqual([row["topic_id"] for row in second["bubbles"]], [camera, notes])
        self.assertEqual(
            self.get(project_path + "?topic=" + notes, headers)["bubble"],
            second["bubble"],
        )
        private_id = second["bubble"]["records"][0]["id"]
        shared = self.store.search_project_records("review", shared_only=True)["records"]
        self.assertEqual([row["project"] for row in shared], ["Camera"])
        local = self.store.search_project_records("review", shared_only=False)["records"]
        self.assertEqual([row["project"] for row in local], ["Camera", "Notes"])
        with self.assertRaisesRegex(ValueError, "record not found"):
            self.store.read_project_record(private_id, shared_only=True)
        with self.assertRaisesRegex(ValueError, "Invalid project record"):
            self.store.save_project_bubble(
                {**first, "shared": True, "records": second["bubble"]["records"]}
            )
        self.post(topic_path, {"topic": notes, "action": "resume"})
        context = self.store.project_reference("review")
        self.assertEqual(context["status"], "Notes for review.")
        self.assertEqual([row["id"] for row in context["relevant_records"]], [private_id])
        with self.assertRaisesRegex(ValueError, "Both topics have project bubbles"):
            self.store.change_topic("merge", topic=camera, target=notes)
        self.post(project_path, {**first, "action": "remove"})
        self.assertEqual(self.store.project_bubble(notes)["revision"], second["bubble"]["revision"])

    def test_project_bubble_migrates_existing_entries_and_rebuilds_search(self):
        topic = self.store.change_topic("create", title="Camera")
        with self.store.connection() as db:
            db.executescript("""
                DROP TABLE project_records;
                DROP TABLE project_records_search;
                DROP TABLE project_bubble;
                CREATE TABLE project_bubble (
                    slot INTEGER PRIMARY KEY CHECK(slot=1), topic_id TEXT NOT NULL REFERENCES topics(id),
                    shared INTEGER NOT NULL, revision TEXT NOT NULL);
                CREATE TABLE project_records (
                    id TEXT PRIMARY KEY, kind TEXT NOT NULL, content TEXT NOT NULL,
                    message_id INTEGER, attachment_id TEXT, position INTEGER NOT NULL,
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
                CREATE VIRTUAL TABLE project_records_search USING fts5(content);
                CREATE TRIGGER project_record_insert AFTER INSERT ON project_records BEGIN SELECT 1; END;
                CREATE TRIGGER project_record_delete AFTER DELETE ON project_records BEGIN SELECT 1; END;
                CREATE TRIGGER project_record_update AFTER UPDATE ON project_records BEGIN SELECT 1; END;
                INSERT INTO project_records
                VALUES ('old-entry','status','Migrate camera import',NULL,NULL,0,'created','edited');
            """)
            db.execute("INSERT INTO project_bubble VALUES (1,?,1,'old-revision')", (topic,))
        restarted = server.Store(self.store.directory)
        bubble = restarted.project_bubble(topic)
        self.assertEqual(bubble["revision"], "old-revision")
        self.assertEqual(bubble["records"][0]["created_at"], "created")
        self.assertEqual(bubble["records"][0]["updated_at"], "edited")
        self.assertEqual(
            restarted.search_project_records("import", shared_only=True)["records"][0]["id"],
            "old-entry",
        )

    def test_project_source_can_link_a_saved_attachment(self):
        attachment = {
            "name": "animace.txt",
            "data": b"Import notes",
            "mime": "text/plain",
            "kind": "text",
        }
        turn = self.store.begin_turn(self.conversation, "Import notes", "test", [attachment])
        self.store.finish_turn(turn, "Read the notes.", [])
        messages = self.store.messages(self.conversation)
        question, answer = messages[-2:]
        attachment_id = question["attachments"][0]["id"]
        topic = self.store.change_topic("create", title="Animation")
        status = {"kind": "status", "content": ""}
        source = {"kind": "source", "message_id": answer["id"], "attachment_id": attachment_id}
        payload = {"topic_id": topic, "shared": False, "records": [status, source]}
        with self.assertRaisesRegex(ValueError, "selected source is unavailable"):
            self.store.save_project_bubble(payload)
        self.assertIsNone(self.store.project_bubble())
        source["message_id"] = question["id"]
        bubble = self.store.save_project_bubble(payload)
        record = bubble["records"][1]
        self.assertEqual(record["content"], "animace.txt")
        found = self.store.search_project_records("animace", shared_only=False)["records"]
        self.assertEqual(found[0]["id"], record["id"])
        self.assertEqual(
            self.store.read_project_record(record["id"], shared_only=False)["record"][
                "message_excerpt"
            ],
            "Import notes",
        )
        self.assertEqual(self.store.attachment(attachment_id)["data"], b"Import notes")

    def test_chat_only_receives_project_context_when_the_topic_is_active(self):
        topic = self.store.change_topic("create", title="Animation")
        self.store.save_project_bubble(
            {
                "topic_id": topic,
                "shared": False,
                "records": [{"kind": "status", "content": "Import is ready."}],
            }
        )
        self.store.patch_settings({"llmEnabled": True, "projectBubblesVisible": False})
        client = Mock(catalog=[{"id": "test-model"}])
        client.public_status.return_value = {"pending": False}

        def answer(_model, _history, on_text, **_options):
            on_text("Fixture reply")
            return "Fixture reply", None

        client.answer.side_effect = answer

        def send(question):
            self.post("/api/chat/send", {"question": question, "model": "test-model"})
            deadline = time.monotonic() + 5
            while server.CHAT_LOCK.locked() and time.monotonic() < deadline:
                time.sleep(0.02)
            self.assertFalse(server.CHAT_LOCK.locked())
            status = self.get("/api/chat/status")
            self.assertEqual(
                status["saved_messages"][-1]["content"], "Fixture reply", status["message"]
            )
            return client.answer.call_args.kwargs

        with patch.object(server, "AUTH", client):
            inactive = send("What is the status?")
            self.assertNotIn("project_bubble", inactive.get("reference_context", {}))
            self.assertNotIn("mcp_tools", inactive)
            self.post("/api/chat/topics/change", {"action": "resume", "topic": topic})
            active = send("What is the import status?")
        self.assertEqual(
            active["reference_context"]["project_bubble"]["status"], "Import is ready."
        )
        self.assertEqual(
            set(active["mcp_tools"].tools), {"read_project_record", "search_project_records"}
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
