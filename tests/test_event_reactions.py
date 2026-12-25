"""Unified event definitions and trigger ownership."""

from copy import deepcopy
from pathlib import Path
import tempfile
import unittest
import json
import threading
from unittest.mock import patch
from urllib.request import Request, urlopen
from mika import server
from mika.config_defaults import load_defaults
from mika.reaction_config import validate_reactions
from mika.storage import Store


class EventReactions(unittest.TestCase):
    def test_tool_phrase_collisions_respect_context_and_shared_commands(self):
        from mika.message_translation import phrase_conflicts

        templates = {item["event"]: item for item in load_defaults()["settings"]["eventReactions"]}
        photo = deepcopy(templates["photo-capture"])
        dictation = deepcopy(templates["dictation-pause"])
        shared = deepcopy(templates["work-copy"])
        for item in (photo, dictation, shared):
            item["phrases"] = {"cs": ["proveď akci"], "en": []}
        validate_reactions([photo, dictation])
        self.assertEqual(phrase_conflicts([photo, dictation], "cs"), [])
        with self.assertRaisesRegex(ValueError, "already assigned"):
            validate_reactions([photo, dictation, shared])
        self.assertTrue(phrase_conflicts([photo, dictation, shared], "cs"))

    def test_work_tool_defaults_preserve_existing_and_explicit_empty_events(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            store = Store(directory)
            existing = deepcopy(
                next(item for item in store.resolved_events() if item["event"] == "photo-open")
            )
            existing["phrases"] = {"cs": ["moje kamera"], "en": []}
            store.patch_settings({"eventReactions": [existing]})
            resolved = store.resolved_events()
            self.assertEqual(resolved[0], existing)
            self.assertTrue(any(item["event"] == "work-copy" for item in resolved))
            copy = next(item for item in resolved if item["event"] == "work-copy")
            copy["phrases"] = {"cs": [], "en": []}
            store.patch_settings({"eventReactions": resolved})
            self.assertEqual(
                next(
                    item
                    for item in Store(directory).resolved_events()
                    if item["event"] == "work-copy"
                )["phrases"],
                {"cs": [], "en": []},
            )
            store.patch_settings({"eventReactions": []})
            self.assertEqual(Store(directory).resolved_events(), [])

    def test_legacy_model_metadata_inherits_defaults_and_preserves_explicit_overrides(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            store = Store(directory)
            photo = deepcopy(
                next(item for item in store.resolved_events() if item["event"] == "photo-open")
            )
            del photo["modelCallable"]
            del photo["modelDescription"]
            photo["id"] = "my-camera"
            photo["text"] = {"cs": [], "en": []}
            store.patch_settings({"eventReactions": [photo]})
            resolved = Store(directory).resolved_events()[0]
            self.assertTrue(resolved["modelCallable"])
            self.assertIn("camera", resolved["modelDescription"])
            self.assertEqual(resolved["text"], photo["text"])
            resolved.update(modelCallable=False, modelDescription="")
            store.patch_settings({"eventReactions": [resolved]})
            self.assertEqual(Store(directory).resolved_events()[0], resolved)

    def test_new_conversation_defaults_preserve_existing_phrase_and_edits(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            store = Store(directory)
            existing = deepcopy(store.resolved_events()[0])
            existing.update(id="custom-conversation", event="custom", name="My command")
            existing["phrases"] = {"cs": ["Nový rozhovor!"], "en": []}
            store.patch_settings({"eventReactions": [existing]})
            events = store.resolved_events()
            self.assertEqual(events[0], existing)
            new = next(item for item in events if item["event"] == "conversation-new")
            self.assertEqual(new["phrases"], {"cs": [], "en": ["new conversation"]})
            new.update(enabled=False, phrases={"cs": [], "en": []})
            store.patch_settings({"eventReactions": events})
            self.assertEqual(
                next(item for item in store.resolved_events() if item["event"] == new["event"]),
                new,
            )

    def test_equivalent_phrases_within_one_event_are_not_ambiguous(self):
        item = deepcopy(load_defaults()["settings"]["eventReactions"][0])
        item["phrases"] = {"cs": ["ahoj", "AHOJ!", "ahoj"], "en": []}
        validate_reactions([item])
        other = deepcopy(item)
        other.update(id="other-command", event="custom", name="Other command")
        with self.assertRaisesRegex(ValueError, "already assigned"):
            validate_reactions([item, other])

    def test_daily_briefing_defaults_preserve_existing_phrases_and_empty_values(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            store = Store(directory)
            existing = deepcopy(store.resolved_events()[0])
            existing.update(id="custom-briefing", event="custom", name="My command")
            existing["phrases"] = {"cs": ["Přehled dne!"], "en": []}
            store.patch_settings({"eventReactions": [existing]})
            events = store.resolved_events()
            self.assertEqual(events[0], existing)
            briefing = next(item for item in events if item["event"] == "daily-briefing")
            self.assertNotIn("přehled dne", briefing["phrases"]["cs"])
            self.assertIn("přečti mi přehled dne", briefing["phrases"]["cs"])
            briefing["phrases"] = {"cs": [], "en": []}
            store.patch_settings({"eventReactions": events})
            self.assertEqual(
                next(
                    item
                    for item in Store(directory).resolved_events()
                    if item["id"] == briefing["id"]
                ),
                briefing,
            )

    def test_voice_input_event_rename_preserves_settings_and_state_links(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        for identifier in ("question-end", "authored-question-event"):
            with (
                self.subTest(identifier=identifier),
                tempfile.TemporaryDirectory(dir=output) as directory,
            ):
                store = Store(directory)
                config = store.settings()
                event = deepcopy(
                    next(
                        item
                        for item in store.resolved_events()
                        if item["event"] == "question-input-completed"
                    )
                )
                event.update(id=identifier, event="question-end", enabled=False)
                event["text"] = {"cs": [], "en": ["Voice input received."]}
                event["phrases"] = {"cs": [], "en": []}
                config["values"]["eventReactions"] = [event]
                states = [
                    {
                        "id": "listening-state",
                        "name": "Listening",
                        "animation": "",
                        "startEvents": [identifier],
                        "endEvents": ["wake"],
                        "disableRemarks": True,
                        "disableIdle": False,
                    },
                    {
                        "id": "waiting-state",
                        "name": "Waiting",
                        "animation": "",
                        "startEvents": ["wake"],
                        "endEvents": [identifier],
                        "disableRemarks": False,
                        "disableIdle": True,
                    },
                ]
                config["values"]["companionStates"] = states
                store.config_path.write_text(json.dumps(config), encoding="utf-8")
                migrated = Store(directory)
                expected_id = (
                    "question-input-completed" if identifier == "question-end" else identifier
                )
                expected = {**event, "id": expected_id, "event": "question-input-completed"}
                self.assertEqual(migrated.resolved_events()[0], expected)
                self.assertEqual(
                    {item["event"] for item in migrated.resolved_events()[1:]},
                    {
                        "conversation-new",
                        "daily-briefing",
                        "recording-warning",
                        "recording-limit",
                        "codex-limit",
                        "development-draft",
                        "development-start",
                        "elevenlabs-limit",
                        "knowledge-changed",
                        "photo-retake",
                        "playback-artist",
                        "playback-next",
                        "playback-pause",
                        "playback-play",
                        "playback-previous",
                        "playback-stop",
                        "dictation-close",
                        "dictation-new",
                        "dictation-open",
                        "dictation-pause",
                        "dictation-read",
                        "dictation-resume",
                        "work-attach",
                        "work-close",
                        "work-copy",
                        "work-help",
                        "work-undo",
                    }
                    | {
                        item["event"]
                        for item in migrated.defaults["settings"]["eventReactions"]
                        if item["event"].startswith("visual-")
                    },
                )
                self.assertEqual(migrated.resolved_states()[0]["startEvents"], [expected_id])
                self.assertEqual(migrated.resolved_states()[1]["endEvents"], [expected_id])
                saved = migrated.config_path.read_bytes()
                self.assertEqual(Store(directory).resolved_events(), migrated.resolved_events())
                self.assertEqual(migrated.config_path.read_bytes(), saved)

    def test_saved_sound_assignment_survives_storage_and_can_be_cleared(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            event = deepcopy(load_defaults()["settings"]["eventReactions"][0])
            event["vocalReaction"] = "laughter"
            store = Store(directory)
            store.patch_settings({"eventReactions": [event]})
            self.assertEqual(Store(directory).resolved_events()[0], event)
            event["vocalReaction"] = ""
            store.patch_settings({"eventReactions": [event]})
            self.assertEqual(Store(directory).resolved_events()[0], event)

    def test_large_authored_library_can_be_saved_over_http(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            items = deepcopy(store.defaults["settings"]["eventReactions"])
            for item in items[:5]:
                item["text"] = {"cs": ["x" * 1000] * 20, "en": ["y" * 1000] * 20}
            payload = json.dumps({"values": {"eventReactions": items}}).encode()
            self.assertGreater(len(payload), 160000)
            with patch.object(server, "DATA", store):
                http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
                threading.Thread(target=http.serve_forever, daemon=True).start()
                try:
                    request = Request(
                        f"http://127.0.0.1:{http.server_port}/api/settings",
                        data=payload,
                        headers={
                            "Content-Type": "application/json",
                            "X-Local-Token": server.APP_TOKEN,
                        },
                    )
                    with urlopen(request, timeout=10) as response:
                        self.assertEqual(response.status, 200)
                    self.assertEqual(store.resolved_events(), items)
                finally:
                    http.shutdown()
                    http.server_close()

    def test_defaults_and_explicit_empty_values_survive_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            original = store.config_path.read_bytes()
            items = store.public_settings()["eventDefinitions"]
            validate_reactions(items)
            self.assertEqual(store.config_path.read_bytes(), original)
            self.assertNotIn("eventReactions", store.settings()["values"])
            items[0]["text"]["cs"] = []
            items[0]["animations"] = []
            store.patch_settings({"eventReactions": items})
            self.assertEqual(Store(directory).effective_settings()["eventReactions"], items)
            store.patch_settings({"eventReactions": []})
            self.assertEqual(Store(directory).public_settings()["eventDefinitions"], [])

    def test_duplicate_functions_phrases_and_invalid_fields_are_rejected(self):
        items = load_defaults()["settings"]["eventReactions"]
        for patch in (
            {"cooldown": True},
            {"cooldown": 3601},
            {"event": []},
            {"enabled": 1},
            {"modelCallable": 1},
            {"modelDescription": "bad\ntext"},
            {"modelDescription": "x" * 1001},
            {"animations": ["../file"]},
            {"name": "Editable system name"},
            {"text": {"cs": ["a\nb"], "en": []}},
        ):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                validate_reactions([{**deepcopy(items[0]), **patch}])
        with self.assertRaises(ValueError):
            validate_reactions([items[0], {**items[0], "id": "duplicate"}])
        custom = deepcopy(next(item for item in items if item["event"] == "custom"))
        other = deepcopy(custom)
        other["id"] = "other"
        with self.assertRaises(ValueError):
            validate_reactions([custom, other])
        other["phrases"] = {"cs": [], "en": []}
        validate_reactions([custom, other])


if __name__ == "__main__":
    unittest.main()
