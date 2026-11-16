"""Bounded vocabulary hints for local voice-mode recognition (never forced text)."""

import json
from urllib.parse import unquote


def decode_stt_hints(encoded):
    if not encoded:
        return None
    if len(encoded) > 12000:
        raise ValueError("Transcription hints are too long.")
    try:
        phrases = json.loads(unquote(encoded, errors="strict"))
    except (ValueError, UnicodeError):
        raise ValueError("Invalid transcription hints.") from None
    if (
        not isinstance(phrases, list)
        or len(phrases) > 40
        or any(
            not isinstance(p, str) or not 1 <= len(p.strip()) <= 200 or any(ord(c) < 32 for c in p)
            for p in phrases
        )
    ):
        raise ValueError("Invalid transcription hints.")
    text = ". ".join(dict.fromkeys(p.strip() for p in phrases))
    if len(text) > 1000:
        raise ValueError("Transcription hints are too long.")
    return text or None
