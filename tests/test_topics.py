"""Many-to-many assignments, deletion safety and bounded organization jobs."""

import io
from contextlib import closing
import json
import sqlite3
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch

from mika.storage import Store, validated_settings
from mika.topics import TopicOrganizer
from mika.chatgpt import ChatGPT


class Topics(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.store = Store(Path(self.directory.name))
        self.conversation = self.store.active()
        self.store.backup_safe = lambda: None
        self.values = self.store.effective_settings()
        self.store.patch_settings(
            {"chatModel": "test-model", "topicBatchMessages": 2, "topicMinMessages": 4}
        )
        self.values = self.store.effective_settings()

    def exchange(self, question="Camera controls", answer="Use a voice command", **kwargs):
        turn = self.store.begin_turn(
            self.conversation, question, "test-model", kwargs.pop("attachments", None)
        )
        self.store.finish_turn(turn, answer, [], **kwargs)
        return [m["id"] for m in self.store.messages(self.conversation) if m["turn_id"] == turn]

    def result(self, snapshot, topic=None):
        return {
            "topics": [
                {
                    "id": topic,
                    "title": "Camera",
                    "summary": "A proposal, not an accepted decision.",
                    "message_ids": [m["id"] for m in snapshot["messages"]],
                }
            ]
        }

    def test_many_to_many_manual_priority_release_block_and_undo(self):
        ids = self.exchange()
        camera = self.store.change_topic("create", title="Camera")
        voice = self.store.change_topic("create", title="Voice")
        self.store.assign_topics(ids, [camera, voice], "add")
        self.assertEqual(
            {t["id"] for t in self.store.browse_messages()["messages"][0]["topics"]},
            {camera, voice},
        )
        snapshot = self.store.topic_snapshot(self.values)
        self.assertTrue(self.store.apply_topic_result(snapshot, {"topics": []}, 4))
        self.assertEqual(len(self.store.browse_messages()["messages"][0]["topics"]), 2)
        undo = self.store.assign_topics(ids, [camera], "remove")
        self.assertEqual(len(self.store.browse_messages()["messages"][0]["topics"]), 1)
        self.store.undo_assignment(undo)
        self.assertEqual(len(self.store.browse_messages()["messages"][0]["topics"]), 2)
        self.store.assign_topics(ids, [camera], "release")
        self.assertEqual(self.store.browse_messages()["messages"][0]["topics"][0]["origin"], "auto")
        self.store.assign_topics(ids, [camera], "remove")
        snapshot = self.store.topic_snapshot(self.values, self.store.topic_job("all"))
        self.store.apply_topic_result(snapshot, self.result(snapshot, camera), 4)
        message = self.store.browse_messages()["messages"][0]
        self.assertNotIn(camera, {t["id"] for t in message["topics"]})
        self.assertEqual(message["blocked_topics"][0]["id"], camera)
        self.store.assign_topics(ids, [camera], "allow")
        self.assertFalse(self.store.browse_messages()["messages"][0]["blocked_topics"])

    def test_exclusion_and_stale_result_after_manual_change(self):
        ids = self.exchange()
        snapshot = self.store.topic_snapshot(self.values)
        self.store.assign_topics(ids, [], "exclude")
        self.assertFalse(self.store.apply_topic_result(snapshot, self.result(snapshot), 4))
        self.assertFalse(self.store.topic_snapshot(self.values)["messages"])
        self.assertTrue(self.store.browse_messages()["messages"][0]["topic_excluded"])
        self.store.assign_topics(ids, [], "allow")
        self.assertEqual(len(self.store.topic_snapshot(self.values)["messages"]), 2)

    def test_explicit_resume_is_available_with_automation_disabled(self):
        self.exchange()
        topic = self.store.change_topic("create", title="Camera")
        self.assertFalse(self.store.topic_context("Camera", explicit_only=True))
        self.store.change_topic("resume", topic=topic)
        context = self.store.topic_context("A follow-up", explicit_only=True)
        self.assertEqual(context[0]["id"], topic)
        self.assertTrue(context[0]["explicit_resume"])

    def test_provisional_topics_accumulate_and_promote(self):
        self.exchange()
        snapshot = self.store.topic_snapshot(self.values)
        self.store.apply_topic_result(snapshot, self.result(snapshot), 4)
        self.assertEqual(self.store.list_topics(), [])
        draft = self.store.list_topics(drafts=True)[0]
        self.exchange("More camera controls")
        snapshot = self.store.topic_snapshot(self.values)
        self.store.apply_topic_result(snapshot, self.result(snapshot, draft["id"]), 4)
        self.assertEqual(self.store.list_topics()[0]["message_count"], 4)
        self.assertEqual(self.store.list_topics()[0]["state"], "open")

    def test_validation_is_atomic(self):
        self.exchange()
        snapshot = self.store.topic_snapshot(self.values)
        response = self.result(snapshot)
        response["topics"][0]["message_ids"] = [99999]
        with self.assertRaises(ValueError):
            self.store.apply_topic_result(snapshot, response, 4)
        self.assertFalse(self.store.list_topics(drafts=True))
        self.assertEqual(len(self.store.topic_snapshot(self.values)["messages"]), 2)

    def test_delete_previews_attachments_memories_and_invalidates_context(self):
        file = {
            "name": "camera.txt",
            "data": b"Private camera notes",
            "mime": "text/plain",
            "kind": "text",
        }
        ids = self.exchange(attachments=[file], memory_text="The user owns a camera")
        topic = self.store.change_topic("create", title="Camera")
        self.store.assign_topics(ids, [topic], "add")
        with self.store.connection() as db:
            db.execute("UPDATE topics SET summary='Private camera notes' WHERE id=?", (topic,))
            db.execute(
                "INSERT INTO conversation_summaries VALUES (?,?,?,?,?)",
                (self.conversation, "Private camera notes", json.dumps(ids), "test", "now"),
            )
            path = db.execute("SELECT path FROM attachments").fetchone()[0]
        snapshot = self.store.topic_snapshot(self.values)
        preview = self.store.deletion_preview([ids[0]])
        self.assertEqual(preview["attachments"][0]["name"], "camera.txt")
        self.assertEqual(len(preview["memories"]), 1)
        self.store.delete_messages([ids[0]], preview["token"], False)
        self.assertTrue(self.store.files.path(path).exists())
        self.assertEqual(self.store.memories()[0]["message_id"], ids[0])
        self.assertTrue(self.store.memories()[0]["source_deleted"])
        with self.store.connection() as db:
            self.assertIsNotNone(
                db.execute("SELECT deleted_at FROM messages WHERE id=?", (ids[0],)).fetchone()[0]
            )
            self.assertEqual(
                db.execute(
                    "SELECT COUNT(*) FROM topic_links WHERE message_id=?", (ids[0],)
                ).fetchone()[0],
                1,
            )
            attachment = db.execute("SELECT id FROM attachments").fetchone()[0]
        with self.assertRaises(ValueError):
            self.store.attachment(attachment)
        self.assertEqual(self.store.deleted_message_count(), 1)
        self.assertIsNone(self.store.summary(self.conversation))
        self.assertEqual(self.store.list_topics()[0]["summary"], "")
        self.assertEqual(
            self.store.history(self.conversation),
            [],
            "An orphan answer is not conversation context",
        )
        self.assertFalse(self.store.apply_topic_result(snapshot, self.result(snapshot), 4))
        self.assertFalse(self.store.browse_messages(query="Private")["messages"])
        self.assertEqual(self.store.list_topics()[0]["message_count"], 1)
        purge = self.store.purge_preview()
        self.assertEqual(purge["count"], 1)
        self.assertEqual(purge["attachments"], 1)
        self.store.purge_deleted_messages(purge["token"])
        self.assertFalse(self.store.files.path(path).exists())
        self.assertIsNone(self.store.memories()[0]["message_id"])
        with self.store.connection() as db:
            self.assertIsNone(
                db.execute("SELECT id FROM messages WHERE id=?", (ids[0],)).fetchone()
            )
        self.assertGreater(
            min(self.exchange()), max(ids), "Deleted source IDs must never be reused"
        )

    def test_delete_memory_option_and_preview_reconfirmation(self):
        ids = self.exchange(memory_text="A saved fact")
        preview = self.store.deletion_preview(ids)
        topic = self.store.change_topic("create", title="Changed history")
        with self.assertRaises(ValueError):
            self.store.delete_messages(ids, preview["token"], True)
        preview = self.store.deletion_preview(ids)
        self.store.delete_messages(ids, preview["token"], True)
        self.assertEqual(self.store.memories(), [])
        self.assertEqual(self.store.candidate_memories("saved fact"), [])
        with self.store.connection() as db:
            self.assertIsNotNone(db.execute("SELECT deleted_at FROM memories").fetchone()[0])
        purge = self.store.purge_preview()
        self.assertEqual(purge["memories"], 1)
        self.store.purge_deleted_messages(purge["token"])
        with self.store.connection() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM memories").fetchone()[0], 0)

    def test_soft_deleted_data_survives_restart_and_manual_database_restore(self):
        ids = self.exchange(
            "Distinctive camera secret",
            attachments=[
                {
                    "name": "recoverable.txt",
                    "data": b"Recoverable notes",
                    "mime": "text/plain",
                    "kind": "text",
                }
            ],
        )
        with self.store.connection() as db:
            attachment_id = db.execute("SELECT id FROM attachments").fetchone()[0]
        preview = self.store.deletion_preview(ids)
        self.store.delete_messages(ids, preview["token"])
        restarted = Store(self.store.directory)
        self.assertFalse(restarted.messages(self.conversation))
        self.assertFalse(restarted.browse_messages(query="Distinctive")["messages"])
        self.assertFalse(
            restarted.topic_snapshot(self.values, restarted.topic_job("all"))["messages"]
        )
        self.assertEqual(restarted.deleted_message_count(), 2)
        with restarted.connection() as db:
            db.execute(
                "UPDATE messages SET deleted_at=NULL WHERE conversation_id=?", (self.conversation,)
            )
        self.assertEqual(len(restarted.messages(self.conversation)), 2)
        self.assertEqual(len(restarted.browse_messages(query="Distinctive")["messages"]), 1)
        self.assertEqual(restarted.attachment(attachment_id)["data"], b"Recoverable notes")
        with restarted.connection() as db:
            db.execute(
                "INSERT INTO messages_search(messages_search,rank) VALUES ('integrity-check',1)"
            )

    def test_cleanup_preview_rejects_stale_confirmation_and_retains_active_files(self):
        file = {"name": "notes.txt", "data": b"Shared notes", "mime": "text/plain", "kind": "text"}
        first = self.exchange(attachments=[file])
        second = self.exchange(attachments=[file])
        with self.store.connection() as db:
            entries = list(db.execute("SELECT id,path FROM attachments ORDER BY rowid"))
            path = entries[0]["path"]
            db.execute("UPDATE attachments SET path=? WHERE id=?", (path, entries[1]["id"]))
        preview = self.store.deletion_preview(first)
        self.store.delete_messages(first, preview["token"])
        stale = self.store.purge_preview()
        preview = self.store.deletion_preview([second[1]])
        self.store.delete_messages([second[1]], preview["token"])
        with self.assertRaises(ValueError):
            self.store.purge_deleted_messages(stale["token"])
        current = self.store.purge_preview()
        self.store.purge_deleted_messages(current["token"])
        self.assertTrue(
            self.store.files.path(path).exists(), "An active attachment still references this file"
        )
        self.assertEqual(self.store.attachment(entries[1]["id"])["data"], b"Shared notes")

    def test_whole_conversation_soft_delete_and_large_cleanup(self):
        with self.store.connection() as db:
            db.executemany(
                """INSERT INTO messages(id,conversation_id,turn_id,role,content,status,model,created_at)
                              VALUES (?,?,?,'user','Bulk record','complete','synthetic','2026-11-15')""",
                [(i, self.conversation, str(i)) for i in range(1, 601)],
            )
        self.store.delete(self.conversation)
        self.assertEqual(self.store.list_conversations(), [])
        self.assertFalse(self.store.browse_messages()["messages"])
        self.assertEqual(self.store.deleted_message_count(), 600)
        self.assertEqual(
            self.store.purge_deleted_messages(self.store.purge_preview()["token"])["purged"], 600
        )
        with self.store.connection() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM conversations").fetchone()[0], 0)

    def test_restart_does_not_backfill_old_history(self):
        ids = self.exchange()
        with self.store.connection() as db:
            db.execute("DELETE FROM topic_pending")
            db.execute("DELETE FROM topic_processed")
            db.execute("UPDATE metadata SET value=? WHERE key='topics_baseline'", (max(ids),))
        restarted = Store(self.store.directory)
        self.assertFalse(restarted.topic_snapshot(self.values)["messages"])
        self.assertEqual(
            len(restarted.topic_snapshot(self.values, restarted.topic_job("all"))["messages"]), 2
        )

    def test_page_cursors_fts_and_bounded_memory_candidates(self):
        ids = []
        for index in range(30):
            ids.extend(self.exchange("Camera question " + str(index)))
        first = self.store.browse_messages(limit=20)
        second = self.store.browse_messages(limit=20, before=first["next"])
        self.assertFalse(
            {m["id"] for m in first["messages"]} & {m["id"] for m in second["messages"]}
        )
        self.assertEqual(len(self.store.messages(self.conversation, 10)), 10)
        self.assertEqual(len(self.store.browse_messages(query="camera", limit=100)["messages"]), 30)
        for index in range(125):
            self.store.save_memory(
                None, ("Astronomy" if index == 0 else "Music") + " fact " + str(index)
            )
        candidates = self.store.candidate_memories("Tell me about astronomy")
        self.assertIn("Astronomy fact 0", {m["content"] for m in candidates})
        self.assertLessEqual(len(candidates), 23)

    def test_merge_preserves_manual_links_and_blocks(self):
        ids = self.exchange()
        first = self.store.change_topic("create", title="First")
        second = self.store.change_topic("create", title="Second")
        self.store.assign_topics(ids, [first], "add")
        self.store.assign_topics(ids, [second], "remove")
        self.store.change_topic("merge", topic=first, target=second)
        self.assertEqual(
            self.store.browse_messages()["messages"][0]["topics"][0]["origin"], "manual"
        )
        self.assertEqual(len(self.store.list_topics()), 1)

    def organizer(self):
        client = Mock(catalog=[{"id": "test-model"}])
        client.answer.side_effect = lambda _model, history, _delta, **_options: (
            json.dumps(
                {
                    "topics": [
                        {
                            "id": None,
                            "title": "Camera",
                            "summary": "Proposal.",
                            "message_ids": [
                                m["id"] for m in json.loads(history[0]["content"])["messages"]
                            ],
                        }
                    ]
                }
            ),
            {"input_tokens": 10},
        )
        return TopicOrganizer(self.store, lambda: client), client

    def test_budget_interval_disabled_and_foreground_priority(self):
        self.exchange()
        organizer, client = self.organizer()
        self.assertTrue(organizer.run_once())
        self.exchange()
        self.assertFalse(organizer.run_once())
        self.assertEqual(client.answer.call_count, 1)
        self.assertEqual(organizer.status()["calls_today"], 1)
        with self.store.connection() as db:
            db.execute(
                "UPDATE topic_calls SET created_at=substr(created_at,1,10)||'T00:00:00+00:00'"
            )
        self.store.patch_settings({"topicDailyCalls": 1})
        self.assertFalse(organizer.run_once())
        self.store.patch_settings({"topicsEnabled": False})
        self.assertFalse(organizer.run_once())
        self.assertEqual(client.answer.call_count, 1)

    def test_failed_requests_count_and_do_not_change_assignments(self):
        self.exchange()
        organizer, client = self.organizer()
        client.answer.return_value = ("not valid JSON", None)
        client.answer.side_effect = None
        self.assertFalse(organizer.run_once())
        self.assertFalse(organizer.run_once())
        self.assertEqual(client.answer.call_count, 1)
        self.assertEqual(organizer.status()["calls_today"], 1)
        self.assertEqual(organizer.status()["last_call"]["status"], "failed")
        self.assertFalse(self.store.list_topics(drafts=True))

    def test_disabling_llm_pauses_a_saved_recomputation(self):
        self.exchange()
        job = self.store.topic_job("all")
        self.store.saved_topic_job(job, write=True)
        organizer, client = self.organizer()
        self.store.patch_settings({"llmEnabled": False})
        organizer.settings_changed()
        self.assertTrue(organizer.cancel.is_set())
        self.assertFalse(organizer.run_once())
        self.assertEqual(organizer.job, job)
        self.assertEqual(self.store.saved_topic_job(), job)
        client.answer.assert_not_called()

        self.store.patch_settings({"llmEnabled": True})
        self.assertTrue(organizer.run_once())
        client.answer.assert_called_once()

    def test_deletion_during_inference_cannot_restore_removed_data(self):
        ids = self.exchange()
        organizer, client = self.organizer()
        original = client.answer.side_effect

        def deleting(*args, **kwargs):
            preview = self.store.deletion_preview(ids)
            self.store.delete_messages(ids, preview["token"])
            return original(*args, **kwargs)

        client.answer.side_effect = deleting
        self.assertFalse(organizer.run_once())
        self.assertEqual(organizer.status()["last_call"]["status"], "stale")
        self.assertFalse(self.store.list_topics(drafts=True))

    def test_configuration_validation(self):
        for key, value in [
            ("topicDailyCalls", -1),
            ("topicsEnabled", 1),
            ("topicBatchMessages", 999),
            ("topicMinMessages", 1),
        ]:
            with self.assertRaises(ValueError):
                validated_settings({key: value})

    def test_auxiliary_output_cap_reaches_transport_without_action_tools(self):
        client = ChatGPT(self.directory.name)
        client.catalog = [{"id": "test-model"}]
        events = [
            {"type": "response.output_text.delta", "delta": '{"topics":[]}'},
            {"type": "response.completed", "response": {"usage": {}}},
        ]
        stream = "".join("data: " + json.dumps(event) + "\n\n" for event in events).encode()
        with (
            patch.object(client, "token", return_value="synthetic-token"),
            patch("mika.chatgpt.request", return_value=io.BytesIO(stream)) as request,
        ):
            result, _ = client.answer(
                "test-model",
                [{"role": "user", "content": "{}"}],
                lambda _: None,
                task_instructions="Return topic JSON.",
                max_output_tokens=5000,
            )
        self.assertEqual(result, '{"topics":[]}')
        body = request.call_args.kwargs["body"]
        self.assertEqual(body["max_output_tokens"], 5000)
        self.assertNotIn("tools", body)

    def test_recomputation_cursor_survives_restart(self):
        self.exchange()
        job = self.store.topic_job("all")
        job["cursor"] = 1
        job["processed"] = 1
        self.store.saved_topic_job(job, write=True)
        organizer = TopicOrganizer(Store(self.store.directory), lambda: Mock())
        self.assertEqual(organizer.job, job)
        organizer.cancel_job()
        self.assertIsNone(self.store.saved_topic_job())


if __name__ == "__main__":
    unittest.main()
