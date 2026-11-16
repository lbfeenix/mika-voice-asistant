"""Validate persisted emoji mapping overrides."""

import unittest
from mika.emoji_config import validate_emoji_mappings
from mika.storage import validated_settings


class EmojiConfigTests(unittest.TestCase):
    def test_empty_override(self):
        validate_emoji_mappings([])
        validated_settings({"emojiMappings": []})

    def test_invalid_entries(self):
        for item in [
            {},
            {"tokens": [], "emotion": None, "animation": None, "enabled": True},
            {"tokens": ["x"], "emotion": "invalid", "animation": None, "enabled": True},
        ]:
            with self.assertRaises(ValueError):
                validate_emoji_mappings([item])
