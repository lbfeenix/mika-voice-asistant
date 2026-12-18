import tempfile
import unittest
from mika.storage import Store, validated_settings
from mika.profile_context import profile_from_settings, profile_instructions


class BasicProfile(unittest.TestCase):
    def test_preferences_persist_and_clear(self):
        values = {
            "profileEnabled": True,
            "profileDisplayName": "Anna",
            "profileName": "Anno",
            "profileAddress": "informal",
            "profileResponseLength": "brief",
            "profileGender": "masculine",
            "profileAbout": "Baví mě 3D tisk.\nUčím se programovat.",
            "profileInstructions": "Používej krátké odstavce.\nVysvětluj pojmy.",
        }
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            store.patch_settings(values)
            reopened = Store(directory)
            profile = profile_from_settings(reopened.settings()["values"])
            self.assertEqual(profile["name"], "Anna")
            self.assertEqual(profile["address"], "Anno")
            self.assertEqual(profile["form_of_address"], "informal")
            self.assertIn("masculine grammatical forms", profile["user_gender"])
            self.assertIn("Do not confuse it with the gender", profile_instructions(profile))
            self.assertEqual(profile["response_length"], "very brief, suitable for listening")
            self.assertIn("3D tisk", profile["about_user"])
            self.assertIn("Anno", profile_instructions(profile))
            reopened.patch_settings({"profileName": ""})
            self.assertNotIn("address", profile_from_settings(reopened.settings()["values"]))
            reopened.patch_settings({"profileEnabled": False})
            self.assertEqual(profile_from_settings(reopened.settings()["values"]), {})
            self.assertEqual(
                reopened.settings()["values"]["profileAbout"],
                values["profileAbout"],
                "Disable must preserve editable fields",
            )

    def test_empty_and_invalid_profile(self):
        self.assertIn("masculine grammatical forms", profile_from_settings({})["user_gender"])
        self.assertEqual(profile_instructions({}), "")
        for values in [
            {"profileDisplayName": "x" * 81},
            {"profileDisplayName": "name\nnew line"},
            {"profileName": "x" * 81},
            {"profileAbout": "x" * 2001},
            {"profileInstructions": "x" * 3001},
            {"profileAddress": "unknown"},
            {"profileGender": "invalid"},
            {"profileResponseLength": True},
            {"profileEnabled": "yes"},
            {"profileName": "name\nnew line"},
            {"profileInstructions": "bad\x00"},
        ]:
            with self.subTest(values=values), self.assertRaises(ValueError):
                validated_settings(values)

    def test_age_group_persistence_and_context(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            self.assertNotIn("approximate_age_group", profile_from_settings({}))
            for group in ["under8", "8-12", "13-15", "16-17", "18plus"]:
                store.patch_settings({"profileAgeGroup": group})
                profile = profile_from_settings(Store(directory).settings()["values"])
                self.assertIn("years old", profile["approximate_age_group"])
                self.assertIn("Age does not determine expertise", profile_instructions(profile))
                self.assertIn(
                    "does not override safety rules",
                    profile_instructions(profile).replace("\n", ""),
                )
            store.patch_settings({"profileAgeGroup": "auto"})
            self.assertNotIn(
                "approximate_age_group",
                profile_from_settings(Store(directory).settings()["values"]),
            )
            self.assertNotIn(
                "approximate_age_group",
                profile_from_settings({"profileEnabled": False, "profileAgeGroup": "13-15"}),
            )
        for invalid in ["12-15", "18", 15, None, ""]:
            with self.subTest(value=invalid), self.assertRaises(ValueError):
                validated_settings({"profileAgeGroup": invalid})
