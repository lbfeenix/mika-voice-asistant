"""Validation for editable response emoji mappings."""

import re


def validate_emoji_mappings(items):
    if not isinstance(items, list) or len(items) > 200:
        raise ValueError("Emoji mappings must contain at most 200 entries.")
    for item in items:
        if (
            not isinstance(item, dict)
            or set(item) != {"tokens", "emotion", "animation", "enabled"}
            or type(item["enabled"]) is not bool
            or item["emotion"]
            not in (None, "happy", "sad", "angry", "surprised", "relaxed", "wink")
            or not isinstance(item["tokens"], list)
            or not 1 <= len(item["tokens"]) <= 100
            or any(
                not isinstance(token, str)
                or not token.strip()
                or len(token) > 32
                or any(ord(c) < 32 for c in token)
                for token in item["tokens"]
            )
            or item["animation"] is not None
            and (
                not isinstance(item["animation"], str)
                or not re.fullmatch(r"system-[A-Za-z-]+|[0-9a-f]{32}", item["animation"])
            )
        ):
            raise ValueError("Invalid emoji mapping.")
