"""Translation uses isolated requests and never partially overwrites saved content."""

from copy import deepcopy
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from mika.message_translation import (
    BATCH_SIZE,
    MessageTranslation,
    compile_gender_forms,
    decode_translation,
    phrase_conflicts,
    prepare_translations,
    text_settings,
    translation_entries,
    validate_result,
)
from mika.storage import Store
from mika.message_format import format_message


class FakeConnection:
    catalog = [{"id": "test-model"}]

    def __init__(self):
        self.calls = []
        self.hook = None

    def answer(self, model, history, on_delta, **options):
        self.calls.append((model, history, options))
        data = json.loads(history[0]["content"])
        result = {item["id"]: item["value"] for item in data["items"]}
        if self.hook:
            self.hook(result)
        if data.get("genderForms"):
            plain = {item["id"] for item in data["items"] if item.get("plain")}
            result = {
                key: variants
                if key in plain
                else [
                    {
                        assistant: {user: text for user in ("female", "male")}
                        for assistant in ("female", "male")
                    }
                    for text in variants
                ]
                for key, variants in result.items()
            }
        return json.dumps(result), {"total_tokens": 12}


class MessageTranslationTests(unittest.TestCase):
    def test_gender_forms_compile_to_correct_icu_and_neutral_text_collapses(self):
        entry = {"id": "jarvis", "value": ["And how could I do that?"], "maxLength": 1000}
        with self.assertRaisesRegex(ValueError, "incomplete gender forms"):
            decode_translation([entry], {"jarvis": ["A jak bych to mohl udělat?"]}, "cs")
        forms = {
            assistant: {user: assistant + "/" + user for user in ("female", "male")}
            for assistant in ("female", "male")
        }
        template = compile_gender_forms(forms)
        self.assertEqual(
            format_message(template, {"assistantGender": "feminine", "profileGender": "masculine"}),
            "female/male",
        )
        self.assertEqual(
            format_message(template, {"assistantGender": "masculine", "profileGender": "feminine"}),
            "male/female",
        )
        for row in forms.values():
            for user in row:
                row[user] = "A neutral sentence."
        self.assertEqual(compile_gender_forms(forms), "A neutral sentence.")

    def setUp(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=output)
        self.addCleanup(self.temporary.cleanup)
        self.store = Store(self.temporary.name)
        events = self.store.effective_settings()["eventReactions"]
        for item in events[1:]:
            item.update(enabled=False, phrases={"cs": [], "en": []}, text={"cs": [], "en": []})
        events[0]["phrases"] = {"cs": ["ahoj"], "en": ["hello"]}
        events[0]["text"] = {"cs": ["Vítej, {user}."], "en": ["Welcome, {user}."]}
        self.store.patch_settings(
            {
                "communicationLanguage": "en",
                "eventReactions": events,
                "remarkLibrary": [],
                "jarvisMotionRepliesCs": "Previous reply",
                "jarvisMotionRepliesEn": "\n".join(f"Reply {index}" for index in range(15)),
            }
        )
        self.connection = FakeConnection()
        self.chat_lock = threading.Lock()
        self.service = MessageTranslation(self.store, lambda: self.connection, self.chat_lock)

    def finish(self, timeout=5):
        deadline = time.monotonic() + timeout
        while self.service.status()["phase"] == "running" and time.monotonic() < deadline:
            time.sleep(0.005)
        self.assertNotEqual(self.service.status()["phase"], "running")
        self.assertFalse(self.chat_lock.locked())
        return self.service.status()

    def expected_requests(self, completed=()):
        snapshot = text_settings(self.store.effective_settings())
        entries = translation_entries(snapshot, "en", "cs")
        batches = (
            entries[offset : offset + BATCH_SIZE] for offset in range(0, len(entries), BATCH_SIZE)
        )
        return sum(
            any(entry["value"] and entry["id"] not in completed for entry in batch)
            for batch in batches
        )

    def test_translation_keeps_source_orders_variants_and_undoes_after_restart(self):
        self.store.patch_settings(
            {"jarvisMotionRepliesEn": "\n".join(f"Reply {index}" for index in range(1005))}
        )
        before = text_settings(self.store.effective_settings())
        self.service.start("en", "test-model")
        result = self.finish(timeout=60)
        self.assertEqual(result["phase"], "completed", result)
        after = text_settings(self.store.effective_settings())
        self.assertEqual(after["jarvisMotionRepliesCs"], before["jarvisMotionRepliesEn"])
        self.assertEqual(after["jarvisMotionRepliesEn"], before["jarvisMotionRepliesEn"])
        self.assertEqual(
            after["eventReactions"][0]["text"]["en"], before["eventReactions"][0]["text"]["en"]
        )
        self.assertEqual(after["remarkLibrary"], [])
        for model, history, options in self.connection.calls:
            self.assertEqual(model, "test-model")
            self.assertEqual(len(history), 1)
            self.assertEqual(options["max_output_tokens"], 16000)
            self.assertNotIn("local_tools", options)
            self.assertIn("ICU MessageFormat", options["task_instructions"])
        restored = MessageTranslation(
            Store(self.temporary.name), lambda: self.connection, self.chat_lock
        )
        self.assertTrue(restored.status()["canUndo"])
        restored.undo()
        self.assertEqual(text_settings(restored.store.effective_settings()), before)

    def test_invalid_later_batch_leaves_everything_unchanged(self):
        self.store.patch_settings(
            {"jarvisMotionRepliesEn": "\n".join(f"Reply {index}" for index in range(30))}
        )
        before = self.store.config_path.read_bytes()

        def corrupt(result):
            if len(self.connection.calls) >= 2:
                result["unexpected"] = ["Invalid"]

        self.connection.hook = corrupt
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["phase"], "error")
        self.assertEqual(self.store.config_path.read_bytes(), before)

    def test_failed_last_batch_can_resume_after_restart_without_repeating_completed_items(self):
        self.store.patch_settings(
            {"jarvisMotionRepliesEn": "\n".join(f"Reply {index}" for index in range(30))}
        )

        def corrupt(result):
            if len(self.connection.calls) >= 2:
                result["unexpected"] = ["Invalid"]

        self.connection.hook = corrupt
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["phase"], "error")
        self.assertTrue(self.service.progress_path.exists())
        self.assertEqual(len(self.connection.calls), 3)
        completed = json.loads(self.service.progress_path.read_text(encoding="utf-8"))["results"]
        first_request = json.loads(self.connection.calls[0][1][0]["content"])
        self.assertTrue({item["id"] for item in first_request["items"]} <= completed.keys())
        remaining_batches = self.expected_requests(completed)
        connection = FakeConnection()
        self.service = MessageTranslation(
            Store(self.temporary.name), lambda: connection, self.chat_lock
        )
        self.service.start("en", "test-model")
        state = self.finish()
        self.assertEqual(state["phase"], "completed", state)
        self.assertEqual(state["resumedItems"], len(completed))
        self.assertEqual(len(connection.calls), remaining_batches)
        self.assertEqual(len(state["usage"]), 3 + remaining_batches)
        for _, history, _ in connection.calls:
            batch = json.loads(history[0]["content"])["items"]
            self.assertTrue(all(item["id"] not in completed for item in batch))
        self.assertFalse(self.service.progress_path.exists())

    def test_changed_source_does_not_reuse_stale_partial_translations(self):
        self.store.patch_settings(
            {"jarvisMotionRepliesEn": "\n".join(f"Reply {index}" for index in range(30))}
        )
        self.connection.hook = lambda result: (
            result.update({"unexpected": ["Invalid"]}) if len(self.connection.calls) >= 2 else None
        )
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["phase"], "error")
        self.store.patch_settings({"jarvisMotionRepliesEn": "A changed source"})
        self.connection.hook = None
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["resumedItems"], 0)
        self.assertEqual(
            self.store.effective_settings()["jarvisMotionRepliesCs"], "A changed source"
        )

    def test_batch_schema_requires_exact_ids_and_counts(self):
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["phase"], "completed")
        for _, history, options in self.connection.calls:
            schema = options["text_format"]["schema"]
            items = json.loads(history[0]["content"])["items"]
            self.assertFalse(schema["additionalProperties"])
            self.assertEqual(set(schema["required"]), {item["id"] for item in items})
            self.assertTrue(options["text_format"]["strict"])
            for item in items:
                item_schema = schema["properties"][item["id"]]["items"]
                self.assertEqual(item_schema["type"], "string" if item.get("plain") else "object")
                if not item.get("plain"):
                    self.assertEqual(set(item_schema["properties"]), {"female", "male"})

    def test_malformed_json_is_retried_only_for_its_batch(self):
        original = self.connection.answer
        requests = self.expected_requests()

        def answer(*args, **options):
            text, usage = original(*args, **options)
            if len(self.connection.calls) == 1:
                return text + text, usage
            return text, usage

        with patch.object(self.connection, "answer", side_effect=answer):
            self.service.start("en", "test-model")
            state = self.finish()
        self.assertEqual(state["phase"], "completed", state)
        self.assertEqual(len(self.connection.calls), requests + 1)
        self.assertIn("validationError", json.loads(self.connection.calls[1][1][0]["content"]))

    def add_other_command(self):
        events = self.store.effective_settings()["eventReactions"]
        other = deepcopy(events[0])
        other.update(id="other-command", event="custom", name="Other command")
        other["phrases"] = {"cs": ["jiný povel"], "en": ["another command"]}
        events.append(other)
        self.store.patch_settings({"eventReactions": events})
        return events

    def test_equivalent_translations_within_event_are_merged_and_saved(self):
        events = self.store.effective_settings()["eventReactions"]
        events[0]["phrases"]["en"] = ["hello", "hi"]
        self.store.patch_settings(
            {
                "eventReactions": events,
                "jarvisMotionRepliesCs": "A jak bych to mohl udělat?",
                "jarvisMotionRepliesEn": "And how could I do that?",
            }
        )
        jarvis_template = "{assistantGender, select, female {A jak bych to mohla udělat?} male {A jak bych to mohl udělat?} other {A jak bych to mohl udělat?}}"

        def translate(result):
            for key in result:
                if ":phrases:" in key:
                    result[key] = ["ahoj" if key.endswith("00000") else "AHOJ!"]
                elif key.startswith("jarvis:"):
                    result[key] = [jarvis_template]

        self.connection.hook = translate
        self.service.start("en", "test-model")
        state = self.finish()
        self.assertEqual(state["phase"], "completed", state)
        self.assertEqual(state["mergedPhrases"], 1)
        self.assertEqual(state["repairRounds"], 0)
        saved = self.store.effective_settings()["eventReactions"][0]
        self.assertEqual(saved["phrases"], {"cs": ["ahoj"], "en": ["hello", "hi"]})
        saved_values = self.store.effective_settings()
        self.assertEqual(saved_values["jarvisMotionRepliesCs"], jarvis_template)
        self.assertEqual(
            format_message(saved_values["jarvisMotionRepliesCs"], {"assistantGender": "feminine"}),
            "A jak bych to mohla udělat?",
        )
        self.assertEqual(saved_values["jarvisMotionRepliesEn"], "And how could I do that?")
        self.assertTrue(state["canUndo"])
        self.service.undo()
        self.assertEqual(self.store.effective_settings()["eventReactions"], events)
        self.assertEqual(
            self.store.effective_settings()["jarvisMotionRepliesCs"], "A jak bych to mohl udělat?"
        )

    def test_cross_event_collisions_repair_only_commands_and_preserve_other_translations(self):
        events = self.add_other_command()
        requests = self.expected_requests()

        def translate(result):
            payload = json.loads(self.connection.calls[-1][1][0]["content"])
            repairing = payload.get("task") == "repair_trigger_collisions"
            for item in payload["items"]:
                if ":phrases:" in item["id"]:
                    result[item["id"]] = [item["value"][0] if repairing else "společný povel"]
            if repairing:
                self.assertTrue(all(":phrases:" in item["id"] for item in payload["items"]))
                self.assertEqual(len(payload["events"]), 2)
                self.assertTrue(payload["conflicts"])
                self.assertTrue(all("eventType" in item["context"] for item in payload["items"]))

        self.connection.hook = translate
        self.service.start("en", "test-model")
        state = self.finish()
        self.assertEqual(state["phase"], "completed", state)
        self.assertEqual(state["repairRounds"], 1)
        self.assertEqual(state["conflicts"], [])
        self.assertEqual(len(self.connection.calls), requests + 1)
        saved = self.store.effective_settings()
        self.assertEqual(saved["jarvisMotionRepliesCs"], saved["jarvisMotionRepliesEn"])
        self.assertEqual(saved["eventReactions"][0]["phrases"]["cs"], events[0]["phrases"]["en"])

    def test_unresolved_cross_event_collisions_are_bounded_and_never_saved(self):
        self.add_other_command()
        before = self.store.config_path.read_bytes()
        requests = self.expected_requests()

        def collide(result):
            for key in result:
                if ":phrases:" in key:
                    result[key] = ["společný povel"]

        self.connection.hook = collide
        self.service.start("en", "test-model")
        state = self.finish()
        self.assertEqual(state["phase"], "error")
        self.assertEqual(state["repairRounds"], 2)
        self.assertEqual(len(self.connection.calls), requests + 2)
        self.assertEqual(
            state["conflicts"][0]["eventIds"],
            sorted([self.store.effective_settings()["eventReactions"][0]["id"], "other-command"]),
        )
        self.assertEqual(self.store.config_path.read_bytes(), before)
        self.assertFalse(state["canUndo"])

    def test_cancellation_during_repair_keeps_saved_texts(self):
        self.add_other_command()
        before = self.store.config_path.read_bytes()

        def translate(result):
            payload = json.loads(self.connection.calls[-1][1][0]["content"])
            if payload.get("task") == "repair_trigger_collisions":
                self.service.cancel()
            else:
                for key in result:
                    if ":phrases:" in key:
                        result[key] = ["společný povel"]

        self.connection.hook = translate
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["phase"], "cancelled")
        self.assertEqual(self.store.config_path.read_bytes(), before)

    def test_deduplication_respects_all_gender_branches(self):
        snapshot = text_settings(self.store.effective_settings())
        snapshot["eventReactions"][0]["phrases"]["en"] = ["first", "second", "third"]
        entries = translation_entries(snapshot, "en", "cs")
        results = {entry["id"]: entry["value"] for entry in entries}
        phrases = [entry for entry in entries if ":phrases:" in entry["id"]]
        first = "{userGender, select, female {přišla jsem} male {přišel jsem} other {jsem tady}}"
        second = (
            "{userGender, select, other {jsem tady!} male {přišel jsem!} female {přišla jsem!}}"
        )
        third = "{userGender, select, female {už jsem tu} male {přišel jsem} other {jsem tu}}"
        for entry, phrase in zip(phrases, (first, second, third)):
            results[entry["id"]] = [phrase]
        prepared, merged = prepare_translations(snapshot, "en", entries, results)
        self.assertEqual(merged, 1)
        self.assertEqual(prepared["eventReactions"][0]["phrases"]["cs"], [first, third])
        self.assertEqual(phrase_conflicts(prepared["eventReactions"], "cs"), [])
        for entry, phrase in zip(phrases, ("hello {user}", "hello {assistant}", "hello '{user}'")):
            results[entry["id"]] = [phrase]
        prepared, merged = prepare_translations(snapshot, "en", entries, results)
        self.assertEqual(
            merged, 0, "Unknown name arguments must never make distinct commands equivalent"
        )
        other = deepcopy(prepared["eventReactions"][0])
        other["id"] = "other-command"
        other["phrases"]["cs"] = ["přišel jsem"]
        prepared["eventReactions"][0]["phrases"]["cs"] = [first]
        conflicts = phrase_conflicts([*prepared["eventReactions"], other], "cs")
        self.assertTrue(any(conflict["phrase"] == "prisel jsem" for conflict in conflicts))

    def test_concurrent_edits_are_preserved(self):
        self.connection.hook = lambda result: self.store.patch_settings(
            {"jarvisMotionRepliesCs": "New manual edit"}
        )
        self.service.start("en", "test-model")
        # The concurrent settings edit writes a database backup before the job can finish.
        state = self.finish(timeout=30)
        self.assertEqual(state["phase"], "error")
        self.assertIn("changed during translation", state["error"])
        self.assertEqual(
            self.store.effective_settings()["jarvisMotionRepliesCs"], "New manual edit"
        )

    def test_cancel_does_not_commit(self):
        before = self.store.config_path.read_bytes()
        self.connection.hook = lambda result: self.service.cancel()
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["phase"], "cancelled")
        self.assertEqual(self.store.config_path.read_bytes(), before)

    def test_undo_protects_new_manual_edits(self):
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["phase"], "completed")
        self.store.patch_settings({"jarvisMotionRepliesCs": "Manual edit after generation"})
        with self.assertRaisesRegex(ValueError, "overwrite those edits"):
            self.service.undo()

    def test_empty_sources_clear_targets_without_restoring_defaults(self):
        events = self.store.effective_settings()["eventReactions"]
        events[0]["text"]["en"] = []
        remark = deepcopy(self.store.defaults["settings"]["remarkLibrary"][0])
        remark["text"] = {"cs": "Previous text", "en": ""}
        self.store.patch_settings(
            {"eventReactions": events, "jarvisMotionRepliesEn": "", "remarkLibrary": [remark]}
        )
        self.service.start("en", "test-model")
        self.assertEqual(self.finish()["phase"], "completed")
        values = self.store.effective_settings()
        self.assertEqual(values["eventReactions"][0]["text"]["cs"], [])
        self.assertEqual(values["jarvisMotionRepliesCs"], "")
        self.assertEqual(values["remarkLibrary"][0]["text"], {"cs": "", "en": ""})

    def test_placeholder_validation_and_lock(self):
        entry = {"id": "item", "value": ["Hello {user}"], "maxLength": 1000}
        for result in (
            {"item": ["Hello {assistant}"]},
            {"item": ["{assistantGender, select, female {Hi}}"]},
            {"item": ["Hi\n{user}"]},
        ):
            with self.assertRaises(ValueError):
                validate_result([entry], result)
        self.chat_lock.acquire()
        with self.assertRaises(ValueError):
            self.service.start("en", "test-model")
        self.chat_lock.release()
        self.assertEqual(self.connection.calls, [])

    def test_placeholders_are_preserved_in_each_gender_branch(self):
        entry = {"id": "item", "value": ["Hello {user}"], "maxLength": 1000}
        with self.assertRaisesRegex(ValueError, "changed named placeholders"):
            validate_result(
                [entry],
                {
                    "item": [
                        "{userGender, select, female {Hello {user}} male {Hello} other {Welcome}}"
                    ]
                },
            )

    def test_local_translation_does_not_open_the_chatgpt_connection(self):
        from mika import server

        with (
            patch.object(server, "DATA", self.store),
            patch.object(server, "MESSAGE_TRANSLATION", None),
            patch.object(server, "CHAT_LOCK", self.chat_lock),
            patch.object(server, "auth", side_effect=ValueError("Unreadable connection")) as auth,
        ):
            self.service = server.message_translation()
            self.assertEqual(self.service.status()["phase"], "idle")
            self.service.start("en", "test-model", self.connection, "ollama")
            self.assertEqual(self.finish()["phase"], "completed")
            auth.assert_not_called()

    def test_http_routes_require_token_and_share_background_job(self):
        from mika import server
        from urllib.error import HTTPError
        from urllib.request import Request, urlopen

        self.store.patch_settings({"onlineAccess": "adult"})
        with (
            patch.object(server, "DATA", self.store),
            patch.object(server, "MESSAGE_TRANSLATION", self.service),
        ):
            http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{http.server_port}/api/settings/translation"
            try:
                payload = json.dumps(
                    {"action": "start", "source": "en", "model": "test-model"}
                ).encode()
                with self.assertRaises(HTTPError) as rejected:
                    urlopen(Request(base, data=payload), timeout=10)
                self.assertEqual(rejected.exception.code, 403)
                self.assertEqual(self.connection.calls, [])
                with urlopen(
                    Request(
                        base,
                        data=payload,
                        headers={
                            "X-Local-Token": server.APP_TOKEN,
                            "Content-Type": "application/json",
                        },
                    ),
                    timeout=10,
                ) as response:
                    self.assertEqual(response.status, 200)
                self.assertEqual(self.finish()["phase"], "completed")
                with urlopen(base, timeout=10) as response:
                    self.assertEqual(json.load(response)["phase"], "completed")
            finally:
                http.shutdown()
                http.server_close()

    def test_failed_save_keeps_configuration(self):
        before = self.store.config_path.read_bytes()
        with patch.object(self.store, "patch_settings", side_effect=OSError("Test disk failure")):
            self.service.start("en", "test-model")
            self.assertEqual(self.finish()["phase"], "error")
        self.assertEqual(self.store.config_path.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
