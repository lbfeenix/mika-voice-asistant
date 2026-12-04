"""The base app works without STT, and optional installation preserves existing data."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from mika.recognition_backend import RecognitionBackend
from scripts.install_stt_runtime import install

ROOT = Path(__file__).resolve().parents[1]


class OptionalRecognitionTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / "config.defaults.json").write_bytes(
            (ROOT / "config.defaults.json").read_bytes()
        )
        (self.root / ".local").mkdir()
        self.backend = RecognitionBackend(self.root)

    def configure(self, **values):
        (self.root / ".local/config.json").write_text(
            json.dumps({"recognitionRuntime": values}), encoding="utf-8"
        )

    def test_missing_runtime_reports_installation_without_starting_worker(self):
        with (
            patch("mika.recognition_backend.importlib.util.find_spec", return_value=None),
            patch("mika.recognition_backend.subprocess.Popen") as spawn,
        ):
            with self.assertRaisesRegex(RuntimeError, "setup_stt.cmd"):
                self.backend.prepare("turbo", "cpu", True)
            spawn.assert_not_called()

    def test_legacy_installation_still_works(self):
        with patch("mika.recognition_backend.importlib.util.find_spec", return_value=object()):
            self.assertEqual(self.backend.python_path(), sys.executable)

    def test_explicit_empty_path_disables_legacy_fallback_and_installation(self):
        self.configure(pythonPath="")
        with patch("mika.recognition_backend.importlib.util.find_spec", return_value=object()):
            with self.assertRaisesRegex(RuntimeError, "disabled"):
                self.backend.python_path()
        with patch("scripts.install_stt_runtime.subprocess.run") as run:
            with self.assertRaisesRegex(ValueError, "disabled"):
                install(self.root)
            run.assert_not_called()

    def test_isolated_runtime_is_preferred_and_incomplete_install_is_rejected(self):
        python = self.root / ".local/stt-venv/Scripts/python.exe"
        python.parent.mkdir(parents=True)
        python.touch()
        self.assertEqual(self.backend.python_path(), str(python.resolve()))
        (python.parent.parent / ".stt-install-incomplete").touch()
        self.configure(allowLegacyEnvironment=False)
        with self.assertRaisesRegex(RuntimeError, "not installed"):
            self.backend.python_path()

    def test_failed_installation_remains_incomplete_and_retry_preserves_data(self):
        python = self.root / ".local/stt-venv/Scripts/python.exe"
        python.parent.mkdir(parents=True)
        python.touch()
        saved = self.root / ".local/user-audio.wav"
        saved.write_bytes(b"user audio")
        with patch(
            "scripts.install_stt_runtime.subprocess.run",
            side_effect=subprocess.CalledProcessError(1, "pip"),
        ):
            with self.assertRaises(subprocess.CalledProcessError):
                install(self.root)
        marker = python.parent.parent / ".stt-install-incomplete"
        self.assertTrue(marker.exists())
        with patch("scripts.install_stt_runtime.subprocess.run") as run:
            install(self.root)
            self.assertEqual(run.call_count, 2)
            self.assertEqual(run.call_args_list[0].args[0][0], str(python.resolve()))
        self.assertFalse(marker.exists())
        self.assertEqual(saved.read_bytes(), b"user audio")

    def test_server_import_and_vocal_library_do_not_require_voice_generators(self):
        script = """
import importlib.abc
import sys

class BlockVoiceEngines(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        if fullname.split('.')[0] in {'faster_whisper', 'av', 'torch', 'TTS', 'cosyvoice'}:
            raise ModuleNotFoundError(fullname)

sys.meta_path.insert(0, BlockVoiceEngines())
from mika import server
from mika.vocal_library import VocalLibrary
assert server.MODEL is None
assert server.RECOGNITION.process is None
assert server.SPEECH is not None
library = VocalLibrary(sys.argv[1])
identifier = library.create("Offline reaction")
catalog = library.catalog(legacy_conversion=False)
assert any(group["id"] == identifier for group in catalog["groups"])
assert catalog["clips"] == []
"""
        subprocess.run(
            [sys.executable, "-c", script, str(self.root)], cwd=ROOT, check=True, timeout=30
        )

    def test_worker_protocol_starts_without_application_or_site_packages(self):
        result = subprocess.run(
            [sys.executable, "-S", "-m", "mika.recognition_worker"],
            input='{"action": "transcribe"}\n{"action": "unknown"}\n',
            text=True,
            capture_output=True,
            cwd=ROOT,
            check=True,
            timeout=30,
        )
        replies = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual(len(replies), 2)
        self.assertFalse(replies[0]["ok"])
        self.assertIn("model is not loaded", replies[0]["error"])
        self.assertFalse(replies[1]["ok"])
        self.assertIn("Unknown recognition action", replies[1]["error"])


if __name__ == "__main__":
    unittest.main()
