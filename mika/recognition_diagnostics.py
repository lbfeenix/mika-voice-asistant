"""Bounded local recordings paired with transcription and browser routing decisions."""

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import threading

from mika.recognition_reference import read_pcm, write_pcm


class RecognitionDiagnostics:
    def __init__(self, root):
        root = Path(root)
        self.logs = root / "logs" / "recognition"
        self.audio = root / "test-output" / "recognition"
        self.question_logs = root / "logs" / "voice-questions"
        self.question_audio = root / "test-output" / "voice-questions"
        self.pending_questions = {}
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

    def stage_question(self, identifier, data, result, created_at, maximum):
        with self.lock:
            self.pending_questions[identifier] = (data, result, created_at, maximum)
            # Bound memory use if the browser stops reporting routing decisions.
            if len(self.pending_questions) > 4:
                del self.pending_questions[next(iter(self.pending_questions))]

    def _save_question(self, identifier, report, candidate):
        data, result, created_at, maximum = candidate
        if reference := result.get("reference_audio"):
            target_bytes = round(reference["target_seconds"] * 16000) * 2
            data = write_pcm(read_pcm(data)[:target_bytes])
        self.question_logs.mkdir(parents=True, exist_ok=True)
        self.question_audio.mkdir(parents=True, exist_ok=True)
        wav = self.question_audio / f"{identifier}.wav"
        temporary = wav.with_suffix(".wav.tmp")
        path = self.question_logs / f"{identifier}.json"
        try:
            temporary.write_bytes(data)
            temporary.replace(wav)
            self._write(
                path,
                {
                    "id": identifier,
                    "created_at": created_at,
                    "audio_file": f"test-output/voice-questions/{wav.name}",
                    "audio_sha256": hashlib.sha256(data).hexdigest(),
                    "result": result,
                    "routing": report,
                },
            )
        except OSError:
            if not path.exists():
                wav.unlink(missing_ok=True)
            raise
        finally:
            temporary.unlink(missing_ok=True)
            path.with_suffix(".json.tmp").unlink(missing_ok=True)
        records = sorted(
            self.question_logs.glob("*.json"), key=lambda item: item.stat().st_mtime_ns
        )
        for old in records[:-maximum]:
            (self.question_audio / f"{old.stem}.wav").unlink(missing_ok=True)
            old.unlink()

    def route(self, identifier, report):
        outcomes = {
            "stale",
            "stopped",
            "blocked",
            "rejected",
            "empty",
            "actions",
            "camera",
            "development",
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
        allowed = {
            "outcome",
            "microphone",
            "capture",
            "status",
            "routed_text",
            "auto_send",
            "reason",
        }
        if not report.keys() <= allowed:
            raise ValueError("Invalid recognition routing fields.")
        for key in ("status", "routed_text"):
            if key in report and (not isinstance(report[key], str) or len(report[key]) > 16000):
                raise ValueError("Invalid recognition routing text.")
        if "auto_send" in report and type(report["auto_send"]) is not bool:
            raise ValueError("Invalid recognition automatic sending flag.")
        if "reason" in report and (
            report["outcome"] != "question"
            or report["reason"] not in ("address", "open_conversation", "wake_phrase")
        ):
            raise ValueError("Invalid recognition routing reason.")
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
        with self.lock:
            filename = self._path(identifier).name
            candidate = self.pending_questions.get(identifier)
            archived = (self.question_logs / filename).is_file()
            try:
                diagnostic_saved = self.update(identifier, routing=report)
            finally:
                if candidate and report["outcome"] == "question" and not archived:
                    self._save_question(identifier, report, candidate)
                self.pending_questions.pop(identifier, None)
            return diagnostic_saved or bool(candidate) or archived
