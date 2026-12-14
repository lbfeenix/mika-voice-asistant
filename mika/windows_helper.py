"""Serialized JSON requests to a local Windows PowerShell helper."""

import json
import os
from pathlib import Path
from queue import Empty, Queue
import subprocess
from threading import Lock, Thread


class WindowsHelperError(RuntimeError):
    pass


class WindowsJsonHelper:
    def __init__(self, script):
        self.script = Path(script)
        self.lock = Lock()
        self.process = None

    def _start(self):
        self._stop()
        executable = (
            Path(os.environ.get("SystemRoot", r"C:\Windows"))
            / "System32/WindowsPowerShell/v1.0/powershell.exe"
        )
        self.process = subprocess.Popen(
            [
                str(executable),
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(self.script),
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            encoding="utf-8",
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        responses = self.responses = Queue()
        stream = self.process.stdout

        def read_responses():
            try:
                with stream:
                    for line in stream:
                        responses.put(line)
            finally:
                responses.put("")

        Thread(target=read_responses, name=f"{self.script.stem}-responses", daemon=True).start()

    def request(self, request):
        if os.name != "nt":
            raise WindowsHelperError("Windows helper requires Windows.")
        with self.lock:
            try:
                if self.process is None or self.process.poll() is not None:
                    self._start()
                self.process.stdin.write(json.dumps(request) + "\n")
                self.process.stdin.flush()
                result = json.loads(self.responses.get(timeout=12))
                if not isinstance(result, dict):
                    raise ValueError("Invalid response from Windows helper.")
                return result
            except (OSError, Empty, ValueError) as error:
                self._stop()
                raise WindowsHelperError("Windows helper is unavailable.") from error

    def _stop(self):
        process, self.process = self.process, None
        if process is not None:
            if process.poll() is None:
                process.kill()
            process.wait()
            process.stdin.close()

    def close(self):
        with self.lock:
            self._stop()
