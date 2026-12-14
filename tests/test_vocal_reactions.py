"""Voice isolation, audio integrity and HTTP delivery without loading speech models."""

import ast
from copy import deepcopy
import io
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from urllib.parse import parse_qs, urlparse, urlencode
import wave

from mika.vocal_reactions import VocalReactions, audio_details
from mika.vocal_library import VocalLibrary
from mika.config_defaults import load_defaults
from mika.reaction_config import validate_reactions

ROOT = Path(__file__).resolve().parents[1]


class VocalReactionTests(unittest.TestCase):
    def setUp(self):
        (ROOT / "test-output").mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=ROOT / "test-output")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / "config.defaults.json").write_text(
            json.dumps({"vocalReactions": {"directory": "packs", "libraryDirectory": "library"}})
        )
        self.pack = self.root / "packs/fixture"
        self.pack.mkdir(parents=True)
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(24000)
            audio.writeframes(b"\x01\x02" * 2400)
        self.data = buffer.getvalue()
        (self.pack / "laugh.wav").write_bytes(self.data)
        self.uploads = VocalLibrary(self.root)
        self.group = self.uploads.create("Laughter")
        self.clip = self.uploads.upload(self.group, "laugh.wav", "feminine", self.data)
        self.library = VocalReactions(self.root)

    def test_uploaded_original_is_available_for_any_voice(self):
        for voice in ("voice-a", "voice-b", ""):
            self.assertEqual(len(self.library.catalog(voice)["clips"]), 1)
            data, seconds = self.library.read(self.clip)
            self.assertEqual(data, self.data)
            self.assertEqual(seconds, 0.1)

    def test_legacy_packs_are_ignored_without_an_uploaded_library(self):
        (self.pack / "manifest.json").write_text(
            json.dumps({"voice": "voice-a", "clips": [{"id": "laugh"}]})
        )
        (self.root / "library/index.json").unlink()
        self.assertEqual(self.library.catalog("voice-a")["clips"], [])
        with self.assertRaises(ValueError):
            self.library.read("fixture:laugh")

    def test_event_sound_field_is_optional_and_preserves_an_explicit_clear(self):
        event = deepcopy(load_defaults()["settings"]["eventReactions"][0])
        validate_reactions([event])
        event["vocalReaction"] = "laughter"
        validate_reactions([event])
        event["vocalReaction"] = ""
        validate_reactions([event])
        for invalid in (None, "../audio", ["laughter"], "A" * 81):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                validate_reactions([{**event, "vocalReaction": invalid}])

    def test_changed_uploaded_audio_is_rejected(self):
        (self.root / "library/sources" / (self.clip + ".wav")).write_bytes(self.data[:-1] + b"\x03")
        self.assertEqual(self.library.catalog("voice-a")["clips"], [])
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.library.read(self.clip)

    def test_empty_directory_override_disables_library(self):
        (self.root / ".local").mkdir(exist_ok=True)
        path = self.root / ".local/config.json"
        original = b'{"vocalReactions":{"libraryDirectory":""}}'
        path.write_bytes(original)
        self.assertEqual(self.library.catalog("voice-a")["clips"], [])
        self.assertEqual(path.read_bytes(), original)

    def test_deleted_upload_does_not_restore_defaults(self):
        self.uploads.delete(self.group, self.clip)
        self.assertEqual(self.library.catalog("voice-a")["clips"], [])

    def test_truncated_audio_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Truncated"):
            audio_details(self.data[:-100])

    def request(self, path):
        # Execute the actual handler method without importing the server's STT
        # dependencies. A missing SPEECH global also forbids accidental synthesis.
        tree = ast.parse((ROOT / "mika/server.py").read_text(encoding="utf-8"))
        handler = next(
            node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "Handler"
        )
        method = next(
            node
            for node in handler.body
            if isinstance(node, ast.FunctionDef) and node.name == "do_GET"
        )
        namespace = {
            "urlparse": urlparse,
            "parse_qs": parse_qs,
            "VocalReactions": VocalReactions,
            "ROOT": self.root,
            "data_store": lambda: SimpleNamespace(boolean_setting=lambda key: True),
        }
        exec(
            compile(
                ast.fix_missing_locations(ast.Module(body=[method], type_ignores=[])),
                "<handler>",
                "exec",
            ),
            namespace,
        )
        replies = []
        fake = SimpleNamespace(
            path=path, local_request=lambda: True, reply=lambda *args: replies.append(args)
        )
        namespace["do_GET"](fake)
        return replies[0]

    def test_http_catalog_has_no_internal_file_paths(self):
        reply = self.request("/api/vocal-reactions?voice=voice-a")
        self.assertEqual(reply[0], 200)
        self.assertEqual(reply[1]["clips"][0]["id"], self.clip)
        self.assertNotIn("_path", reply[1]["clips"][0])

    def test_http_audio_uses_uploaded_original_for_another_voice(self):
        path = "/api/vocal-reactions/audio?" + urlencode({"voice": "voice-b", "id": self.clip})
        reply = self.request(path)
        self.assertEqual(reply[:3], (200, self.data, "audio/wav"))
        path = "/api/vocal-reactions/audio?" + urlencode(
            {"voice": "voice-a", "id": "fixture:laugh"}
        )
        self.assertEqual(self.request(path)[0], 404)


if __name__ == "__main__":
    unittest.main()
