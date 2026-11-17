"""Camera settings and event assignments preserve explicit user overrides."""

from copy import deepcopy
from pathlib import Path
import tempfile
import unittest

from mika.config_defaults import load_defaults
from mika.reaction_config import validate_reactions
from mika.storage import Store, validated_settings
from mika.camera_config import validate_camera_commands


class CameraPresenceTests(unittest.TestCase):
    def test_photo_commands_validation_and_explicit_empty_phrases(self):
        commands = deepcopy(load_defaults()["settings"]["cameraCommands"])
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
            "cameraDevice": "",
            "cameraArrivalSeconds": 2,
            "cameraDepartureSeconds": 10,
            "cameraConfidence": 0.5,
        }
        self.assertEqual(validated_settings(values), values)
        for key, invalid in (
            ("cameraEnabled", 1),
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
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            store = Store(directory)
            authored = deepcopy(events[:1])
            authored[0]["text"] = {"cs": [], "en": ["Welcome back."]}
            commands = deepcopy(defaults["cameraCommands"])
            commands["open"]["cs"] = []
            store.patch_settings(
                {
                    "eventReactions": authored,
                    "cameraDevice": "",
                    "cameraCommands": commands,
                }
            )
            restored = Store(directory)
            self.assertEqual(restored.resolved_events(), authored)
            self.assertEqual(restored.effective_settings()["cameraDevice"], "")
            self.assertEqual(restored.effective_settings()["cameraCommands"]["open"]["cs"], [])
            store.patch_settings({"eventReactions": []})
            self.assertEqual(Store(directory).resolved_events(), [])


if __name__ == "__main__":
    unittest.main()
