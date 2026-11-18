"""Persistent state definitions survive storage without built-in content."""

from copy import deepcopy
from pathlib import Path
import tempfile
import unittest

from mika.config_defaults import load_defaults
from mika.state_config import validate_states
from mika.storage import Store


def definition():
    return {
        "id": "authored-state",
        "name": "Authored state",
        "animation": "custom-animation",
        "startEvents": ["custom-start"],
        "endEvents": ["custom-end"],
        "disableRemarks": True,
        "disableIdle": True,
    }


class CompanionStates(unittest.TestCase):
    def test_empty_defaults_and_authored_library_survive_restart(self):
        self.assertEqual(load_defaults()["settings"]["companionStates"], [])
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            store = Store(directory)
            original = store.config_path.read_bytes()
            self.assertEqual(store.effective_settings()["companionStates"], [])
            self.assertEqual(store.config_path.read_bytes(), original)
            item = definition()
            store.patch_settings({"companionStates": [item]})
            self.assertEqual(Store(directory).effective_settings()["companionStates"], [item])
            item.update(animation="", startEvents=[], endEvents=[], disableIdle=False)
            store.patch_settings({"companionStates": [item]})
            self.assertEqual(Store(directory).effective_settings()["companionStates"], [item])
            store.patch_settings({"companionStates": []})
            self.assertEqual(Store(directory).effective_settings()["companionStates"], [])

    def test_invalid_or_ambiguous_definitions_are_rejected(self):
        for change in (
            {"id": "../unsafe"},
            {"name": " "},
            {"name": "line\nbreak"},
            {"animation": "../animation"},
            {"disableIdle": 1},
            {"disableRemarks": None},
            {"startEvents": ["event", "event"]},
            {"endEvents": ["custom-start"]},
            {"startEvents": [None]},
            {"unknown": True},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                validate_states([{**definition(), **change}])
        other = deepcopy(definition())
        with self.assertRaises(ValueError):
            validate_states([definition(), other])
        other["id"] = "another-state"
        with self.assertRaises(ValueError):
            validate_states([definition(), other])
        other["startEvents"] = ["another-start"]
        validate_states([definition(), other])


if __name__ == "__main__":
    unittest.main()
