import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from mika.attachments import model_input
from mika.file_storage import restore_backup
from mika.generated_files import generated_files
from mika.storage import Store, StorageError


class DiskAndGeneratedFiles(unittest.TestCase):
    def test_generated_files_persist_restore_and_delete(self):
        text = 'Tady je soubor.\n````file:data.json\n{"město":"Brno"}\n````\n'
        outputs = generated_files(text)
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            conversation = store.new_conversation()
            turn = store.begin_turn(conversation, "Vytvoř JSON", "test")
            created = store.finish_turn(turn, text, [], outputs=outputs)
            self.assertEqual(created[0]["direction"], "output")
            file_id = created[0]["id"]
            item = store.attachment(file_id)
            self.assertEqual(json.loads(item["data"]), {"město": "Brno"})
            self.assertNotIn("attachments", store.history(conversation)[0])
            self.assertEqual(store.history(conversation)[1]["attachments"][0]["id"], file_id)
            inputs = model_input(store.history(conversation), store.attachment)
            self.assertIsInstance(
                inputs[1]["content"],
                str,
                "Output files must not become input_image/input_file parts in assistant messages",
            )
            first = store.backup()
            store.backup()
            self.assertEqual(
                len(list((Path(directory) / "backups/objects").iterdir())),
                1,
                "Do not duplicate binary contents per backup",
            )
            with tempfile.TemporaryDirectory() as target:
                restore_backup(Path(directory) / "backups", first, target)
                restored = Store(target)
                self.assertEqual(restored.attachment(file_id)["data"], item["data"])
            live = store.files.path(item["path"])
            store.delete(conversation)
            self.assertTrue(live.exists())
            store.purge_deleted_messages(store.purge_preview()["token"])
            self.assertFalse(live.exists())
            self.assertTrue(
                (Path(directory) / "backups/objects" / item["sha256"]).exists(),
                "Deleting a live file must not remove a retained backup object",
            )

    def test_invalid_artifacts_and_safe_paths(self):
        for text in [
            "```file:../escape.txt\nx\n```",
            "```file:run.exe\nx\n```",
            "```file:a.json\ninvalid\n```",
            "```file:unfinished.txt\nx",
            "```file:ok.txt\nx\n```\n```file:bad.txt\nunfinished",
        ]:
            with self.subTest(text=text), self.assertRaises(ValueError):
                generated_files(text)
        nested = generated_files("````file:readme.md\n# Test\n```python\nprint(1)\n```\n````")
        self.assertIn("print(1)", nested[0]["data"].decode())
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            with self.assertRaises(ValueError):
                store.files.path("files/../../outside.txt")
            orphan = store.files.save("orphan.txt", b"uncommitted")
            Store(directory)
            self.assertFalse(store.files.path(orphan["path"]).exists())

    def test_restore_rejects_corruption_and_existing_data(self):
        with tempfile.TemporaryDirectory() as directory, tempfile.TemporaryDirectory() as target:
            store = Store(directory)
            conversation = store.new_conversation()
            turn = store.begin_turn(conversation, "Vytvoř soubor", "test")
            created = store.finish_turn(
                turn, "Hotovo", [], outputs=generated_files("````file:a.txt\noriginal\n````")
            )
            name = store.backup()
            folder = Path(directory) / "backups"
            original = Path(target) / "existing.txt"
            original.write_text("keep")
            with self.assertRaises(ValueError):
                restore_backup(folder, name, target)
            self.assertEqual(original.read_text(), "keep")
            item = store.attachment(created[0]["id"])
            (folder / "objects" / item["sha256"]).write_bytes(b"corrupt")
            with self.assertRaisesRegex(ValueError, "checksum"):
                restore_backup(folder, name, Path(target) / "fresh")
            self.assertEqual(store.attachment(created[0]["id"])["data"], b"original\n")
