"""Durable voice references survive process/browser restarts without time expiry."""

import base64
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from mika import server
from mika.config_defaults import load_defaults
from mika.recognition_reference_store import RecognitionReferenceStore
from tests.test_backend import silence


class SavedReferenceTests(unittest.TestCase):
    def setUp(self):
        Path("test-output").mkdir(exist_ok=True)
        temporary = tempfile.TemporaryDirectory(dir="test-output")
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.store = RecognitionReferenceStore(self.directory / "references")
        self.tuning = load_defaults()["speechRecognition"]
        self.metadata = {
            "id": "accepted-sentence",
            "microphone": "Test headset",
            "language": "en",
            "text": "Mika this is an accepted longer sentence",
        }

    def save(self, **overrides):
        return self.store.save({**self.metadata, **overrides}, silence(3), self.tuning)

    def test_reopening_store_restores_exact_audio_and_text_without_expiry(self):
        self.save()
        path = self.store._path("Test headset", "en")
        record = json.loads(path.read_text(encoding="utf-8"))
        record["saved_at"] = "1999-01-01T00:00:00+00:00"
        path.write_text(json.dumps(record), encoding="utf-8")
        reopened = RecognitionReferenceStore(self.store.directory)
        loaded = reopened.load("Test headset", "en", self.tuning)
        self.assertEqual(base64.b64decode(loaded["audio"]), silence(3))
        self.assertEqual(loaded["text"], self.metadata["text"])
        self.assertEqual(loaded["saved_at"], record["saved_at"])

    def test_microphones_and_languages_have_independent_latest_references(self):
        self.save()
        self.save(id="other-language", language="cs")
        self.save(id="other-microphone", microphone="USB microphone")
        self.save(id="new-speaker")
        self.assertEqual(self.store.load("Test headset", "en", self.tuning)["id"], "new-speaker")
        self.assertEqual(self.store.load("Test headset", "cs", self.tuning)["id"], "other-language")
        self.assertEqual(
            self.store.load("USB microphone", "en", self.tuning)["id"], "other-microphone"
        )
        self.assertIsNone(self.store.load("Unknown microphone", "en", self.tuning))
        self.assertEqual(len(list(self.store.directory.glob("*.json"))), 3)

    def test_five_word_reference_can_be_saved_and_restored_when_selected(self):
        self.tuning["referenceMinWords"] = 5
        self.save(text="Mika please wave your hand")
        self.assertEqual(self.store.load("Test headset", "en", self.tuning)["words"], 5)

    def test_invalid_replacement_leaves_last_good_reference_untouched(self):
        self.save()
        path = self.store._path("Test headset", "en")
        original = path.read_bytes()
        for data, metadata in (
            (silence(3)[:-200], self.metadata),
            (b"not audio", self.metadata),
            (silence(3), {**self.metadata, "text": "Too short"}),
            (silence(3), {**self.metadata, "language": "../outside"}),
        ):
            with self.subTest(metadata=metadata), self.assertRaises(ValueError):
                self.store.save(metadata, data, self.tuning)
            self.assertEqual(path.read_bytes(), original)

    def test_failed_atomic_replace_preserves_last_good_reference(self):
        self.save()
        with patch(
            "mika.recognition_reference_store.os.replace", side_effect=OSError("Disk failure")
        ):
            with self.assertRaises(OSError):
                self.save(id="new-speaker")
        self.assertEqual(
            self.store.load("Test headset", "en", self.tuning)["id"], "accepted-sentence"
        )
        self.assertFalse(list(self.store.directory.glob("*.tmp")))

    def test_damaged_audio_is_reported_instead_of_used(self):
        self.save()
        path = self.store._path("Test headset", "en")
        record = json.loads(path.read_text(encoding="utf-8"))
        record["audio"] = base64.b64encode(silence(4)).decode()
        path.write_text(json.dumps(record), encoding="utf-8")
        with self.assertRaises(OSError):
            self.store.load("Test headset", "en", self.tuning)

    def test_microphone_names_cannot_choose_filesystem_paths(self):
        self.save(microphone="../../outside")
        files = list(self.store.directory.glob("*.json"))
        self.assertEqual(len(files), 1)
        self.assertTrue(files[0].resolve().is_relative_to(self.store.directory.resolve()))

    def test_http_roundtrip_is_authenticated_and_survives_store_recreation(self):
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{http.server_port}/api/recognition/reference"
        headers = {
            "X-Local-Token": server.APP_TOKEN,
            "X-STT-Reference-Sample": quote(json.dumps(self.metadata)),
            "Content-Type": "audio/wav",
        }
        data = Mock()
        data.recognition_settings.return_value = self.tuning
        with (
            patch.object(server, "DATA", data),
            patch.object(server, "RECOGNITION_REFERENCES", self.store),
        ):
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(url, data=silence(3)))
            self.assertEqual(error.exception.code, 403)
            with urlopen(Request(url, data=silence(3), headers=headers)) as response:
                self.assertEqual(json.load(response)["reference"]["id"], self.metadata["id"])
        reopened = RecognitionReferenceStore(self.store.directory)
        query = urlencode({"microphone": "Test headset", "language": "en"})
        with (
            patch.object(server, "DATA", data),
            patch.object(server, "RECOGNITION_REFERENCES", reopened),
        ):
            with self.assertRaises(HTTPError) as error:
                urlopen(url + "?" + query)
            self.assertEqual(error.exception.code, 403)
            with urlopen(Request(url + "?" + query, headers=headers)) as response:
                reference = json.load(response)["reference"]
                self.assertEqual(base64.b64decode(reference["audio"]), silence(3))


if __name__ == "__main__":
    unittest.main()
