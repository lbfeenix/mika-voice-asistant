"""On-demand downloads and cleanup use isolated tiny resources, never real models."""

import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.speech import Speech
from mika.storage import Store
from mika.voice_library import VoiceLibrary, VoiceLibraryBusy
from mika.xtts_backend import XttsBackend
from mika.xtts_resources import manifest, remove
from tests.test_voice_library import catalog, IDENTIFIER, PAYLOADS

ROOT = Path(__file__).resolve().parents[1]
JIRKA, LESSAC = "cs_CZ-jirka-medium", "en_US-lessac-medium"
ANA, BARBORA = "xtts:cs:ana-florence", "xtts:en:barbora-maclean"
RESOURCES = {
    "config.json": b"{}",
    "vocab.json": b"{}",
    "model.pth": b"weights",
    "speakers_xtts.pth": b"speakers",
    "LICENSE.txt": b"Example model license.",
}


class CacheManagement(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / "data").mkdir()
        document = json.loads((ROOT / "config.defaults.json").read_text(encoding="utf-8"))
        document["xtts"]["pythonPath"] = sys.executable
        (self.root / "config.defaults.json").write_text(json.dumps(document), encoding="utf-8")
        self.resources = {
            "repository": "example/model",
            "revision": "test",
            "files": {
                name: {"size_bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                for name, data in RESOURCES.items()
            },
        }
        (self.root / "data/xtts-model.json").write_text(
            json.dumps(self.resources), encoding="utf-8"
        )
        (self.root / "data/xtts-voices.json").write_text(
            json.dumps(
                {
                    "languages": ["cs", "en"],
                    "voices": [
                        {"id": "ana-florence", "name": "Ana Florence"},
                        {"id": "barbora-maclean", "name": "Barbora MacLean"},
                    ],
                }
            ),
            encoding="utf-8",
        )
        self.backend = XttsBackend(self.root)
        self.addCleanup(self.backend.close)
        self.speech = Speech(self.root / "models/piper", xtts=self.backend)
        bundled = json.loads((ROOT / "data/piper-voices.json").read_text(encoding="utf-8"))
        (self.root / "data/piper.json").write_text(
            json.dumps({**catalog(), JIRKA: bundled[JIRKA], LESSAC: bundled[LESSAC]}),
            encoding="utf-8",
        )
        self.speech.library = VoiceLibrary(self.speech.directory, self.root / "data/piper.json")
        self.cache = self.speech.cache
        self.models = self.root / "models/xtts-v2"

    def wait(self):
        deadline = time.monotonic() + 4
        while self.cache.lock.locked() and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertFalse(self.cache.lock.locked(), "The background download did not finish.")
        return self.cache.catalog()

    def piper(self, identifier):
        self.speech.directory.mkdir(parents=True, exist_ok=True)
        for suffix in (".onnx", ".onnx.json", ".MODEL_CARD"):
            (self.speech.directory / (identifier + suffix)).write_bytes(b"example")

    def xtts(self):
        self.models.mkdir(parents=True, exist_ok=True)
        for name, data in RESOURCES.items():
            (self.models / name).write_bytes(data)

    def test_catalog_lists_missing_models_without_network_or_worker(self):
        self.piper(JIRKA)
        with patch(
            "mika.xtts_resources.urlopen", side_effect=AssertionError("Unexpected network request")
        ):
            voices = self.cache.catalog()["voices"]
        self.assertTrue(next(v for v in voices if v["id"] == JIRKA)["installed"])
        self.assertFalse(next(v for v in voices if v["id"] == ANA)["installed"])
        self.assertEqual(
            next(v for v in voices if v["id"] == ANA)["size_bytes"],
            sum(map(len, RESOURCES.values())),
        )
        self.assertIsNone(self.backend.process)

    def test_piper_selection_downloads_once_and_keeps_other_cached_voices(self):
        self.piper(JIRKA)
        gate, entered = threading.Event(), threading.Event()
        calls = []

        def network(url, timeout):
            calls.append(url)
            entered.set()
            self.assertTrue(gate.wait(timeout=3))
            return io.BytesIO(PAYLOADS[url.rsplit("/", 1)[-1]])

        with patch("mika.voice_library.urlopen", side_effect=network):
            self.cache.ensure(IDENTIFIER)
            self.assertTrue(entered.wait(timeout=3))
            self.cache.ensure(IDENTIFIER)
            with self.assertRaises(VoiceLibraryBusy):
                self.cache.clean(set())
            gate.set()
            result = self.wait()
        self.assertEqual(result["operation"]["phase"], "done")
        self.assertEqual(len(calls), 3)
        self.assertTrue(self.speech.library.installed(JIRKA))
        with patch(
            "mika.voice_library.urlopen",
            side_effect=AssertionError("Cached models must stay offline"),
        ):
            self.cache.ensure(IDENTIFIER)

    def test_xtts_speakers_share_one_verified_download_and_retry_after_failure(self):
        gate, entered = threading.Event(), threading.Event()
        calls = []

        def network(url, timeout):
            calls.append(url)
            entered.set()
            self.assertTrue(gate.wait(timeout=3))
            return io.BytesIO(RESOURCES[url.rsplit("/", 1)[-1]])

        with patch("mika.xtts_resources.urlopen", side_effect=network):
            self.cache.ensure(ANA)
            self.assertTrue(entered.wait(timeout=3))
            self.cache.ensure(BARBORA)
            gate.set()
            result = self.wait()
        self.assertEqual(result["operation"]["phase"], "done")
        self.assertEqual(len(calls), len(RESOURCES))
        self.assertTrue(all(v["installed"] for v in result["voices"] if v.get("engine") == "xtts"))
        with patch(
            "mika.xtts_resources.urlopen",
            side_effect=AssertionError("Switching speakers must not download again"),
        ):
            self.cache.ensure(BARBORA)

    def test_failed_checksum_does_not_publish_partial_models_and_can_retry(self):
        with patch(
            "mika.xtts_resources.urlopen",
            side_effect=lambda url, timeout: io.BytesIO(
                b"x" * len(RESOURCES[url.rsplit("/", 1)[-1]])
            ),
        ):
            self.cache.ensure(ANA)
            result = self.wait()
        self.assertEqual(result["operation"]["phase"], "error")
        self.assertFalse(self.backend.available())
        self.assertEqual([p.name for p in self.models.iterdir()], [".voice-download-incomplete"])
        with patch(
            "mika.xtts_resources.urlopen",
            side_effect=lambda url, timeout: io.BytesIO(RESOURCES[url.rsplit("/", 1)[-1]]),
        ):
            self.cache.ensure(ANA)
            self.assertEqual(self.wait()["operation"]["phase"], "done")

    def test_interrupted_publication_is_not_ready_after_restart(self):
        self.xtts()
        (self.models / "config.json").unlink()
        (self.models / "model.pth").write_bytes(b"broken!")
        import os

        replace = os.replace

        def publish(source, destination):
            if Path(destination).name == "model.pth":
                raise OSError("Simulated disk error")
            replace(source, destination)

        with (
            patch(
                "mika.xtts_resources.urlopen",
                side_effect=lambda url, timeout: io.BytesIO(RESOURCES[url.rsplit("/", 1)[-1]]),
            ),
            patch("mika.xtts_resources.os.replace", side_effect=publish),
        ):
            self.cache.ensure(ANA)
            self.assertEqual(self.wait()["operation"]["phase"], "error")
        restarted = XttsBackend(self.root)
        self.addCleanup(restarted.close)
        self.assertFalse(
            restarted.available(),
            "Incomplete model publication must survive a server restart as not ready.",
        )
        with patch(
            "mika.xtts_resources.urlopen",
            side_effect=lambda url, timeout: io.BytesIO(RESOURCES[url.rsplit("/", 1)[-1]]),
        ):
            self.cache.ensure(ANA)
            self.assertEqual(self.wait()["operation"]["phase"], "done")
        self.assertTrue(restarted.available())

    def test_cleanup_also_preserves_a_loaded_voice(self):
        self.piper(JIRKA)
        self.piper(LESSAC)
        self.speech.voice_id = LESSAC
        self.cache.clean({JIRKA})
        self.assertTrue(self.speech.library.installed(LESSAC))
        self.speech.voice_id = None
        self.cache.clean({JIRKA})
        self.assertFalse(self.speech.library.installed(LESSAC))

    def test_cleanup_protects_language_voices_shared_xtts_and_user_files(self):
        for identifier in (JIRKA, LESSAC, IDENTIFIER):
            self.piper(identifier)
        self.xtts()
        for directory in (self.models, self.speech.directory):
            (directory / "user-reference.wav").write_bytes(b"keep")
        self.cache.clean({JIRKA, LESSAC, ANA})
        self.assertTrue(self.backend.available())
        self.assertTrue(self.speech.library.installed(LESSAC))
        self.assertFalse(self.speech.library.installed(IDENTIFIER))
        self.cache.clean({JIRKA})
        self.assertFalse(self.backend.available())
        self.assertTrue(self.speech.library.installed(JIRKA))
        self.assertFalse(self.speech.library.installed(LESSAC))
        self.assertEqual((self.models / "user-reference.wav").read_bytes(), b"keep")
        self.assertEqual((self.speech.directory / "user-reference.wav").read_bytes(), b"keep")
        self.assertTrue(Path(sys.executable).is_file())

    def test_cleanup_rejects_busy_speech_and_paths_outside_managed_models(self):
        self.xtts()
        self.speech.lock.acquire()
        try:
            with self.assertRaises(VoiceLibraryBusy):
                self.cache.clean(set())
        finally:
            self.speech.lock.release()
        outside = self.root / "other-files"
        outside.mkdir()
        (outside / "config.json").write_bytes(b"keep")
        with self.assertRaises(ValueError):
            remove(self.root, outside)
        self.assertEqual((outside / "config.json").read_bytes(), b"keep")
        self.resources["files"]["../escape"] = self.resources["files"]["config.json"]
        (self.root / "data/xtts-model.json").write_text(json.dumps(self.resources))
        with self.assertRaises(ValueError):
            manifest(self.root)

    def test_first_xtts_choice_prepares_missing_runtime_without_touching_main_environment(self):
        options = json.loads((self.root / "config.defaults.json").read_text())
        options["xtts"]["pythonPath"] = ".local/xtts-venv/Scripts/python.exe"
        (self.root / "config.defaults.json").write_text(json.dumps(options))
        main_environment = self.root / ".venv/keep.txt"
        main_environment.parent.mkdir()
        main_environment.write_text("keep")

        def install(*args, **kwargs):
            python = self.root / options["xtts"]["pythonPath"]
            python.parent.mkdir(parents=True)
            python.touch()
            for name in ("torch", "TTS"):
                package = python.parent.parent / "Lib/site-packages" / name
                package.mkdir(parents=True)
                (package / "__init__.py").touch()

        with (
            patch("mika.voice_cache.subprocess.run", side_effect=install) as installer,
            patch(
                "mika.xtts_resources.urlopen",
                side_effect=lambda url, timeout: io.BytesIO(RESOURCES[url.rsplit("/", 1)[-1]]),
            ),
        ):
            self.cache.ensure(ANA)
            self.assertEqual(self.wait()["operation"]["phase"], "done")
        installer.assert_called_once()
        self.assertTrue(self.backend.available())
        self.assertEqual(main_environment.read_text(), "keep")

    def test_http_cleanup_preserves_saved_language_profiles_and_requires_token(self):
        for identifier in (JIRKA, LESSAC, IDENTIFIER):
            self.piper(identifier)
        self.xtts()
        store = Store(self.root / "store")
        store.patch_settings(
            {
                "speechVoice": JIRKA,
                "languageProfiles": {"cs": {"speechVoice": ANA}, "en": {"speechVoice": LESSAC}},
            }
        )
        before = store.config_path.read_bytes()
        with patch.object(server, "SPEECH", self.speech), patch.object(server, "DATA", store):
            http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{http.server_port}"
            try:
                for route in ("ensure", "clean"):
                    with self.assertRaises(HTTPError) as error:
                        urlopen(Request(base + "/api/speech/" + route, data=b"{}"))
                    with error.exception as response:
                        self.assertEqual(response.code, 403)
                        self.assertEqual(
                            json.load(response)["error"], "Reload the page and try again."
                        )
                with urlopen(base + "/api/speech/cache") as response:
                    self.assertIn("voices", json.load(response))
                with urlopen(
                    Request(
                        base + "/api/speech/clean",
                        data=json.dumps({"id": JIRKA}).encode(),
                        headers={"X-Local-Token": server.APP_TOKEN},
                    )
                ) as response:
                    result = json.load(response)
                self.assertIn(IDENTIFIER, result["removed"])
                self.assertTrue(self.backend.available())
                self.assertTrue(self.speech.library.installed(LESSAC))
                self.assertEqual(store.config_path.read_bytes(), before)
            finally:
                http.shutdown()
                http.server_close()


if __name__ == "__main__":
    unittest.main()
