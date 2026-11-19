"""Bounded local recordings paired with transcription and browser routing decisions."""

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import threading


class RecognitionDiagnostics:
    def __init__(self, root):
        root = Path(root)
        self.logs = root / "logs" / "recognition"
        self.audio = root / "test-output" / "recognition"
        self.lock = threading.RLock()

    def _path(self, identifier):
        if not isinstance(identifier, str) or not re.fullmatch(r"[A-Za-z0-9_-]{16,64}", identifier):
            raise ValueError("Invalid recognition diagnostic ID.")
        return self.logs / f"{identifier}.json"

    def _write(self, path, record):
        temporary = path.with_suffix(".json.tmp")
        temporary.write_text(
            json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        temporary.replace(path)

    def start(self, identifier, data, options, maximum):
        with self.lock:
            path = self._path(identifier)
            self.logs.mkdir(parents=True, exist_ok=True)
            self.audio.mkdir(parents=True, exist_ok=True)
            # Keep both artifacts bounded, including failed or interrupted requests.
            previous = sorted(self.logs.glob("*.json"), key=lambda item: item.stat().st_mtime_ns)
            for old in previous[: max(0, len(previous) - maximum + 1)]:
                (self.audio / f"{old.stem}.wav").unlink(missing_ok=True)
                old.unlink()
            wav = self.audio / f"{identifier}.wav"
            wav.write_bytes(data)
            self._write(
                path,
                {
                    "id": identifier,
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "audio_file": f"test-output/recognition/{identifier}.wav",
                    "audio_sha256": hashlib.sha256(data).hexdigest(),
                    "options": options,
                    "phase": "received",
                    "routing": {"outcome": "pending"},
                },
            )

    def update(self, identifier, **values):
        with self.lock:
            path = self._path(identifier)
            if not path.is_file():
                return False
            record = json.loads(path.read_text(encoding="utf-8"))
            record.update(values)
            self._write(path, record)
            return True

    def route(self, identifier, report):
        outcomes = {
            "stale",
            "stopped",
            "blocked",
            "rejected",
            "empty",
            "actions",
            "camera",
            "music",
            "animation",
            "wake",
            "stop",
            "question",
            "ignore",
            "limit",
            "error",
        }
        if not isinstance(report, dict) or report.get("outcome") not in outcomes:
            raise ValueError("Invalid recognition routing outcome.")
        if (
            not isinstance(report.get("microphone", ""), str)
            or len(report.get("microphone", "")) > 300
        ):
            raise ValueError("Invalid diagnostic microphone label.")
        # Retain only explicitly supported fields from the local browser.
        allowed = {"outcome", "microphone", "capture", "status", "routed_text", "auto_send"}
        if not report.keys() <= allowed:
            raise ValueError("Invalid recognition routing fields.")
        for key in ("status", "routed_text"):
            if key in report and (not isinstance(report[key], str) or len(report[key]) > 16000):
                raise ValueError("Invalid recognition routing text.")
        if "auto_send" in report and type(report["auto_send"]) is not bool:
            raise ValueError("Invalid recognition automatic sending flag.")
        capture = report.get("capture", {})
        if not isinstance(capture, dict) or not capture.keys() <= {
            "threshold",
            "silence_ms",
            "voiced_ms",
            "sample_rate",
            "limit",
        }:
            raise ValueError("Invalid diagnostic capture settings.")
        for key, value in capture.items():
            if key == "limit":
                if type(value) is not bool:
                    raise ValueError("Invalid diagnostic recording limit.")
            elif type(value) not in (int, float) or not -200 <= value <= 1_000_000:
                raise ValueError("Invalid diagnostic capture value.")
        return self.update(identifier, routing=report)
