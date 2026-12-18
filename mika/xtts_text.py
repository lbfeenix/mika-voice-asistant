"""Prepare XTTS numbers and synthesis punctuation without changing stored text."""

import json
from pathlib import Path
import re
from mika.tts_notation import normalize_ordinal_ranges, protect_math_periods

DATA_PATH = Path(__file__).resolve().parents[1] / "data/tts-numbers.cs.json"


class SpeechTokenizer:
    """Remove trailing periods only after XTTS has split the synthesis input."""

    def __init__(self, tokenizer):
        self.tokenizer = tokenizer

    def __getattr__(self, name):
        return getattr(self.tokenizer, name)

    def __len__(self):
        return len(self.tokenizer)

    def encode(self, text, lang):
        # Work around XTTS generating an unpleasant extra syllable after a final
        # period, especially in short remarks. See the trailing-period hack in README.
        # Keep closing quotes/brackets and all internal punctuation. The model's
        # sentence splitter must see the original periods before this step.
        text = re.sub(
            r"[.\u2026]+(?=[\s\"\'\u201c\u201d\u2018\u2019\u00bb\u00ab)\]}]*$)", "", text
        ).rstrip()
        return self.tokenizer.encode(text, lang=lang)


def normalize_text(text, language, data_path=DATA_PATH):
    if language != "cs":
        return text
    text = normalize_ordinal_ranges(text, language, data_path)
    text = protect_math_periods(text, language)
    data = json.loads(Path(data_path).read_text(encoding="utf-8"))
    months, ordinals, dates = data["months"], data["ordinals"], data["dateOrdinals"]
    if (
        not all(
            isinstance(items, list)
            and items
            and all(isinstance(item, str) and item.strip() for item in items)
            for items in (months, ordinals, dates)
        )
        or len(months) != 12
        or len(dates) < 31
    ):
        raise ValueError("Invalid Czech TTS number data.")

    def ordinal(number, forms):
        number = int(number.replace(".", ""))
        # Leave larger values as cardinal digits for Coqui's supported path.
        return forms[number - 1] if 1 <= number <= len(forms) else str(number)

    def numeric_date(match):
        day, month = int(match[1]), int(match[2])
        gap = " " if match.string[match.end() : match.end() + 1].isdigit() else ""
        return dates[day - 1] + " " + months[month - 1] + gap

    text = re.sub(
        r"(?<![\w.])(0?[1-9]|[12]\d|3[01])\.\s*(0?[1-9]|1[0-2])\.(?!\d{1,2}\b)", numeric_date, text
    )
    # A sentence-ending dot after a time is punctuation, not an ordinal suffix.
    text = re.sub(r"(?<!\d)(\d{1,2}:\d{2}(?::\d{2})?)\.(?=\s|$)", r"\1 .", text)
    month_pattern = "(?:" + "|".join(re.escape(month) for month in months) + ")"
    text = re.sub(
        r"(?<![\w.])(\d{1,2})\.\s*(do|až|a|[–—-])\s*(\d{1,2})\.(?=\s+" + month_pattern + r"\b)",
        lambda match: ordinal(match[1], dates) + " " + match[2] + " " + ordinal(match[3], dates),
        text,
        flags=re.IGNORECASE,
    )
    text = re.sub(
        r"(?<![\w.])(\d{1,2})\.(?=\s+" + month_pattern + r"\b)",
        lambda match: ordinal(match[1], dates),
        text,
        flags=re.IGNORECASE,
    )
    return re.sub(
        r"(?<![\w.])(\d+(?:\.\d{3})*)\.(?=\s|$)", lambda match: ordinal(match[1], ordinals), text
    )
