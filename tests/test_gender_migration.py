"""Binary gender migration preserves user content and keeps recoverable originals."""

from copy import deepcopy
import json
from pathlib import Path
import tempfile
import threading
import unittest

from mika.gender_migration import normalize_gender_settings
from mika.message_format import format_message, normalize_gender_template
from mika.message_translation import MessageTranslation, text_settings, translation_format
from mika.storage import Store, validated_settings


class GenderMigrationTests(unittest.TestCase):
    def test_identical_forms_discard_changed_address_in_other(self):
        template = "{userGender, select, female {Nesouhlas} male {Nesouhlas} other {Nesouhlaste}}"
        self.assertEqual(normalize_gender_template(template), "Nesouhlas")

    def test_nested_forms_preserve_placeholders_escaping_and_all_four_combinations(self):
        template = "It's '{user}' {assistantGender, select, female {ráda} male {rád} other {těší mě}}: {userGender, select, female {přišla {user}} male {přišel {user}} other {jste tu {user}}}."
        migrated = normalize_gender_template(template)
        self.assertNotIn("těší mě", migrated)
        self.assertNotIn("jste tu", migrated)
        for assistant in ("feminine", "masculine"):
            for user in ("feminine", "masculine"):
                settings = {
                    "assistantGender": assistant,
                    "profileGender": user,
                    "profileName": "{opaque}",
                }
                self.assertEqual(
                    format_message(template, settings), format_message(migrated, settings)
                )
        self.assertEqual(normalize_gender_template(migrated), migrated)
        braces = "{userGender, select, female {'{}' ''{user}''} male {'{}' ''{user}''} other {different}}"
        self.assertEqual(
            format_message(normalize_gender_template(braces), {"profileName": "Name"}),
            "{} 'Name'",
        )
        adjacent = "{userGender, select, female {'{''}'} male {'{''}'} other {different}}"
        self.assertEqual(format_message(normalize_gender_template(adjacent), {}), "{'}")

    def test_saved_migration_backup_idempotence_and_undo(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            store = Store(directory)
            original = store.settings()
            original["values"] = {
                "assistantGender": "auto",
                "profileGender": "neutral",
                "assistantName": "Custom name",
                "jarvisMotionRepliesCs": "{assistantGender, select, female {Ráda {user}} male {Rád {user}} other {Vítejte {user}}}",
                "jarvisMotionRepliesEn": "",
                "remarkLibrary": [],
            }
            path = Path(directory) / "config.json"
            path.write_text(json.dumps(original), encoding="utf-8")
            migrated = Store(directory)
            values = migrated.settings()["values"]
            self.assertEqual(values["assistantGender"], "feminine")
            self.assertEqual(values["profileGender"], "masculine")
            self.assertEqual(values["assistantName"], "Custom name")
            self.assertEqual(values["jarvisMotionRepliesEn"], "")
            self.assertEqual(values["remarkLibrary"], [])
            self.assertNotIn("Vítejte", values["jarvisMotionRepliesCs"])
            backups = list((Path(directory) / "gender-migration-backups").glob("*.json"))
            self.assertEqual(len(backups), 1)
            self.assertEqual(json.loads(backups[0].read_text(encoding="utf-8")), original)
            self.assertEqual(Store(directory).settings(), migrated.settings())
            after = text_settings(migrated.effective_settings())
            legacy_after = deepcopy(after)
            legacy_after["jarvisMotionRepliesCs"] = original["values"]["jarvisMotionRepliesCs"]
            before = deepcopy(legacy_after)
            before["jarvisMotionRepliesCs"] = "Original response"
            translator = MessageTranslation(migrated, None, threading.Lock())
            translator.backup_path.write_text(
                json.dumps({"before": before, "after": legacy_after}), encoding="utf-8"
            )
            translator.undo()
            self.assertEqual(
                migrated.effective_settings()["jarvisMotionRepliesCs"], "Original response"
            )

    def test_new_settings_reject_automatic_and_neutral_and_schema_has_four_forms(self):
        for key in ("assistantGender", "profileGender"):
            for value in ("auto", "neutral"):
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    validated_settings({key: value})
        entry = {"id": "sample", "value": ["Hello"]}
        forms = translation_format([entry], "cs")["schema"]["properties"]["sample"]["items"]
        self.assertEqual(set(forms["required"]), {"female", "male"})
        for row in forms["properties"].values():
            self.assertEqual(set(row["required"]), {"female", "male"})
        empty = {"jarvisMotionRepliesCs": "", "remarkLibrary": []}
        self.assertEqual(normalize_gender_settings(empty), empty)
