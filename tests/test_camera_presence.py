"""Camera settings and event assignments preserve explicit user overrides."""

from copy import deepcopy
from pathlib import Path
import tempfile
import json
import unittest

from mika.config_defaults import load_defaults
from mika.reaction_config import validate_reactions
from mika.storage import Store, validated_settings
from mika.camera_config import validate_camera_commands


ADDED_SYSTEM_EVENTS = {
    "codex-limit",
    "conversation-new",
    "daily-briefing",
    "development-draft",
    "development-start",
    "dictation-close",
    "dictation-new",
    "dictation-open",
    "dictation-pause",
    "dictation-read",
    "dictation-resume",
    "elevenlabs-limit",
    "knowledge-changed",
    "photo-cancel",
    "photo-capture",
    "photo-open",
    "photo-retake",
    "playback-artist",
    "playback-next",
    "playback-pause",
    "playback-play",
    "playback-previous",
    "playback-stop",
    "recording-limit",
    "recording-warning",
    "visual-close",
    "visual-knowledge",
    "visual-memory",
    "visual-projects",
    "visual-topics",
    "visual-world",
    "visual-world-context",
    "visual-world-next",
    "visual-zoom-in",
    "visual-zoom-out",
    "work-attach",
    "work-close",
    "work-copy",
    "work-help",
    "work-undo",
}


