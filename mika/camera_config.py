"""Validation for editable local photo camera command phrases."""

from mika.reaction_config import phrase_key


LEGACY_CAMERA_ACTIONS = {"open", "capture", "cancel"}


def validate_camera_commands(commands):
    if not isinstance(commands, dict) or set(commands) != LEGACY_CAMERA_ACTIONS:
        raise ValueError("Camera commands must define open, capture and cancel.")
    seen = {"cs": set(), "en": set()}
    for translations in commands.values():
        if not isinstance(translations, dict) or set(translations) != {"cs", "en"}:
            raise ValueError("Camera commands must define Czech and English phrases.")
        for language, phrases in translations.items():
            if not isinstance(phrases, list) or len(phrases) > 10:
                raise ValueError("Camera commands support at most ten phrases per language.")
            for phrase in phrases:
                if (
                    not isinstance(phrase, str)
                    or not 1 <= len(phrase) <= 80
                    or any(ord(char) < 32 for char in phrase)
                    or not phrase_key(phrase)
                ):
                    raise ValueError("Camera command phrases must contain 1 to 80 characters.")
                key = phrase_key(phrase)
                if key in seen[language]:
                    raise ValueError("Camera command phrases must be unique per language.")
                seen[language].add(key)
