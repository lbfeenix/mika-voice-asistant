"""Persistent state definitions survive storage without built-in content."""

from copy import deepcopy
from pathlib import Path
import json
import tempfile
import unittest
from unittest.mock import patch

from mika.config_defaults import load_defaults
from mika.state_config import validate_states, bundled_states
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
    @classmethod
    def setUpClass(cls):
        Path("test-output").mkdir(exist_ok=True)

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
            {"entryAnimation": "../animation"},
            {"exitAnimation": None},
            {"entryDuration": -1},
            {"exitDuration": 61},
            {"entryDuration": True},
            {"exitDuration": float("nan")},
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

    def test_transition_settings_persist_and_legacy_states_remain_valid(self):
        item = {
            **definition(),
            "entryAnimation": "sit-down",
            "exitAnimation": "stand-up",
            "entryDuration": 0,
            "exitDuration": 2.5,
        }
        validate_states([item])
        with tempfile.TemporaryDirectory(dir="test-output") as directory:
            store = Store(directory)
            store.patch_settings({"companionStates": [item]})
            self.assertEqual(Store(directory).public_settings()["stateDefinitions"], [item])

    def test_catalog_fallback_preserves_edits_and_explicit_removal(self):
        item = {**definition(), "id": "builtin-sitting"}
        with tempfile.TemporaryDirectory(dir="test-output") as directory:
            root = Path(directory)
            catalog = root / "web/assets/states/catalog.json"
            catalog.parent.mkdir(parents=True)
            catalog.write_text(json.dumps({"states": [item]}), encoding="utf-8")
            self.assertEqual(bundled_states(root), [item])
            with patch("mika.storage.bundled_states", return_value=[item]):
                store = Store(root / "user")
                self.assertEqual(store.effective_settings()["companionStates"], [item])
                self.assertEqual(store.public_settings()["stateDefinitions"], [item])
                edited = {**item, "animation": "", "name": "Edited"}
                store.patch_settings({"companionStates": [edited]})
                self.assertEqual(Store(root / "user").resolved_states(), [edited])
                store.patch_settings({"companionStates": []})
                self.assertEqual(Store(root / "user").resolved_states(), [])
            catalog.write_text(json.dumps({"states": [definition()]}), encoding="utf-8")
            with self.assertRaises(ValueError):
                bundled_states(root)


if __name__ == "__main__":
    unittest.main()
