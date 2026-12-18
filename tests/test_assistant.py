import tempfile
import unittest
from mika.storage import Store, validated_settings
from mika.assistant_context import assistant_from_settings, assistant_instructions


class AssistantPersona(unittest.TestCase):
    def test_identity_persists_separately_from_user(self):
        values = {
            "profileName": "Anno",
            "profileEnabled": False,
            "assistantEnabled": True,
            "assistantName": "Mika",
            "assistantRole": "Virtuální společnice",
            "assistantGender": "feminine",
            "assistantPersona": "Klidná a přímá.\nS jemným humorem.",
        }
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            store.patch_settings(values)
            reopened = Store(directory)
            persona = assistant_from_settings(reopened.settings()["values"])
            self.assertEqual(persona["name"], "Mika")
            self.assertIn("feminine grammatical forms", persona["self_expression"])
            self.assertNotIn("Anno", assistant_instructions(persona))
            self.assertIn("not the user", assistant_instructions(persona))
            reopened.patch_settings({"assistantEnabled": False})
            self.assertEqual(assistant_from_settings(reopened.settings()["values"]), {})
            self.assertEqual(reopened.settings()["values"]["assistantName"], "Mika")
            reopened.patch_settings(
                {"assistantEnabled": True, "assistantName": "", "assistantGender": "masculine"}
            )
            updated = assistant_from_settings(reopened.settings()["values"])
            self.assertNotIn("name", updated)
            self.assertIn("masculine grammatical forms", updated["self_expression"])

    def test_empty_and_invalid(self):
        self.assertIn("feminine grammatical forms", assistant_from_settings({})["self_expression"])
        self.assertEqual(assistant_instructions({}), "")
        for values in [
            {"assistantGender": "bad"},
            {"assistantName": "x" * 81},
            {"assistantRole": "x" * 301},
            {"assistantPersona": "x" * 2001},
            {"assistantName": "a\nb"},
            {"assistantEnabled": "true"},
        ]:
            with self.subTest(values=values), self.assertRaises(ValueError):
                validated_settings(values)
