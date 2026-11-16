"""Regression coverage for Czech dates that fail in Coqui num2words."""

import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock

from mika.xtts_text import DATA_PATH, SpeechTokenizer, normalize_text
from mika.tts_notation import normalize_ordinal_ranges
from mika.speech import spoken_text


class SynthesisPunctuation(unittest.TestCase):
    def test_periods_are_removed_only_at_the_end_of_encoded_segments(self):
        tokenizer = Mock()
        prepared = SpeechTokenizer(tokenizer)
        for text, expected in (
            ("Hello.", "Hello"),
            ("Hello...  ", "Hello"),
            ("Hello\u2026", "Hello"),
            ("\u201cHello.\u201d", "\u201cHello\u201d"),
            ("(Hello.)", "(Hello)"),
            ("Hello.)  ", "Hello)"),
            ("First. Second.", "First. Second"),
            ("Value 3.14.", "Value 3.14"),
            ("Dr. Smith?", "Dr. Smith?"),
            ("Hello!", "Hello!"),
            ("Hello", "Hello"),
        ):
            for language in ("cs", "en"):
                with self.subTest(text=text, language=language):
                    result = prepared.encode(text, lang=language)
                    tokenizer.encode.assert_called_with(expected, lang=language)
                    self.assertIs(result, tokenizer.encode.return_value)

    def test_splitter_configuration_and_other_tokenizer_features_are_preserved(self):
        tokenizer = Mock(char_limits={"cs": 186, "en": 250})
        prepared = SpeechTokenizer(tokenizer)
        self.assertIs(prepared.char_limits, tokenizer.char_limits)
        self.assertIs(prepared.decode, tokenizer.decode)


class CzechSpeechNumbers(unittest.TestCase):
    def test_ordinal_ranges_keep_the_contextual_case_in_xtts(self):
        for text, expected in (
            ("10.–11. hodiny", "desáté až jedenácté hodiny"),
            ("21.–22. listopadu", "dvacátého prvního až dvacátého druhého listopadu"),
        ):
            with self.subTest(text=text):
                self.assertEqual(normalize_text(text, "cs"), expected)
                self.assertEqual(normalize_text(spoken_text(text, "cs"), "cs"), expected)

    def test_equation_results_and_range_ends_are_not_ordinals(self):
        for text, expected in (
            ("5-5=0.", "5 mínus 5 rovná se 0 ."),
            ("2+3=5.", "2 plus 3 rovná se 5 ."),
            ("5*2=-10.", "5 krát 2 rovná se mínus 10 ."),
            ("10–20.", "10 až 20 ."),
        ):
            with self.subTest(text=text):
                self.assertEqual(normalize_text(spoken_text(text, "cs"), "cs"), expected)

    def test_named_dates_and_ranges(self):
        self.assertEqual(
            normalize_text("Od 16. do 22. listopadu 2026.", "cs"),
            "Od šestnáctého do dvacátého druhého listopadu 2026",
        )
        self.assertEqual(
            normalize_text("22. listopadu, 1. ledna.", "cs"),
            "dvacátého druhého listopadu, prvního ledna.",
        )

    def test_numeric_dates_and_ordinary_ordinals(self):
        self.assertEqual(
            normalize_text("Pondělí 16. 11.: Otmar", "cs"), "Pondělí šestnáctého listopadu: Otmar"
        )
        self.assertEqual(normalize_text("16.11.2026", "cs"), "šestnáctého listopadu 2026")
        self.assertEqual(
            normalize_text("3. místo, 100. pokus a 1.000. případ.", "cs"),
            "třetí místo, 100 pokus a 1000 případ.",
        )

    def test_decimals_and_english_are_unchanged_and_times_are_not_ordinals(self):
        text = "Hodnota 3.14 nebo 3,14 v 12:30. Dr. Novák."
        self.assertEqual(normalize_text(text, "cs"), text.replace("12:30.", "12:30 ."))
        self.assertEqual(normalize_text("Hodnota 3.14.", "cs"), "Hodnota 3.14.")
        self.assertEqual(normalize_text("The 16. 11. value.", "en"), "The 16. 11. value.")

    def test_content_can_be_changed_without_code_changes(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "numbers.json"
            data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
            data["dateOrdinals"][15] = "CUSTOM"
            data["hourOrdinals"][9] = "CUSTOM HOUR"
            path.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(normalize_text("16. listopadu", "cs", path), "CUSTOM listopadu")
            self.assertEqual(
                normalize_ordinal_ranges("10.–11. hodiny", "cs", path),
                "CUSTOM HOUR až jedenácté hodiny",
            )
            data["ordinalRanges"] = []
            path.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(
                normalize_ordinal_ranges("10.–11. hodiny", "cs", path), "10.–11. hodiny"
            )


if __name__ == "__main__":
    unittest.main()
