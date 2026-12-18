"""Verified model downloads and deletion, using tiny local fixtures only."""

import copy
import hashlib
import io
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import threading
from mika import server
from mika.speech import Speech, SpeechBusy
from mika.voice_library import (
    VoiceLibrary,
    VoiceLibraryBusy,
    validated_catalog,
    MODEL_BASE,
    CATALOG_URL,
)

IDENTIFIER = "en_US-test-medium"
PAYLOADS = {
    IDENTIFIER + ".onnx": b"model bytes",
    IDENTIFIER + ".onnx.json": b'{"num_speakers":1}',
    "MODEL_CARD": b"Example license and source.",
}


def catalog():
    prefix = "en/en_US/test/medium/"
    return {
        IDENTIFIER: {
            "key": IDENTIFIER,
            "name": "test",
            "language": {"family": "en", "code": "en_US"},
            "quality": "medium",
            "num_speakers": 1,
            "files": {
                prefix + name: {
                    "size_bytes": len(data),
                    "md5_digest": hashlib.md5(data).hexdigest(),
                }
                for name, data in PAYLOADS.items()
            },
        }
    }


def wait(library):
    deadline = time.monotonic() + 3
    while library.operation_lock.locked() and time.monotonic() < deadline:
        time.sleep(0.005)
    assert not library.operation_lock.locked(), "Background download did not finish"
    return library.catalog()


