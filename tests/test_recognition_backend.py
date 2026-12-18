"""Disposable recognition releases a busy worker without waiting for model inference."""

import subprocess
import sys
import threading
import time
import unittest
from unittest.mock import patch

from mika.recognition_backend import RecognitionBackend


class RecognitionWorkerTests(unittest.TestCase):
    def test_protocol_and_termination_during_inference(self):
        backend = RecognitionBackend(".")
        script = """
import json, sys, time
for line in sys.stdin:
    message = json.loads(line)
    if message['action'] == 'prepare':
        print(json.dumps({'ok': True, 'loaded': True}), flush=True)
    else:
        time.sleep(120)
"""
        original_popen = subprocess.Popen

        def spawn(*args, **kwargs):
            return original_popen([sys.executable, "-u", "-c", script], **kwargs)

        with (
            patch.object(backend, "python_path", return_value=sys.executable),
            patch("mika.recognition_backend.subprocess.Popen", side_effect=spawn),
        ):
            self.assertTrue(backend.prepare("turbo", "cpu", True))
            process = backend.process
            errors = []
            started = threading.Event()

            def inference():
                started.set()
                try:
                    backend._request({"action": "transcribe"})
                except RuntimeError as error:
                    errors.append(error)

            worker = threading.Thread(target=inference)
            worker.start()
            started.wait(2)
            backend.suspended = True
            before = time.monotonic()
            backend.close()
            worker.join(5)
            self.assertFalse(worker.is_alive())
            self.assertLess(time.monotonic() - before, 10)
            self.assertIsNotNone(process.poll())
            self.assertTrue(errors)
            self.assertIsNone(backend.process)
            with self.assertRaisesRegex(RuntimeError, "paused"):
                backend.prepare("turbo", "cpu", True)
            backend.suspended = False
            self.assertTrue(backend.prepare("turbo", "cpu", True))
            backend.close()


if __name__ == "__main__":
    unittest.main()
