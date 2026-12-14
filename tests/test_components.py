"""Optional runtime operations retain models, user sounds and shared environments."""

from contextlib import contextmanager
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from mika.components import Components, ComponentBusy
from mika.component_config import component_enabled
from mika.recognition_backend import RecognitionBackend
from mika.storage import Store
from mika.speech import Speech
from mika.xtts_backend import XttsBackend
from mika.install_sizes import tree_size

ROOT = Path(__file__).resolve().parents[1]


class ComponentTests(unittest.TestCase):
    def setUp(self):
        (ROOT / "test-output").mkdir(exist_ok=True)
        temporary = tempfile.TemporaryDirectory(dir=ROOT / "test-output")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        (self.root / "data").mkdir()
        for name in (
            "config.defaults.json",
            "data/components.json",
            "data/xtts-model.json",
            "data/xtts-voices.json",
        ):
            (self.root / name).write_bytes((ROOT / name).read_bytes())
        self.manager = Components(self.root)
        self.addCleanup(self.manager.close)

    def configure(self, values):
        (self.root / ".local").mkdir(exist_ok=True)
        (self.root / ".local/config.json").write_text(json.dumps(values), encoding="utf-8")

    def ready_stt(self):
        runtime = self.root / ".local/stt-venv"
        for name in ("Scripts/python.exe", "Lib/site-packages/faster_whisper/__init__.py"):
            path = runtime / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b"runtime")
        model = (
            self.root
            / "models/huggingface/hub/models--mobiuslabsgmbh--faster-whisper-large-v3-turbo/snapshots/revision/model.bin"
        )
        model.parent.mkdir(parents=True, exist_ok=True)
        model.write_bytes(b"model")
        return runtime, model

    def run_operation(self, action, identifier="stt"):
        self.manager.start(identifier, action)
        self.manager.worker.join(5)
        self.assertFalse(self.manager.worker.is_alive())
        return self.manager.catalog()

    def write_file(self, name):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"test data")
        return path

    def test_shared_cache_cleanup_preserves_runtime_and_settings(self):
        cache = self.write_file(".local/component-cache/pip/http-v2/download")
        runtime = self.write_file(".local/xtts-venv/Lib/site-packages/TTS/__init__.py")
        runtime.unlink()
        os.link(cache, runtime)
        self.configure({"values": {"model": "elevenlabs"}})
        before = (self.root / ".local/config.json").read_bytes()
        self.assertEqual(self.run_operation("clear-cache", "shared")["operation"]["phase"], "done")
        self.assertFalse(cache.exists())
        self.assertEqual(runtime.read_bytes(), b"test data")
        self.assertEqual((self.root / ".local/config.json").read_bytes(), before)

    def test_retired_component_preferences_and_operation_do_not_block_supported_components(self):
        self.configure({"componentManagement": {"disabled": ["retired", "xtts"]}})
        state = self.root / ".local/component-operation.json"
        state.write_text(json.dumps({"phase": "running", "component": "retired"}), encoding="utf-8")
        manager = Components(self.root)
        self.addCleanup(manager.close)

        result = manager.catalog()
        self.assertEqual(result["operation"]["phase"], "idle")
        self.assertEqual(
            {item["id"]: item["enabled"] for item in result["components"]},
            {"stt": True, "xtts": False},
        )
        with self.assertRaisesRegex(ValueError, "Unknown component"):
            manager.start("retired", "install")
        manager.measure_thread.join(5)

    def test_models_can_be_removed_after_uninstall(self):
        runtime, model = self.ready_stt()
        other = self.write_file("models/huggingface/hub/models--another--model/weights.bin")
        self.run_operation("uninstall")
        result = self.run_operation("remove-models")
        self.assertEqual(result["operation"]["phase"], "done")
        self.assertFalse(runtime.exists())
        self.assertFalse(model.exists())
        self.assertTrue(other.is_file())
        self.assertFalse(
            next(item for item in result["components"] if item["id"] == "stt")["modelReady"]
        )

    def test_whisper_removal_keeps_shared_blobs_used_by_other_repositories(self):
        _, model = self.ready_stt()
        shared = self.write_file("models/huggingface/hub/blobs/ab/referenced")
        exclusive = self.write_file("models/huggingface/hub/blobs/cd/whisper-only")
        repo_blobs = model.parents[2] / "blobs"
        repo_blobs.mkdir()
        other = self.root / "models/huggingface/hub/models--another--model/blobs"
        other.mkdir(parents=True)
        try:
            (repo_blobs / "shared").symlink_to(shared)
            (repo_blobs / "exclusive").symlink_to(exclusive)
            (other / "shared").symlink_to(shared)
        except OSError as error:
            self.skipTest(f"Creating symbolic links is unavailable: {error}")
        self.assertEqual(self.run_operation("remove-models")["operation"]["phase"], "done")
        self.assertTrue(shared.is_file())
        self.assertFalse(exclusive.exists())
        self.assertTrue((other / "shared").is_file())

    def test_model_removal_preserves_other_files_and_runtime(self):
        for identifier, model, unrelated in (
            ("piper", "piper/cs_CZ-kasandra-medium.onnx", "piper/voice-catalog.json"),
            ("xtts", "xtts-v2/model.pth", "xtts-v2/notes.txt"),
        ):
            with self.subTest(identifier=identifier):
                target = self.write_file("models/" + model)
                keep = self.write_file("models/" + unrelated)
                runtime = self.write_file(".local/xtts-venv/Scripts/python.exe")
                self.assertEqual(
                    self.run_operation("remove-models", identifier)["operation"]["phase"], "done"
                )
                self.assertFalse(target.exists())
                self.assertTrue(keep.exists())
                self.assertTrue(runtime.exists())

    def test_removing_models_from_custom_location_is_rejected(self):
        model = self.write_file("models/custom-xtts/model.pth")
        self.configure({"xtts": {"modelDirectory": "models/custom-xtts"}})
        result = self.run_operation("remove-models", "xtts")
        self.assertEqual(result["operation"]["phase"], "error")
        self.assertTrue(model.is_file())
        self.assertTrue(component_enabled(self.root, "xtts"))

    def test_uninstall_retains_models_audio_configuration_and_other_runtime(self):
        runtime, model = self.ready_stt()
        self.configure({"values": {"speechVoice": ""}})
        audio = self.root / ".local/vocal-reaction-library/custom.wav"
        audio.parent.mkdir()
        audio.write_bytes(b"user audio")
        other = self.root / ".local/xtts-venv/keep.txt"
        other.parent.mkdir()
        other.write_bytes(b"other engine")
        config = json.loads((self.root / ".local/config.json").read_text(encoding="utf-8"))
        result = self.run_operation("uninstall")
        self.assertEqual(result["operation"]["phase"], "done")
        self.assertFalse(runtime.exists())
        self.assertEqual(model.read_bytes(), b"model")
        self.assertEqual(audio.read_bytes(), b"user audio")
        self.assertTrue(other.is_file())
        saved = json.loads((self.root / ".local/config.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["values"], config["values"])
        self.assertEqual(saved["componentManagement"]["disabled"], ["stt"])
        with self.assertRaisesRegex(RuntimeError, "disabled"):
            RecognitionBackend(self.root).python_path()
        item = next(item for item in result["components"] if item["id"] == "stt")
        self.assertTrue(item["modelReady"])
        self.assertFalse(item["runtimeReady"])

    def test_custom_disabled_shared_and_content_paths_are_protected(self):
        for override in (
            {"recognitionRuntime": {"pythonPath": ".venv/Scripts/python.exe"}},
            {"recognitionRuntime": {"pythonPath": ""}},
            {"xtts": {"pythonPath": ".local/stt-venv/Scripts/python.exe"}},
            {"vocalReactions": {"libraryDirectory": ".local/stt-venv/sounds"}},
            {"xtts": {"modelDirectory": ".local/stt-venv/shared-model"}},
        ):
            with self.subTest(override=override):
                self.configure(override)
                for action in ("install", "uninstall"):
                    with self.assertRaises(ValueError):
                        self.manager.start("stt", action)
                self.assertFalse(self.manager.lock.locked())

    def test_nested_directory_links_disable_removal(self):
        runtime, _ = self.ready_stt()
        link = runtime / "linked-user-data"
        link.mkdir()
        original = Path.is_symlink
        with patch.object(Path, "is_symlink", lambda path: path == link or original(path)):
            result = self.run_operation("uninstall")
        self.assertEqual(result["operation"]["phase"], "error")
        self.assertTrue(runtime.exists())

    def test_failed_installation_can_be_retried_and_incomplete_success_is_rejected(self):
        with patch.object(self.manager, "_command", side_effect=RuntimeError("download failed")):
            result = self.run_operation("install")
        self.assertEqual(result["operation"]["phase"], "error")
        with patch.object(self.manager, "_command"):
            result = self.run_operation("install")
        self.assertEqual(result["operation"]["phase"], "error")
        with patch.object(self.manager, "_command", side_effect=lambda *args: self.ready_stt()):
            result = self.run_operation("install")
        self.assertEqual(result["operation"]["phase"], "done")
        self.assertTrue(component_enabled(self.root, "stt"))

    def test_explicit_whisper_install_with_online_stt_selected(self):
        self.configure({"values": {"model": "elevenlabs"}})
        with patch.object(
            self.manager, "_command", side_effect=lambda *args: self.ready_stt()
        ) as command:
            result = self.run_operation("install")
        self.assertEqual(result["operation"]["phase"], "done")
        self.assertEqual(command.call_args.args[0][-2:], ["--model", "turbo"])
        self.assertEqual(self.manager.configuration()["values"]["model"], "elevenlabs")

    def test_busy_and_voice_lease_failures_leave_runtime_intact(self):
        runtime, _ = self.ready_stt()

        @contextmanager
        def busy_lease():
            raise ComponentBusy("Voice is busy.")
            yield

        self.manager.lease = busy_lease
        result = self.run_operation("uninstall")
        self.assertEqual(result["operation"]["phase"], "error")
        self.assertTrue(runtime.exists())
        self.manager.lock.acquire()
        try:
            with self.assertRaises(ComponentBusy):
                self.manager.start("xtts", "uninstall")
        finally:
            self.manager.lock.release()

    def test_space_check_and_invalid_requests_start_nothing(self):
        with patch(
            "mika.components.shutil.disk_usage", return_value=type("Usage", (), {"free": 0})()
        ):
            with self.assertRaisesRegex(ValueError, "space"):
                self.manager.start("stt", "install")
        for identifier, action in (([], "install"), ("unknown", "install"), ("stt", "delete")):
            with self.assertRaises(ValueError):
                self.manager.start(identifier, action)
        self.assertIsNone(self.manager.worker)

    def test_restart_exposes_interrupted_operation_as_retryable_error(self):
        self.manager._update(phase="running", component="stt", action="install")
        restarted = Components(self.root)
        self.addCleanup(restarted.close)
        self.assertEqual(restarted.catalog()["operation"]["phase"], "error")
        self.assertIn("interrupted", restarted.catalog()["operation"]["message"])

    def test_component_flags_survive_other_settings_changes(self):
        store = Store(self.root / ".local", self.root / "config.defaults.json")
        store.patch_settings({"speechVoice": "", "autoSpeak": False})
        store.set_component_enabled("xtts", False)
        store.patch_settings({"speechSpeed": "1.15"})
        self.assertFalse(component_enabled(self.root, "xtts"))
        self.assertEqual(store.effective_settings()["speechVoice"], "")
        self.assertFalse(store.effective_settings()["autoSpeak"])
        store.set_component_enabled("xtts", True)
        self.assertTrue(component_enabled(self.root, "xtts"))

    def test_uninstalled_xtts_is_not_automatically_downloaded_for_saved_voice(self):
        backend = XttsBackend(self.root)
        self.addCleanup(backend.shutdown)
        speech = Speech(self.root / "models/piper", xtts=backend)
        voice = next(iter(backend.items))
        self.configure({"values": {"speechVoice": voice}})
        self.run_operation("uninstall", "xtts")
        with patch("mika.voice_cache.subprocess.run") as installer:
            with self.assertRaisesRegex(ValueError, "disabled"):
                speech.cache.ensure(voice)
            installer.assert_not_called()
        saved = json.loads((self.root / ".local/config.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["values"]["speechVoice"], voice)

    def test_hard_links_count_once_for_unique_and_allocated_storage(self):
        directory = self.root / "files"
        directory.mkdir()
        source = directory / "one.bin"
        source.write_bytes(b"x" * 10000)
        single = tree_size(directory)
        os.link(source, directory / "two.bin")
        result = tree_size(directory)
        self.assertEqual(result["fileBytes"], 20000)
        self.assertEqual(result["uniqueBytes"], 10000)
        self.assertEqual(result["allocatedBytes"], single["allocatedBytes"])

    def test_status_does_not_wait_for_large_environment_measurements(self):
        entered = threading.Event()
        release = threading.Event()
        original = tree_size

        def measure(*paths, **options):
            entered.set()
            self.assertTrue(release.wait(5))
            return original(*paths, **options)

        with patch("mika.components.tree_size", side_effect=measure):
            result = self.manager.catalog(refresh=True)
            self.assertTrue(result["measuring"])
            self.assertTrue(entered.wait(2))
            self.assertIsNone(result["components"][0]["sizes"]["runtime"]["fileBytes"])
            release.set()
            self.manager.measure_thread.join(5)
        self.assertFalse(self.manager.measure_thread.is_alive())
        self.assertEqual(
            self.manager.catalog()["components"][0]["sizes"]["runtime"]["fileBytes"], 0
        )


if __name__ == "__main__":
    unittest.main()
