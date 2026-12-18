"""Bounded vocabulary hints for local voice-mode recognition (never forced text)."""

import json
from urllib.parse import unquote
from mika.message_format import format_message


def command_context(settings, language):
    """Build bounded vocabulary from enabled localized events, never response text."""
    if language not in ("cs", "en"):
        return None
    profile = settings.get("languageProfiles", {}).get(language, {})
    phrases = [profile.get("assistantAddress", settings.get("assistantAddress", ""))]
    for event in settings.get("eventReactions", []):
        if event.get("enabled"):
            phrases.extend(event.get("phrases", {}).get(language, []))
    selected = []
    length = 0
    for phrase in phrases:
        text = format_message(phrase, settings).strip()
        if not text or text in selected or any(ord(char) < 32 for char in text):
            continue
        if length + len(text) + 2 > 1000:
            continue
        selected.append(text)
        length += len(text) + 2
    return ". ".join(selected) or None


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
