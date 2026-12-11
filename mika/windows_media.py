"""Transport controls for the selected Windows media session."""

import json
import os
from pathlib import Path
from queue import Empty, Queue
import re
import subprocess
from threading import Lock, Thread


MEDIA_ACTIONS = frozenset({"next", "pause", "play", "previous", "stop"})
MEDIA_ERRORS = {
    "missing": (409, "The selected Windows media session has ended. Select a player again."),
    "unsupported": (409, "The selected player does not support this command."),
    "rejected": (409, "The selected player did not accept the command."),
    "unavailable": (503, "Windows media sessions are unavailable."),
}


class MediaSessionError(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class WindowsMedia:
    def __init__(self, root):
        self.script = Path(root) / "scripts/windows_media.ps1"
        self.lock = Lock()
        self.process = None

    def list(self):
        return self._request({"action": "list"})

    def control(self, request):
        if (
            set(request) != {"action", "id"}
            or not isinstance(request["id"], str)
            or not re.fullmatch(r"[a-f0-9]{32}", request["id"])
            or not isinstance(request["action"], str)
            or request["action"] not in MEDIA_ACTIONS
        ):
            raise MediaSessionError(400, "Invalid Windows media command.")
        return self._request(request)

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

        Thread(target=read_responses, name="windows-media-responses", daemon=True).start()

    def _request(self, request):
        if os.name != "nt":
            raise MediaSessionError(503, "Windows media sessions require Windows.")
        with self.lock:
            try:
                if self.process is None or self.process.poll() is not None:
                    self._start()
                self.process.stdin.write(json.dumps(request) + "\n")
                self.process.stdin.flush()
                result = json.loads(self.responses.get(timeout=12))
            except (OSError, Empty, ValueError) as error:
                self._stop()
                raise MediaSessionError(*MEDIA_ERRORS["unavailable"]) from error
        if "error" in result:
            raise MediaSessionError(*MEDIA_ERRORS.get(result["error"], MEDIA_ERRORS["unavailable"]))
        return result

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
