"""Local WAV cache for reusable spoken lines, accessed under the speech lock."""

import io
import json
import os
from pathlib import Path
import re
import time
import wave

from mika.file_storage import atomic_bytes, digest

VERSION = 1
MAX_AUDIO_BYTES = 4 * 1024**2
MAX_CACHE_BYTES = 128 * 1024**2
MAX_ENTRIES = 512
MAX_PENDING_CLIPS = 8
PENDING_SECONDS = 300
WAV_NAME = re.compile(r"[0-9a-f]{64}\.wav")


class SpeechAudioCache:
    def __init__(self, directory):
        directory = Path(directory)
        self.directory = directory / "speech-audio-cache"
        self.index = directory / "speech-audio-cache.json"
        self.pending = {}

    @staticmethod
    def key(settings):
        return digest(json.dumps([VERSION, settings], sort_keys=True).encode("utf-8"))

    def _entries(self):
        try:
            document = json.loads(self.index.read_text(encoding="utf-8"))
            if (
                isinstance(document, dict)
                and document.get("version") == VERSION
                and isinstance(document.get("entries"), dict)
            ):
                return document["entries"]
        except (FileNotFoundError, ValueError):
            pass
        return {}

    def read(self, key):
        path = self.directory / (key + ".wav")
        try:
            entry = self._entries().get(key)
            if not isinstance(entry, dict) or path.is_symlink():
                return None
            with path.open("rb") as source:
                data = source.read(MAX_AUDIO_BYTES + 1)
            if len(data) > MAX_AUDIO_BYTES or digest(data) != entry.get("wavSha256"):
                return None
            with wave.open(io.BytesIO(data), "rb") as audio:
                seconds = audio.getnframes() / audio.getframerate()
        except (OSError, EOFError, wave.Error):
            return None
        try:
            os.utime(path, None)
        except OSError:
            pass
        return data, {"load_seconds": 0, "synthesis_seconds": 0, "audio_seconds": round(seconds, 2)}

    def store_clip(self, policy, key, description, data):
        if policy is True:
            self.save(key, description, data)
        elif isinstance(policy, str) and len(data) <= MAX_AUDIO_BYTES:
            # A streaming answer may grow past five words after its first sentence.
            self.pending[policy, key] = (time.monotonic(), description, data)
            while len(self.pending) > MAX_PENDING_CLIPS:
                del self.pending[next(iter(self.pending))]

    def finish_answer(self, token, persist):
        for group, key in list(self.pending):
            if group == token:
                created, description, data = self.pending.pop((group, key))
                if persist and time.monotonic() - created < PENDING_SECONDS:
                    self.save(key, description, data)

    def save(self, key, description, data):
        if len(data) > MAX_AUDIO_BYTES:
            return
        try:
            entries = self._entries()
            atomic_bytes(self.directory / (key + ".wav"), data)
            entries[key] = {**description, "wavSha256": digest(data)}
            files = [
                (path.stat(), path)
                for path in self.directory.iterdir()
                if WAV_NAME.fullmatch(path.name) and not path.is_symlink() and path.is_file()
            ]
            files.sort(
                key=lambda item: (
                    item[1].stem in entries,
                    item[1].stem == key,
                    item[0].st_mtime_ns,
                    item[1].name,
                )
            )
            total = sum(stat.st_size for stat, _ in files)
            for position, (stat, path) in enumerate(files):
                if (
                    path.stem in entries
                    and total <= MAX_CACHE_BYTES
                    and len(files) - position <= MAX_ENTRIES
                ):
                    break
                path.unlink(missing_ok=True)
                total -= stat.st_size
            retained = {path.stem for _, path in files if path.is_file()}
            document = {
                "version": VERSION,
                "entries": {key: entries[key] for key in retained & entries.keys()},
            }
            atomic_bytes(
                self.index,
                (json.dumps(document, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode(
                    "utf-8"
                ),
            )
        except (OSError, UnicodeError):
            pass  # The cache is disposable; successful synthesis can still be played.


def join_wav_chunks(chunks):
    output = io.BytesIO()
    with wave.open(output, "wb") as target:
        for index, chunk in enumerate(chunks):
            with wave.open(io.BytesIO(chunk), "rb") as source:
                if index == 0:
                    target.setparams(source.getparams())
                target.writeframesraw(source.readframes(source.getnframes()))
    return output.getvalue()
