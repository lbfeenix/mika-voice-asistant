"""Pair exact PCM with recognition and routing decisions without a real microphone."""

import hashlib
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.config_defaults import load_defaults, validate_recognition
from mika.recognition_diagnostics import RecognitionDiagnostics
from mika.recognition_reference import join_reference
from tests.test_backend import silence
from tests.test_stt_quality import segment


class RecognitionDiagnosticTests(unittest.TestCase):
    def setUp(self):
        Path("test-output").mkdir(exist_ok=True)
        self.directory = tempfile.TemporaryDirectory(dir="test-output")
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.diagnostics = RecognitionDiagnostics(self.root)
        self.identifier = "attempt_0000000001"

    def record(self, identifier=None):
        self.diagnostics.start(identifier or self.identifier, silence(), {"model": "turbo"}, 2)

    def read(self, identifier=None):
        return json.loads(self.diagnostics._path(identifier or self.identifier).read_text("utf-8"))

    def test_exact_audio_survives_result_and_routing_updates_and_restart(self):
        self.record()
        self.diagnostics.update(self.identifier, phase="done", result={"raw_text": "Mikko wave"})
        restarted = RecognitionDiagnostics(self.root)
        self.assertTrue(restarted.route(self.identifier, {"outcome": "ignore"}))
        record = self.read()
        self.assertEqual(record["result"]["raw_text"], "Mikko wave")
        self.assertEqual(record["routing"]["outcome"], "ignore")
        audio = (self.root / record["audio_file"]).read_bytes()
        self.assertEqual(audio, silence())
        self.assertEqual(record["audio_sha256"], hashlib.sha256(audio).hexdigest())
        self.assertTrue(record["created_at"].endswith("+00:00"))

    def test_retention_removes_only_the_old_pair(self):
        self.record()
        self.record("attempt_0000000002")
        self.record("attempt_0000000003")
        self.assertEqual(len(list(self.diagnostics.logs.glob("*.json"))), 2)
        self.assertEqual(len(list(self.diagnostics.audio.glob("*.wav"))), 2)
        self.assertFalse(self.diagnostics._path(self.identifier).exists())
        self.assertFalse(self.diagnostics.route(self.identifier, {"outcome": "stale"}))

    def test_invalid_routing_cannot_write_arbitrary_paths_or_fields(self):
        for identifier, report in (
            ("../../outside", {"outcome": "ignore"}),
            (self.identifier, {"outcome": "invented"}),
            (self.identifier, {"outcome": "ignore", "unexpected": "value"}),
            (self.identifier, {"outcome": "ignore", "capture": {"sample_rate": float("nan")}}),
        ):
            with self.subTest(identifier=identifier, report=report), self.assertRaises(ValueError):
                self.diagnostics.route(identifier, report)

    def test_diagnostic_config_is_opt_in_and_retention_is_an_integer(self):
        defaults = load_defaults()["speechRecognition"]
        self.assertFalse(defaults["diagnosticRecording"])
        self.assertFalse(defaults["questionArchive"])
        self.assertEqual(defaults["questionArchiveMaxRecords"], 5)
        for value in (0, 201, 1.5, True):
            for key in ("diagnosticMaxRecords", "questionArchiveMaxRecords"):
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    validate_recognition({key: value}, partial=True)

    def transcribe(self, model, identifier, *, archive_id=None):
        tuning = load_defaults()["speechRecognition"]
        tuning["diagnosticRecording"] = identifier is not None
        tuning["questionArchive"] = archive_id is not None
        with (
            patch.object(server, "RECOGNITION_DIAGNOSTICS", self.diagnostics),
            patch.object(server, "MODEL", model),
            patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
            patch.object(server, "update") as update,
        ):
            server.JOB_LOCK.acquire()
            server.transcribe(
                silence(),
                "turbo",
                "cpu",
                True,
                True,
                tuning=tuning,
                diagnostic_id=identifier,
                archive_id=archive_id,
            )
            return update.call_args.kwargs

    def test_real_transcription_path_pairs_rejected_text_and_errors(self):
        model = Mock()
        model.transcribe.return_value = (iter([segment("Mikko wave", probability=0.8)]), None)
        result = self.transcribe(model, self.identifier)
        self.assertTrue(result["result"]["rejected"])
        self.assertEqual(self.read()["result"]["raw_text"], "Mikko wave")
        self.assertEqual(self.read()["routing"]["outcome"], "pending")
        model.transcribe.side_effect = RuntimeError("Example decoder error")
        self.transcribe(model, "attempt_0000000002")
        self.assertEqual(self.read("attempt_0000000002")["phase"], "error")

    def test_disabled_diagnostics_write_nothing(self):
        model = Mock()
        model.transcribe.return_value = (iter([segment("Mika wave")]), None)
        self.transcribe(model, None)
        self.assertFalse(self.diagnostics.logs.exists())
        self.assertFalse(self.diagnostics.audio.exists())
        self.assertFalse(self.diagnostics.question_audio.exists())

    def test_archive_saves_only_accepted_questions_independently_of_diagnostics(self):
        model = Mock()
        model.transcribe.return_value = (iter([segment("Miko, what time is it?")]), None)
        result = self.transcribe(model, None, archive_id=self.identifier)["result"]
        self.assertEqual(result["question_archive_id"], self.identifier)
        self.assertFalse(self.diagnostics.question_audio.exists())
        routed = {"outcome": "question", "reason": "address", "routed_text": "what time is it?"}
        self.assertTrue(self.diagnostics.route(self.identifier, routed))
        self.assertTrue(self.diagnostics.route(self.identifier, routed))
        self.assertFalse(self.diagnostics.logs.exists())
        path = self.diagnostics.question_logs / f"{self.identifier}.json"
        record = json.loads(path.read_text("utf-8"))
        self.assertIn("Miko", record["result"]["raw_text"])
        self.assertEqual(record["routing"], routed)
        self.assertEqual((self.root / record["audio_file"]).read_bytes(), silence())

    def test_question_archive_rotates_only_its_own_pairs_and_excludes_reference_audio(self):
        self.record()
        original = silence()
        joined, _, target_seconds = join_reference(original, original, "after")
        result = {"reference_audio": {"target_seconds": target_seconds}}
        for number in range(2, 6):
            identifier = f"attempt_{number:010d}"
            self.diagnostics.stage_question(
                identifier, joined, result, "2026-11-30T00:00:00+00:00", 2
            )
            outcome = "ignore" if number == 5 else "question"
            self.assertTrue(self.diagnostics.route(identifier, {"outcome": outcome}))
        expected = {"attempt_0000000003", "attempt_0000000004"}
        self.assertEqual({p.stem for p in self.diagnostics.question_logs.glob("*.json")}, expected)
        self.assertEqual({p.stem for p in self.diagnostics.question_audio.glob("*.wav")}, expected)
        self.assertEqual(
            (self.diagnostics.question_audio / "attempt_0000000004.wav").read_bytes(), original
        )
        self.assertTrue(self.diagnostics._path(self.identifier).exists())

    def test_http_routing_requires_token_and_updates_only_matching_record(self):
        self.record()
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{http.server_port}/api/recognition/diagnostics"
        body = json.dumps({"id": self.identifier, "outcome": "animation"}).encode()
        with patch.object(server, "RECOGNITION_DIAGNOSTICS", self.diagnostics):
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(url, data=body))
            self.assertEqual(error.exception.code, 403)
            request = Request(url, data=body, headers={"X-Local-Token": server.APP_TOKEN})
            with urlopen(request) as response:
                self.assertTrue(json.load(response)["saved"])
        self.assertEqual(self.read()["routing"]["outcome"], "animation")


if __name__ == "__main__":
    unittest.main()