class VoiceFiles(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        self.models = self.root / "models"
        self.snapshot = self.root / "catalog.json"
        self.snapshot.write_text(json.dumps(catalog()), encoding="utf-8")
        self.library = VoiceLibrary(self.models, self.snapshot)

    def network(self, url, timeout=30):
        self.assertTrue(url.startswith(MODEL_BASE))
        self.assertEqual(timeout, 30)
        return io.BytesIO(PAYLOADS[url.rsplit("/", 1)[-1]])

    def download(self):
        with patch("mika.voice_library.urlopen", side_effect=self.network):
            self.library.start_download(IDENTIFIER)
            return wait(self.library)

    def test_verified_download_progress_restart_and_delete(self):
        self.assertFalse(self.library.voices()[0]["installed"])
        result = self.download()
        self.assertEqual(result["operation"]["phase"], "done")
        self.assertEqual(result["operation"]["received"], result["operation"]["total"])
        self.assertTrue(result["voices"][0]["installed"])
        self.assertEqual(
            (self.models / (IDENTIFIER + ".onnx")).read_bytes(), PAYLOADS[IDENTIFIER + ".onnx"]
        )
        self.assertEqual(
            (self.models / (IDENTIFIER + ".MODEL_CARD")).read_bytes(), PAYLOADS["MODEL_CARD"]
        )
        self.assertEqual(list(self.models.glob("*.part")), [])
        self.assertTrue(VoiceLibrary(self.models, self.snapshot).voices()[0]["installed"])
        with self.assertRaises(ValueError):
            self.library.start_download(IDENTIFIER)
        sentinel = self.models / "other-user-file.txt"
        sentinel.write_text("keep")
        self.library.delete(IDENTIFIER)
        self.assertFalse(self.library.voices()[0]["installed"])
        self.assertEqual(sentinel.read_text(), "keep")
        self.assertEqual(set(p.name for p in self.models.iterdir()), {"other-user-file.txt"})

    def test_checksum_network_and_publish_failures_leave_no_partial_installation(self):
        with patch("mika.voice_library.urlopen", return_value=io.BytesIO(b"bad")):
            self.library.start_download(IDENTIFIER)
            result = wait(self.library)
        self.assertEqual(result["operation"]["phase"], "error")
        self.assertFalse(result["voices"][0]["installed"])
        self.assertEqual(list(self.models.iterdir()), [])
        with patch("mika.voice_library.urlopen", side_effect=OSError("network down")):
            self.library.start_download(IDENTIFIER)
            result = wait(self.library)
        self.assertEqual(result["operation"]["phase"], "error")
        self.assertEqual(list(self.models.iterdir()), [])
        import os

        original = os.replace

        def replace(source, target):
            if str(target).endswith(".onnx"):
                raise OSError("disk error")
            return original(source, target)

        with (
            patch("mika.voice_library.urlopen", side_effect=self.network),
            patch("mika.voice_library.os.replace", side_effect=replace),
        ):
            self.library.start_download(IDENTIFIER)
            result = wait(self.library)
        self.assertEqual(result["operation"]["phase"], "error")
        self.assertFalse(result["voices"][0]["installed"])
        self.assertEqual(list(self.models.iterdir()), [])
        self.assertEqual(
            self.download()["operation"]["phase"],
            "done",
            "A failed download must allow a clean retry",
        )

    def test_offline_catalog_cache_refresh_and_recovery(self):
        with patch(
            "mika.voice_library.urlopen", return_value=io.BytesIO(json.dumps(catalog()).encode())
        ):
            self.library.refresh()
        self.assertTrue(self.library.cache_path.is_file())
        with patch(
            "mika.voice_library.urlopen",
            side_effect=AssertionError("Startup must not use the network"),
        ):
            self.assertEqual(len(VoiceLibrary(self.models, self.snapshot).voices()), 1)
        with (
            patch("mika.voice_library.urlopen", return_value=io.BytesIO(b"{}")),
            self.assertRaises(ValueError),
        ):
            self.library.refresh()
        self.assertEqual(len(self.library.voices()), 1)
        self.library.cache_path.write_text("corrupt")
        self.assertEqual(len(VoiceLibrary(self.models, self.snapshot).voices()), 1)

    def test_validation_paths_and_operation_lock(self):
        for identifier in ("../secret", "en_US-test-medium/../../secret", "unknown", None):
            with self.subTest(identifier=identifier), self.assertRaises(ValueError):
                self.library.delete(identifier)
        for patcher in (
            lambda d: d[IDENTIFIER].update(num_speakers=True),
            lambda d: d[IDENTIFIER].update(language="bad"),
            lambda d: d[IDENTIFIER]["files"].update({"https://evil.invalid/a": {}}),
        ):
            raw = copy.deepcopy(catalog())
            patcher(raw)
            with self.assertRaises(ValueError):
                validated_catalog(raw)
        self.library.operation_lock.acquire()
        try:
            for method, args in [
                (self.library.start_download, (IDENTIFIER,)),
                (self.library.delete, (IDENTIFIER,)),
                (self.library.refresh, ()),
            ]:
                with self.assertRaises(VoiceLibraryBusy):
                    method(*args)
        finally:
            self.library.operation_lock.release()

    def test_delete_unloads_cached_voice_and_respects_synthesis_lock(self):
        self.download()
        speech = Speech(self.models)
        speech.library = self.library
        speech.voice = object()
        speech.voice_id = IDENTIFIER
        speech.lock.acquire()
        try:
            with self.assertRaises(SpeechBusy):
                speech.delete_voice(IDENTIFIER)
        finally:
            speech.lock.release()
        self.assertTrue(self.library.installed(IDENTIFIER))
        speech.delete_voice(IDENTIFIER)
        self.assertIsNone(speech.voice)
        self.assertIsNone(speech.voice_id)
        self.assertFalse(self.library.installed(IDENTIFIER))


class VoiceHttp(unittest.TestCase):
    def test_catalog_and_mutations_require_local_token_and_registered_ids(self):
        with tempfile.TemporaryDirectory() as directory:
            speech = Speech(directory)
            with patch.object(server, "SPEECH", speech):
                http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
                threading.Thread(target=http.serve_forever, daemon=True).start()
                base = f"http://127.0.0.1:{http.server_port}"
                try:
                    with urlopen(base + "/api/speech/library") as response:
                        self.assertGreater(len(json.load(response)["voices"]), 3)
                    for path in ("download", "delete", "refresh"):
                        with self.assertRaises(HTTPError) as error:
                            urlopen(Request(base + "/api/speech/" + path, data=b"{}"))
                        self.assertEqual(error.exception.code, 403)
                    for path in ("download", "delete"):
                        with self.assertRaises(HTTPError) as error:
                            urlopen(
                                Request(
                                    base + "/api/speech/" + path,
                                    data=b'{"id":"../secret"}',
                                    headers={"X-Local-Token": server.APP_TOKEN},
                                )
                            )
                        self.assertEqual(error.exception.code, 400)
                    with patch.object(
                        speech.library,
                        "start_download",
                        return_value={"operation": {"phase": "downloading"}},
                    ) as download:
                        with urlopen(
                            Request(
                                base + "/api/speech/download",
                                data=b'{"id":"en_US-lessac-medium"}',
                                headers={"X-Local-Token": server.APP_TOKEN},
                            )
                        ) as response:
                            self.assertEqual(response.status, 202)
                        download.assert_called_once_with("en_US-lessac-medium")
                    with urlopen(base + "/voice-library.js") as response:
                        self.assertEqual(response.headers.get_content_type(), "text/javascript")
                finally:
                    http.shutdown()
                    http.server_close()
