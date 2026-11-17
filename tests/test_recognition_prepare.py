"""Recognition warmup stays offline and cannot race an active transcription."""

import json
from pathlib import Path
import tempfile
import threading
import sys
from types import ModuleType
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from tests.test_backend import silence
from tests.test_stt_quality import segment


class RecognitionPreparation(unittest.TestCase):
    def setUp(self):
        whisper = ModuleType("faster_whisper")
        whisper.WhisperModel = Mock()
        whisper.utils = ModuleType("faster_whisper.utils")
        whisper.utils.download_model = Mock()
        modules = patch.dict(
            sys.modules,
            {"faster_whisper": whisper, "faster_whisper.utils": whisper.utils},
        )
        modules.start()
        self.addCleanup(modules.stop)

    def test_cached_model_is_reused_without_downloading(self):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "model.bin").touch()
            with (
                patch.object(server, "MODEL", None),
                patch.object(server, "MODEL_KEY", None),
                patch("faster_whisper.utils.download_model", return_value=folder) as download,
                patch("faster_whisper.WhisperModel") as model,
            ):
                with server.MODEL_LOCK:
                    server.load_recognition_model("turbo", "cuda", cached_only=True, isolated=False)
                    server.load_recognition_model("turbo", "cuda", isolated=False)
                download.assert_called_once_with("turbo", local_files_only=True)
                model.assert_called_once_with(
                    folder, device="cuda", compute_type="int8_float16", cpu_threads=4, num_workers=1
                )

    def test_missing_cache_does_not_download_or_discard_current_model(self):
        current = object()
        with (
            patch.object(server, "MODEL", current),
            patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
            patch("faster_whisper.utils.download_model", side_effect=FileNotFoundError) as download,
            patch("faster_whisper.WhisperModel") as model,
        ):
            with server.MODEL_LOCK:
                server.load_recognition_model("large-v3", "cuda", cached_only=True, isolated=False)
            download.assert_called_once_with("large-v3", local_files_only=True)
            model.assert_not_called()
            self.assertIs(server.MODEL, current)

    def test_preload_failure_releases_lock_without_changing_job_state(self):
        original = dict(server.STATE)
        with patch.object(
            server, "load_recognition_model", side_effect=RuntimeError("Unavailable")
        ):
            server.MODEL_LOCK.acquire()
            server.prepare_recognition("turbo", "cuda")
        self.assertFalse(server.MODEL_LOCK.locked())
        self.assertEqual(server.STATE, original)

    def test_transcription_waits_for_preload_and_keeps_job_ownership(self):
        model = Mock()
        model.transcribe.return_value = (iter([segment("Hello Mika.")]), Mock(language="en"))
        entered = threading.Event()
        original_loader = server.load_recognition_model

        def load(*args, **kwargs):
            entered.set()
            return original_loader(*args, **kwargs)

        with (
            patch.object(server, "MODEL", model),
            patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
            patch.object(server, "load_recognition_model", side_effect=load),
            patch.object(server, "update") as update,
        ):
            server.MODEL_LOCK.acquire()
            server.JOB_LOCK.acquire()
            worker = threading.Thread(
                target=server.transcribe, args=(silence(), "turbo", "cpu", True)
            )
            worker.start()
            try:
                self.assertFalse(entered.wait(0.05), "Inference must not race preloading")
                self.assertTrue(server.JOB_LOCK.locked())
            finally:
                server.MODEL_LOCK.release()
                worker.join(5)
            self.assertFalse(worker.is_alive())
            self.assertFalse(server.JOB_LOCK.locked())
            self.assertEqual(update.call_args.kwargs["phase"], "done")
            self.assertEqual(update.call_args.kwargs["result"]["text"], "Hello Mika.")


class RecognitionPreparationHttp(unittest.TestCase):
    def test_token_validation_and_nonblocking_preparation(self):
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        endpoint = f"http://127.0.0.1:{http.server_port}/api/recognition/prepare"

        def post(body, token=True):
            return urlopen(
                Request(
                    endpoint,
                    data=json.dumps(body).encode(),
                    headers={"X-Local-Token": server.APP_TOKEN} if token else {},
                )
            )

        try:
            with self.assertRaises(HTTPError) as error:
                post({"model": "turbo", "device": "cpu"}, token=False)
            self.assertEqual(error.exception.code, 403)
            with self.assertRaises(HTTPError) as error:
                post({"model": "../missing", "device": "cpu"})
            self.assertEqual(error.exception.code, 400)
            server.MODEL_LOCK.acquire()
            try:
                with post({"model": "turbo", "device": "cpu"}) as response:
                    self.assertFalse(json.load(response)["accepted"])
            finally:
                server.MODEL_LOCK.release()
            with patch.object(server, "load_recognition_model") as load:
                with post({"model": "turbo", "device": "cpu"}) as response:
                    self.assertEqual(response.status, 202)
                    self.assertTrue(json.load(response)["accepted"])
                with server.MODEL_LOCK:
                    load.assert_called_once_with("turbo", "cpu", cached_only=True)
        finally:
            http.shutdown()
            http.server_close()


if __name__ == "__main__":
    unittest.main()
