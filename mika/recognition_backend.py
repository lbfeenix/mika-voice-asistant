"""A disposable STT process so yielding releases its CUDA context and CPU runtime."""

import base64
import json
from pathlib import Path
import queue
import subprocess
import sys
import threading
from types import SimpleNamespace

from mika.xtts_backend import XttsBackend


class RecognitionBackend:
    def __init__(self, root):
        self.root = Path(root)
        self.lock = threading.RLock()
        self.process = None
        self.suspended = False

    def _request(self, request):
        with self.lock:
            if self.suspended:
                raise RuntimeError("Speech recognition is paused to save resources.")
            if self.process is None or self.process.poll() is not None:
                self.process = subprocess.Popen(
                    [sys.executable, "-u", "-m", "mika.recognition_worker"],
                    cwd=self.root,
                    stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE,
                    stderr=None,
                    creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
                )
            process = self.process
            responses = queue.Queue(maxsize=1)

            def read():
                try:
                    responses.put(process.stdout.readline(16 * 1024 * 1024))
                except OSError:
                    responses.put(b"")

            try:
                process.stdin.write(json.dumps(request).encode() + b"\n")
                process.stdin.flush()
                reader = threading.Thread(target=read, daemon=True)
                reader.start()
                response = json.loads(responses.get(timeout=600))
                if not response.get("ok"):
                    raise RuntimeError(response.get("error", "Speech recognition failed."))
                return response
            except (OSError, ValueError, queue.Empty) as error:
                self.close()
                raise RuntimeError("The speech recognition worker stopped or timed out.") from error

    def prepare(self, model, device, cached_only):
        return self._request(
            {"action": "prepare", "model": model, "device": device, "cached_only": cached_only}
        )["loaded"]

    def transcribe(self, audio, **options):
        response = self._request(
            {
                "action": "transcribe",
                "audio": base64.b64encode(audio.getvalue()).decode("ascii"),
                "options": options,
            }
        )
        return (
            iter(SimpleNamespace(**part) for part in response["segments"]),
            SimpleNamespace(language=response["language"]),
        )

    def close(self):
        # Kill before taking the request lock so in-flight inference cannot block yielding.
        while not self.lock.acquire(timeout=0.1):
            process = self.process
            if process is not None and process.poll() is None:
                XttsBackend._terminate(process)
        self.lock.release()
        process = self.process
        if process is not None and process.poll() is None:
            XttsBackend._terminate(process)
        with self.lock:
            if self.process is process:
                self.process = None
            if process is not None:
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)
                for stream in (process.stdin, process.stdout):
                    stream.close()
