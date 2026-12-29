"""Packet timing for direct headset playback. Never retain PCM or credentials."""

import json
import queue
import secrets
import threading
import time
from logging.handlers import RotatingFileHandler


class AudioTrace:
    def __init__(self, directory):
        self.directory = directory
        self.id = secrets.token_hex(6)
        self.start = time.perf_counter_ns()
        self.pending = queue.Queue(maxsize=32)
        self.lost = 0
        self.thread = threading.Thread(target=self.write, daemon=True)
        self.thread.start()

    def record(self, **fields):
        try:
            self.pending.put_nowait(
                {"stream": self.id, "time": time.time(), "lostReports": self.lost, **fields}
            )
        except queue.Full:
            self.lost += 1

    def playback(self, trace):
        if not isinstance(trace, dict) or trace.get("stream") != self.id:
            return
        fields = (
            "report",
            "rate",
            "frame",
            "received",
            "consumed",
            "speedPpm",
            "targetPpm",
            "interruptions",
            "overflows",
            "minimum",
            "underrunFrame",
            "lastPacket",
        )
        if not all(type(trace.get(key)) is int and abs(trace[key]) < 2**53 for key in fields):
            return
        arrivals = trace.get("arrivals")
        if not isinstance(arrivals, list) or len(arrivals) > 400:
            return
        if any(
            not isinstance(row, list)
            or len(row) != 3
            or any(type(value) is not int or not 0 <= value < 2**53 for value in row)
            for row in arrivals
        ):
            return
        metrics = {key: trace[key] for key in fields}
        skipped = trace.get("skippedFrames")
        if type(skipped) is int and 0 <= skipped < 2**53:
            metrics["skippedFrames"] = skipped
        self.record(quest=metrics, arrivals=arrivals)

    def write(self):
        try:
            self.directory.mkdir(parents=True, exist_ok=True)
            handler = RotatingFileHandler(
                self.directory / "quest-audio.jsonl",
                maxBytes=16_000_000,
                backupCount=2,
                encoding="utf-8",
            )
            try:
                while True:
                    row = self.pending.get()
                    if row is None:
                        return
                    line = json.dumps(row, separators=(",", ":"), allow_nan=False)
                    if handler.stream.tell() + len(line) >= handler.maxBytes:
                        handler.doRollover()
                    handler.stream.write(line + "\n")
                    handler.flush()
            finally:
                handler.close()
        except OSError as error:
            print(f"Could not write headset audio diagnostics: {error}")

    def close(self):
        if self.thread.is_alive():
            try:
                self.pending.put(None, timeout=1)
            except queue.Full:
                print("Headset diagnostics writer is stalled.")
            self.thread.join(timeout=1)
