import base64
from contextlib import closing
import io
import json
import sqlite3
import tempfile
import unittest
import zipfile

from mika.attachments import decode_attachments, model_input
from mika.config_defaults import load_defaults
from mika.storage import Store, StorageError
from mika.time_context import validate_clock, clock_instructions
from mika.file_storage import restore_backup


def encoded(name, data):
    return {"name": name, "data": base64.b64encode(data).decode()}


class TimeAndAttachments(unittest.TestCase):
    def test_timezone_date_rollover_and_fractional_offset(self):
        clock = validate_clock(
            {"utc": "2026-11-05T23:30:00Z", "offset_minutes": 840, "timezone": "Pacific/Kiritimati"}
        )
        self.assertEqual(clock["local"], "2026-11-06T13:30:00+14:00")
        self.assertEqual(clock["weekday"], "Friday")
        other = validate_clock(
            {"utc": "2026-11-05T23:30:00Z", "offset_minutes": -600, "timezone": "Pacific/Honolulu"}
        )
        self.assertTrue(other["local"].startswith("2026-11-05T13:30"))
        nepal = validate_clock(
            {"utc": "2026-11-05T23:30:00Z", "offset_minutes": 345, "timezone": "Asia/Kathmandu"}
        )
        self.assertTrue(nepal["local"].endswith("+05:45"))
        self.assertIn("priority over server time", clock_instructions(clock))
        for invalid in [
            {},
            {"utc": "bad", "timezone": "x", "offset_minutes": 0},
            {"utc": "2026-11-05T00:00:00", "timezone": "UTC", "offset_minutes": 0},
            {"utc": "2026-11-05T00:00:00Z", "timezone": "UTC", "offset_minutes": True},
        ]:
            with self.subTest(value=invalid), self.assertRaises(ValueError):
                validate_clock(invalid)

    def test_text_docx_and_bad_files(self):
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as docx:
            docx.writestr(
                "word/document.xml",
                '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Český dokument</w:t></w:r></w:p></w:body></w:document>',
            )
        files = decode_attachments(
            [encoded("text.txt", "Český text".encode()), encoded("word.docx", output.getvalue())]
        )
        self.assertEqual(files[1]["text_content"], "Český dokument")
        for invalid in [
            [encoded("script.exe", b"abc")],
            [encoded("fake.png", b"not an image")],
            [encoded("bad.pdf", b"not pdf")],
            [encoded("bad.txt", b"\xff\xff")],
            [
                encoded(
                    "large.txt",
                    b"x" * (load_defaults()["settings"]["attachmentMaxFileMiB"] * 1048576 + 1),
                )
            ],
            [encoded("x.txt", b"x")] * 5,
        ]:
            with self.subTest(name=invalid[0]["name"]), self.assertRaises(ValueError):
                decode_attachments(invalid)

    def test_binary_storage_restart_backup_and_delete(self):
        files = decode_attachments(
            [
                encoded("poznámka.txt", "Příloha pro model".encode()),
                encoded("report.pdf", b"%PDF-1.4\ntest"),
            ]
        )
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            identifier = store.new_conversation()
            turn = store.begin_turn(identifier, "Přečti soubory", "test", files)
            store.finish_turn(turn, "Hotovo", [])
            store = Store(directory)
            history = store.history(identifier)
            self.assertEqual(len(history[0]["attachments"]), 2)
            inputs = model_input(history, store.attachment)
            self.assertEqual(inputs[0]["content"][1]["type"], "input_text")
            self.assertIn("Příloha pro model", inputs[0]["content"][1]["text"])
            self.assertEqual(inputs[0]["content"][2]["type"], "input_file")
            self.assertTrue(
                inputs[0]["content"][2]["file_data"].startswith("data:application/pdf;base64,")
            )
            file_id = history[0]["attachments"][0]["id"]
            self.assertEqual(store.attachment(file_id)["data"], "Příloha pro model".encode())
            backup = store.backup()
            with tempfile.TemporaryDirectory() as restored_directory:
                restore_backup(store.directory / "backups", backup, restored_directory)
                restored = Store(restored_directory)
                self.assertEqual(restored.attachment(file_id)["data"], "Příloha pro model".encode())
            store.delete(identifier)
            with self.assertRaises(ValueError):
                store.attachment(file_id)

    def test_unsupported_database_is_rejected_without_conversion(self):
        for version in (1, 2, 99):
            with self.subTest(version=version), tempfile.TemporaryDirectory() as directory:
                store = Store(directory)
                identifier = store.new_conversation()
                with store.connection() as db:
                    db.execute("PRAGMA user_version=" + str(version))
                with self.assertRaisesRegex(
                    StorageError, "Unsupported conversation database version"
                ):
                    Store(directory)
                with store.connection() as db:
                    self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], version)
                    self.assertEqual(
                        db.execute("SELECT id FROM conversations").fetchone()[0], identifier
                    )
