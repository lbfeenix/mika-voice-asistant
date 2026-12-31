"""Own headset HTTPS and the shared Windows output in one server-independent process."""

import base64
import json
import queue
from pathlib import Path
import subprocess
import sys
import threading

from mika.music_capture import MusicCapture, MusicCaptureBusy, MusicCaptureError
from mika.process_tree import close_owned_process_tree, start_owned_process
from mika.quest import QuestError
from mika.quest_service import QuestService, send_stream


class MediaHost:
    """The direct TLS connection never crosses the desktop control pipe."""

    def __init__(self, directory):
        self.music = MusicCapture()
        self.quest = QuestService(directory, loopback=self.music.providers["windows-loopback"])
        self.desktop_capture = None
        self.commands = {
            "enable": self.enable,
            "settings": self.quest.settings,
            "desktop": self.quest.desktop,
            "sources": self.music.sources,
            "start": self.music.start,
            "snapshot": self.music.snapshot,
            "mobile_features": self.music.mobile_features,
            "stop": self.music.stop,
            "pause": self.music.pause,
            "open_pcm": self.open_pcm,
            "read_pcm": self.read_pcm,
            "close_pcm": self.close_pcm,
        }

    def enable(self, port):
        self.quest.start(port)
        return bool(self.quest.server)

    def open_pcm(self, page):
        # Only the desktop WebRTC fallback ever pulls PCM across this pipe.
        self.close_pcm()
        self.desktop_capture = self.quest.desktop_pcm(page)
        return next(self.desktop_capture, None)

    def read_pcm(self):
        if self.desktop_capture is None:
            return None
        chunk = next(self.desktop_capture, None)
        return base64.b64encode(chunk).decode("ascii") if chunk is not None else None

    def close_pcm(self):
        if self.desktop_capture is not None:
            self.desktop_capture.close()
            self.desktop_capture = None

    def close(self):
        self.close_pcm()
        self.quest.close()
        self.music.close()


def serve(directory):
    output = sys.stdout.buffer
    sys.stdout = sys.stderr
    host = MediaHost(directory)
    try:
        for line in sys.stdin.buffer:
            try:
                command, args = json.loads(line)
                result = {"value": host.commands[command](*args)}
                payload = json.dumps(result, separators=(",", ":"), allow_nan=False)
            except (
                MusicCaptureBusy,
                MusicCaptureError,
                QuestError,
                ValueError,
                OSError,
                KeyError,
                TypeError,
                AttributeError,
                RuntimeError,
            ) as error:
                payload = json.dumps({"error": type(error).__name__, "message": str(error)})
            output.write(payload.encode() + b"\n")
            output.flush()
    finally:
        host.close()


class RemoteMusic:
    def __init__(self, request):
        self.request = request

    def sources(self):
        return self.request("sources")

    def start(self, session, source, device_id=""):
        return self.request("start", session, source, device_id)

    def stop(self, session):
        return self.request("stop", session)

    def snapshot(self, session, after=None):
        return self.request("snapshot", session, after)

    def mobile_features(self):
        return self.request("mobile_features")

    def pause(self):
        self.request("pause")


class MediaProcess:
    """Private, serialized requests over inherited pipes. No new listening ports."""

    def __init__(self, directory):
        self.directory = directory.resolve()
        self.record = self.directory / "pairing.json"
        self.music = RemoteMusic(self.request)
        self.lock = threading.RLock()
        self.process = None
        self.server = False
        self.port = None
        self.closed = False
        self.streaming = threading.Lock()

    def _launch(self):
        self._stop()
        process = start_owned_process(
            [sys.executable, "-m", "mika.media_worker", str(self.directory)],
            cwd=Path(__file__).resolve().parents[1],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        self.process = process
        self.replies = queue.SimpleQueue()
        threading.Thread(
            target=self._read_replies,
            args=(process.stdout, self.replies),
            name="media-replies",
            daemon=True,
        ).start()

    @staticmethod
    def _read_replies(pipe, replies):
        try:
            for line in pipe:
                replies.put(line)
        finally:
            replies.put(None)

    def request(self, command, *args):
        with self.lock:
            if command == "pause" and (self.process is None or self.process.poll() is not None):
                return
            if self.closed:
                raise MusicCaptureError("The audio service is shutting down.")
            try:
                if self.process is None or self.process.poll() is not None:
                    self._launch()
                    if self.port and command not in ("enable", "settings") and self.record.exists():
                        self.server = self._exchange("enable", self.port)
                return self._exchange(command, *args)
            except (OSError, queue.Empty, subprocess.SubprocessError) as error:
                self._stop()
                raise MusicCaptureError("The Windows audio service stopped.") from error

    def _exchange(self, command, *args):
        payload = json.dumps([command, args], allow_nan=False).encode()
        self.process.stdin.write(payload + b"\n")
        self.process.stdin.flush()
        # Pairing can include a headset bundle build. Routine commands have a short deadline.
        line = self.replies.get(timeout=45 if command in ("enable", "settings") else 10)
        if line is None:
            raise BrokenPipeError("The media worker exited.")
        try:
            reply = json.loads(line)
        except ValueError as error:
            raise OSError("Invalid audio service response.") from error
        if "error" in reply:
            exception = {
                "MusicCaptureBusy": MusicCaptureBusy,
                "ValueError": ValueError,
            }.get(reply["error"], MusicCaptureError)
            raise exception(reply["message"])
        return reply["value"]

    def _stop(self):
        process, self.process = self.process, None
        if process is None:
            return
        try:
            try:
                process.stdin.close()
            except BrokenPipeError:
                # The worker may have exited before the shutdown request.
                pass
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        finally:
            close_owned_process_tree(process)
            process.stdout.close()

    def close(self):
        with self.lock:
            self.closed = True
            self.server = False
            self._stop()

    def start(self, port):
        with self.lock:
            self.port = port
            try:
                self.server = self.request("enable", port)
            except MusicCaptureError as error:
                self.server = False
                print(f"Could not start the headset service: {error}")

    def settings(self, data, port):
        with self.lock:
            self.port = port
            if not isinstance(data, dict):
                raise ValueError("Invalid headset request.")
            if (
                data.get("action") == "status"
                and self.server
                and (self.process is None or self.process.poll() is not None)
            ):
                self.start(port)
            result = self.request("settings", data, port)
            self.server = bool(result.get("url"))
            return result

    def desktop(self, page, data, settings):
        return self.request("desktop", page, data, settings)

    def stream(self, handler, page):
        if not self.streaming.acquire(blocking=False):
            return handler.reply(409, {"error": "Headset audio is already playing."})
        try:
            return send_stream(handler, self._desktop_pcm(page), handler.reply)
        finally:
            self.streaming.release()

    def _desktop_pcm(self, page):
        with self.lock:
            details = self.request("open_pcm", page)
            owner = self.process
        if not details:
            return
        try:
            yield details
            while True:
                with self.lock:
                    if self.closed or owner is not self.process or owner.poll() is not None:
                        return
                    chunk = self.request("read_pcm")
                if chunk is None:
                    return
                yield base64.b64decode(chunk, validate=True)
        finally:
            with self.lock:
                if not self.closed and owner is self.process and owner.poll() is None:
                    self.request("close_pcm")


if __name__ == "__main__":
    serve(Path(sys.argv[1]))
