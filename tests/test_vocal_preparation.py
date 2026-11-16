"""Preparation scheduling, atomic publication and cancellation without speech models."""

import io
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import threading
import time
import unittest

from mika.vocal_preparation import VocalPreparation
from mika.vocal_library import VocalLibrary
from mika.vocal_reactions import audio_details

ROOT = Path(__file__).resolve().parents[1]


def wav(seconds=4):
    import wave

    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(b"\x01\x02" * int(16000 * seconds))
    return buffer.getvalue()


class VocalPreparationTests(unittest.TestCase):
    def setUp(self):
        (ROOT / "test-output").mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=ROOT / "test-output")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.options = {
            "libraryDirectory": "library",
            "libraryDefaultsFile": "library-defaults.json",
            "automatic": True,
            "timeoutSeconds": 30,
            "selectionDelayMs": 0,
        }
        generator = {
            "pythonPath": "runtime/python",
            "sourceDirectory": "source",
            "modelDirectory": "model",
            "modelRevision": "fixture-model",
            "sourceRevision": "fixture-source",
        }
        self.defaults = {"vocalReactions": self.options, "vocalReactionLab": generator}
        self.save_options()
        for name in (
            "runtime/python",
            "source/cosyvoice/cli/frontend.py",
            "model/flow.pt",
            "model/hift.pt",
            "model/speech_tokenizer_v2.onnx",
        ):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.touch()
        self.audio = wav(0.5)
        (self.root / "texts.json").write_text(json.dumps({"referenceTexts": {"en": "Reference."}}))
        (self.root / "library-defaults.json").write_text(
            json.dumps(
                {
                    "groups": [{"id": "laughter", "labels": {"en": "Laughter"}}],
                    "referenceTextsFile": "texts.json",
                }
            )
        )
        self.uploads = VocalLibrary(self.root)
        self.uploads.initialize()
        self.clip_id = self.uploads.upload("laughter", "laugh.wav", "feminine", self.audio)
        self.references = []
        self.calls = []
        speech = SimpleNamespace(_item=lambda voice: {"language": "en"})
        self.manager = VocalPreparation(
            self.root, speech, process_runner=self.generate, reference_builder=self.reference
        )
        self.addCleanup(self.manager.close)

    def save_options(self):
        (self.root / "config.defaults.json").write_text(json.dumps(self.defaults))

    def reference(self, job, text):
        self.references.append(job["voice"])
        return wav()

    def generate(self, command, **options):
        job_file = Path(command[-1])
        job = json.loads(job_file.read_text(encoding="utf-8"))
        self.calls.append(job["voice"])
        pack = job_file.parent / "pack"
        pack.mkdir()
        (pack / (self.clip_id + ".wav")).write_bytes(self.audio)
        manifest = {
            "version": 1,
            "id": job["packId"],
            "voice": job["voice"],
            "reviewStatus": "generated",
            "referenceSha256": job["referenceSha256"],
            "clips": [
                {
                    "id": self.clip_id,
                    "kind": "laughter",
                    "labels": {"en": "Laughter"},
                    "file": self.clip_id + ".wav",
                    **audio_details(self.audio),
                }
            ],
        }
        (pack / "manifest.json").write_text(json.dumps(manifest))

    def wait(self, phase):
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline:
            state = self.manager.status()
            if state["phase"] == phase:
                return state
            time.sleep(0.01)
        self.fail(self.manager.status())

    def test_empty_library_does_not_generate_default_sounds(self):
        self.uploads.delete("laughter", self.clip_id)
        self.assertEqual(self.manager.ensure("a")["phase"], "ready")
        self.assertEqual(self.references, [])
        self.assertEqual(self.calls, [])

    def test_uninitialized_library_does_not_use_legacy_recipes(self):
        (self.root / "library/index.json").unlink()
        (self.root / "recipe.json").write_text("invalid legacy recipe")
        self.assertEqual(self.manager.ensure("a")["phase"], "ready")
        self.assertEqual(self.references, [])
        self.assertEqual(self.calls, [])

    def test_disabled_library_never_prepares_sounds_even_on_retry(self):
        self.options["libraryDirectory"] = ""
        self.save_options()
        self.assertEqual(self.manager.ensure("a", retry=True)["phase"], "disabled")
        self.assertEqual(self.references, [])
        self.assertEqual(self.calls, [])

    def test_missing_pack_is_published_and_reused(self):
        self.manager.ensure("a")
        self.wait("ready")
        self.assertEqual(len(self.manager.library.catalog("a")["clips"]), 1)
        self.assertTrue(self.manager.library.catalog("a")["clips"][0]["unreviewed"])
        self.assertTrue(self.manager.library.catalog("b")["clips"][0]["original"])
        self.manager.ensure("a")
        self.assertEqual(self.calls, ["a"])

    def test_conversions_for_different_voices_are_cached_separately(self):
        for voice in ("a", "b"):
            self.manager.ensure(voice)
            self.wait("ready")
        for voice in ("a", "b"):
            self.assertFalse(self.manager.library.catalog(voice)["clips"][0]["original"])
        self.assertEqual(self.calls, ["a", "b"])

    def test_only_latest_selection_runs_and_stale_requests_are_ignored(self):
        entered = threading.Event()
        active = 0
        maximum = 0
        normal = self.generate

        def process(command, **options):
            nonlocal active, maximum
            job = json.loads(Path(command[-1]).read_text(encoding="utf-8"))
            active += 1
            maximum = max(maximum, active)
            try:
                if job["voice"] == "a":
                    entered.set()
                    self.assertTrue(options["cancel_event"].wait(3))
                    raise InterruptedError()
                normal(command, **options)
            finally:
                active -= 1

        self.manager.process_runner = process
        first = self.manager.ensure("a", client="tab", selection=1)
        self.assertTrue(entered.wait(3))
        self.manager.ensure("b", client="tab", selection=3)
        self.manager.ensure("a", client="tab", selection=2)
        self.manager.cancel("b", first["revision"])
        self.wait("ready")
        self.assertEqual(self.manager.status()["voice"], "b")
        self.assertTrue(self.manager.library.catalog("a")["clips"][0]["original"])
        self.assertFalse(self.manager.library.catalog("b")["clips"][0]["original"])
        self.assertEqual(maximum, 1)

    def test_cancel_keeps_partial_pack_hidden_and_does_not_restart_it(self):
        entered = threading.Event()

        def process(command, **options):
            entered.set()
            options["cancel_event"].wait(3)
            raise InterruptedError()

        self.manager.process_runner = process
        state = self.manager.ensure("a")
        self.assertTrue(entered.wait(3))
        self.manager.cancel("a", state["revision"])
        self.wait("cancelled")
        self.assertTrue(self.manager.library.catalog("a")["clips"][0]["original"])
        self.assertEqual(self.manager.ensure("a")["phase"], "cancelled")
        self.manager.process_runner = self.generate
        self.manager.ensure("a", retry=True)
        self.wait("ready")

    def test_failure_is_retryable_without_publishing_incomplete_audio(self):
        def process(*args, **kwargs):
            raise RuntimeError("fixture failure")

        self.manager.process_runner = process
        self.manager.ensure("a")
        self.wait("error")
        self.assertTrue(self.manager.library.catalog("a")["clips"][0]["original"])
        self.manager.process_runner = self.generate
        self.manager.ensure("a", retry=True)
        self.wait("ready")

    def test_validation_failure_is_logged_and_partial_pack_is_preserved(self):
        def process(command, **options):
            job_file = Path(command[-1])
            job = json.loads(job_file.read_text(encoding="utf-8"))
            pack = job_file.parent / "pack"
            pack.mkdir()
            (pack / (self.clip_id + ".wav")).write_bytes(wav())
            (pack / "manifest.json").write_text(
                json.dumps(
                    {
                        "version": 1,
                        "id": job["packId"],
                        "voice": job["voice"],
                        "referenceSha256": job["referenceSha256"],
                        "clips": [
                            {
                                "id": self.clip_id,
                                "kind": "laughter",
                                "labels": {"en": "Laughter"},
                                "file": self.clip_id + ".wav",
                                **{**audio_details(wav()), "sha256": "invalid"},
                            }
                        ],
                    }
                )
            )

        self.manager.process_runner = process
        self.manager.ensure("a")
        self.wait("error")
        logs = list((self.root / "logs").glob("vocal-prepare-*.log"))
        failures = list((self.root / "logs").glob("vocal-failure-*"))
        self.assertEqual(len(failures), 1)
        self.assertEqual(len(logs), 1)
        self.assertIn("phase=validate_start", logs[0].read_text(encoding="utf-8"))
        self.assertIn("preparation_error", logs[0].read_text(encoding="utf-8"))
        self.assertTrue((failures[0] / "pack/manifest.json").is_file())
        self.assertTrue((failures[0] / "pack" / (self.clip_id + ".wav")).is_file())

    def test_explicitly_disabled_generation_starts_no_reference(self):
        self.options["automatic"] = False
        self.save_options()
        self.assertEqual(self.manager.ensure("a")["phase"], "disabled")
        self.assertEqual(self.references, [])
        self.options["automatic"] = True
        self.save_options()
        self.manager.ensure("a")
        self.wait("ready")

    def test_library_change_prevents_publication_of_deleted_sources(self):
        normal = self.generate

        def process(command, **options):
            normal(command, **options)
            self.uploads.delete("laughter", self.clip_id)

        self.manager.process_runner = process
        self.manager.ensure("a")
        self.wait("cancelled")
        self.assertEqual(self.manager.library.catalog("a")["clips"], [])


if __name__ == "__main__":
    unittest.main()