class CameraPresenceTests(unittest.TestCase):
    def test_default_commands_migrate_into_an_existing_partial_library_once(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        defaults = load_defaults()["settings"]["eventReactions"]
        opening = deepcopy(next(item for item in defaults if item["event"] == "photo-open"))
        opening["phrases"] = {"cs": [], "en": ["start my camera"]}
        opening["text"]["en"] = ["Camera ready."]
        with tempfile.TemporaryDirectory(dir=output) as directory:
            path = Path(directory) / "config.json"
            path.write_text(
                json.dumps({"version": 1, "revision": 0, "values": {"eventReactions": [opening]}}),
                encoding="utf-8",
            )
            store = Store(directory)
            events = {item["event"]: item for item in store.resolved_events()}
            self.assertEqual(set(events), ADDED_SYSTEM_EVENTS)
            self.assertEqual(
                events["photo-open"]["phrases"]["cs"], self.legacy_commands()["open"]["cs"]
            )
            self.assertEqual(events["photo-open"]["phrases"]["en"], ["start my camera"])
            self.assertEqual(events["photo-open"]["text"], opening["text"])
            self.assertEqual(events["photo-capture"]["phrases"], self.legacy_commands()["capture"])
            retake = next(item for item in defaults if item["event"] == "photo-retake")
            self.assertEqual(events["photo-retake"]["phrases"], retake["phrases"])
            for item in events.values():
                item["phrases"] = {"cs": [], "en": []}
            cleared = list(events.values())
            store.patch_settings({"eventReactions": cleared})
            restored = Store(directory)
            self.assertEqual(restored.resolved_events(), cleared)
            self.assertEqual(restored.settings()["revision"], store.settings()["revision"])

    def test_old_explicit_empty_library_stays_empty(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            path = Path(directory) / "config.json"
            path.write_text(
                json.dumps({"version": 1, "revision": 0, "values": {"eventReactions": []}}),
                encoding="utf-8",
            )
            self.assertEqual(Store(directory).resolved_events(), [])

    @staticmethod
    def legacy_commands():
        return {
            item["event"].removeprefix("photo-"): deepcopy(item["phrases"])
            for item in load_defaults()["settings"]["eventReactions"]
            if item["event"] in {"photo-open", "photo-capture", "photo-cancel"}
        }

    def test_legacy_commands_migrate_once_and_preserve_event_edits(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        for authored in (False, True):
            with (
                self.subTest(authored=authored),
                tempfile.TemporaryDirectory(dir=output) as directory,
            ):
                commands = self.legacy_commands()
                commands["open"]["cs"] = []
                commands["capture"]["en"] = ["snap an image"]
                values = {"cameraCommands": commands}
                if authored:
                    events = deepcopy(load_defaults()["settings"]["eventReactions"])
                    for item in events:
                        if item["event"] in {"photo-open", "photo-capture", "photo-cancel"}:
                            item["phrases"] = {"cs": [], "en": []}
                        if item["event"] == "photo-cancel":
                            item["phrases"]["en"] = ["dismiss my camera"]
                    values["eventReactions"] = events
                path = Path(directory) / "config.json"
                path.write_text(
                    json.dumps({"version": 1, "revision": 0, "values": values}), encoding="utf-8"
                )
                store = Store(directory)
                events = {item["event"]: item for item in store.resolved_events()}
                self.assertEqual(events["photo-open"]["phrases"]["cs"], [])
                self.assertEqual(events["photo-capture"]["phrases"]["en"], ["snap an image"])
                if authored:
                    self.assertEqual(events["photo-cancel"]["phrases"]["en"], ["dismiss my camera"])
                self.assertNotIn("cameraCommands", store.settings()["values"])
                store.patch_settings({"eventReactions": []})
                self.assertEqual(Store(directory).resolved_events(), [])

    def test_photo_commands_validation_and_explicit_empty_phrases(self):
        commands = self.legacy_commands()
        commands["open"]["cs"] = []
        validate_camera_commands(commands)
        self.assertEqual(
            validated_settings({"cameraCommands": commands})["cameraCommands"], commands
        )
        for invalid in (
            {},
            {**commands, "other": {}},
            {**commands, "capture": {"cs": ["x" * 81], "en": []}},
            {**commands, "cancel": commands["capture"]},
        ):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                validate_camera_commands(invalid)

    def test_settings_validation(self):
        values = {
            "cameraEnabled": True,
            "cameraHeadTracking": True,
            "cameraHeadTurnStrength": 200,
            "cameraDevice": "",
            "cameraArrivalSeconds": 2,
            "cameraDepartureSeconds": 10,
            "cameraConfidence": 0.5,
        }
        self.assertEqual(validated_settings(values), values)
        self.assertEqual(
            validated_settings({"cameraHeadTurnStrength": 0})["cameraHeadTurnStrength"], 0
        )
        for key, invalid in (
            ("cameraEnabled", 1),
            ("cameraHeadTracking", "true"),
            ("cameraHeadTurnStrength", True),
            ("cameraHeadTurnStrength", 40.5),
            ("cameraHeadTurnStrength", -1),
            ("cameraHeadTurnStrength", 201),
            ("cameraDevice", None),
            ("cameraArrivalSeconds", True),
            ("cameraArrivalSeconds", 0),
            ("cameraDepartureSeconds", 3601),
            ("cameraConfidence", float("nan")),
            ("cameraConfidence", 1.1),
        ):
            with self.subTest(key=key, invalid=invalid), self.assertRaises(ValueError):
                validated_settings({key: invalid})

    def test_events_and_authored_lists(self):
        defaults = load_defaults()["settings"]
        events = [
            item for item in defaults["eventReactions"] if item["event"].startswith("person-")
        ]
        self.assertEqual({item["event"] for item in events}, {"person-present", "person-absent"})
        validate_reactions(events)
        self.assertFalse(defaults["cameraEnabled"])
        self.assertFalse(defaults["cameraHeadTracking"])
        self.assertEqual(defaults["cameraHeadTurnStrength"], 50)
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            store = Store(directory)
            authored = deepcopy(events[:1])
            authored[0]["text"] = {"cs": [], "en": ["Welcome back."]}
            commands = self.legacy_commands()
            commands["open"]["cs"] = []
            store.patch_settings(
                {
                    "eventReactions": authored,
                    "cameraDevice": "",
                    "cameraHeadTracking": True,
                    "cameraHeadTurnStrength": 200,
                    "cameraCommands": commands,
                }
            )
            restored = Store(directory)
            events = {item["event"]: item for item in restored.resolved_events()}
            self.assertEqual(events.pop(authored[0]["event"]), authored[0])
            self.assertEqual(set(events), ADDED_SYSTEM_EVENTS)
            self.assertEqual(restored.effective_settings()["cameraDevice"], "")
            self.assertTrue(restored.effective_settings()["cameraHeadTracking"])
            self.assertEqual(restored.effective_settings()["cameraHeadTurnStrength"], 200)
            self.assertNotIn("cameraCommands", restored.settings()["values"])
            store.patch_settings({"eventReactions": []})
            self.assertEqual(Store(directory).resolved_events(), [])


if __name__ == "__main__":
    unittest.main()
