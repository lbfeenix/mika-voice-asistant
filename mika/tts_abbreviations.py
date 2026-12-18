"""Apply explicit, language-specific pronunciations before speech synthesis."""

import json
from pathlib import Path
import re

DATA_PATH = Path(__file__).resolve().parents[1] / "data/tts-abbreviations.json"


def normalize_abbreviations(text, language, data_path=DATA_PATH):
    pronunciations = json.loads(Path(data_path).read_text(encoding="utf-8")).get(language, {})
    if not pronunciations:
        return text

    alternatives = "|".join(
        re.escape(name)
        for name in sorted(pronunciations, key=lambda name: (-len(name), name))
        if name
    )
    if not alternatives:
        return text

    # Match complete tokens with exact case; replacement text is never processed again.
    return re.sub(
        rf"(?<!\w)(?:{alternatives})(?!\w)",
        lambda match: pronunciations[match[0]],
        text,
    )
