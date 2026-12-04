"""Uploaded vocal reactions and shared WAV validation."""

import hashlib
import io
import json
from pathlib import Path
import re
import wave

MAX_AUDIO_BYTES = 4 * 1024 * 1024
ID = re.compile(r"[a-z0-9][a-z0-9_-]{0,79}")


def audio_details(data):
    if not 44 <= len(data) <= MAX_AUDIO_BYTES:
        raise ValueError("Invalid vocal reaction audio size.")
    try:
        with wave.open(io.BytesIO(data)) as audio:
            seconds = audio.getnframes() / audio.getframerate()
            if (
                audio.getnchannels() != 1
                or audio.getsampwidth() != 2
                or not 16000 <= audio.getframerate() <= 48000
                or not 0 < seconds <= 30
            ):
                raise ValueError("Unsupported vocal reaction audio format.")
            if len(audio.readframes(audio.getnframes())) != audio.getnframes() * 2:
                raise ValueError("Truncated vocal reaction audio.")
    except (wave.Error, EOFError, ZeroDivisionError) as error:
        raise ValueError("Invalid vocal reaction WAV.") from error
    return {
        "bytes": len(data),
        "audio_seconds": seconds,
        "sha256": hashlib.sha256(data).hexdigest(),
    }


class VocalReactions:
    def __init__(self, root, *, legacy_conversion=True):
        self.root = Path(root)
        self.legacy_conversion = legacy_conversion

    def options(self):
        defaults = json.loads((self.root / "config.defaults.json").read_text(encoding="utf-8"))
        options = defaults["vocalReactions"].copy()
        user = self.root / ".local/config.json"
        if user.exists():
            options.update(json.loads(user.read_text(encoding="utf-8")).get("vocalReactions", {}))
        return options

    def catalog(self, voice):
        from mika.vocal_library import VocalLibrary

        library = VocalLibrary(self.root)
        if library.directory is None:
            return {"voice": voice, "clips": []}
        return library.catalog(voice, legacy_conversion=self.legacy_conversion)

    def read(self, voice, identifier):
        from mika.vocal_library import VocalLibrary

        return VocalLibrary(self.root).read(
            voice, identifier, legacy_conversion=self.legacy_conversion
        )
