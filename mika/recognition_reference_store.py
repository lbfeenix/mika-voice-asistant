"""Persist one validated voice reference per microphone and recognition language."""

import base64
from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import re
import threading
import wave

from mika.recognition_reference import read_pcm


class RecognitionReferenceStore:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.lock = threading.RLock()

    def _path(self, microphone, language):
        if (
            not isinstance(microphone, str)
            or not 1 <= len(microphone) <= 300
            or any(ord(char) < 32 for char in microphone)
            or language not in ("cs", "en", "auto")
        ):
            raise ValueError("Invalid reference microphone or language.")
        key = hashlib.sha256((microphone + "\0" + language).encode("utf-8")).hexdigest()
        return self.directory / f"{key}.json"

    def _validate(self, metadata, audio):
        fields = {"id", "text", "microphone", "language"}
        if not isinstance(metadata, dict) or metadata.keys() != fields:
            raise ValueError("Invalid saved reference fields.")
        self._path(metadata["microphone"], metadata["language"])
        if not isinstance(metadata["id"], str) or not re.fullmatch(
            r"[A-Za-z0-9_-]{1,100}", metadata["id"]
        ):
            raise ValueError("Invalid saved reference ID.")
        text = metadata["text"]
        if not isinstance(text, str) or len(text) > 3000 or any(ord(char) < 32 for char in text):
            raise ValueError("Invalid saved reference transcript.")
        words = len(re.findall(r"\w+", text))
        if words < 5 or not 44 < len(audio) <= 500000:
            raise ValueError("The reference recording or transcript is too short or too large.")
        try:
            pcm = read_pcm(audio)
            with wave.open(io.BytesIO(audio), "rb") as recording:
                if len(pcm) != recording.getnframes() * 2:
                    raise ValueError("The reference recording is incomplete.")
        except (wave.Error, EOFError) as error:
            raise ValueError("Invalid reference WAV recording.") from error
        duration = len(pcm) / 32000
        if not 0.2 <= duration <= 15:
            raise ValueError("Invalid saved reference duration.")
        return duration, words

    def save(self, metadata, audio, tuning):
        duration, words = self._validate(metadata, audio)
        if words < tuning["referenceMinWords"] or duration > tuning["referenceMaxSeconds"]:
            raise ValueError("The reference does not meet the current recognition settings.")
        record = {
            "version": 1,
            **metadata,
            "duration": duration,
            "words": words,
            "saved_at": datetime.now(timezone.utc).isoformat(),
            "audio": base64.b64encode(audio).decode("ascii"),
            "sha256": hashlib.sha256(audio).hexdigest(),
        }
        with self.lock:
            path = self._path(metadata["microphone"], metadata["language"])
            self.directory.mkdir(parents=True, exist_ok=True)
            temporary = path.with_suffix(".json.tmp")
            try:
                with temporary.open("w", encoding="utf-8") as output:
                    json.dump(record, output, ensure_ascii=False)
                    output.flush()
                    os.fsync(output.fileno())
                temporary.replace(path)
            finally:
                temporary.unlink(missing_ok=True)
        return {key: value for key, value in record.items() if key not in ("audio", "sha256")}

    def load(self, microphone, language, tuning):
        with self.lock:
            path = self._path(microphone, language)
            if not path.exists():
                return None
            try:
                if path.stat().st_size > 700000:
                    raise ValueError("Saved reference is too large.")
                record = json.loads(path.read_text(encoding="utf-8"))
                if not isinstance(record, dict) or record.get("version") != 1:
                    raise ValueError("Unsupported saved reference version.")
                metadata = {key: record[key] for key in ("id", "text", "microphone", "language")}
                if metadata["microphone"] != microphone or metadata["language"] != language:
                    raise ValueError("Saved reference identity does not match.")
                audio = base64.b64decode(record["audio"], validate=True)
                if hashlib.sha256(audio).hexdigest() != record["sha256"]:
                    raise ValueError("Saved reference checksum does not match.")
                duration, words = self._validate(metadata, audio)
                if words < tuning["referenceMinWords"] or duration > tuning["referenceMaxSeconds"]:
                    return None
                return {**record, "duration": duration, "words": words}
            except (ValueError, KeyError, TypeError) as error:
                raise OSError("Could not validate the saved recognition reference.") from error
