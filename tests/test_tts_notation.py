"""Regression coverage for spoken units, ranges, equations and comparisons."""

import json
from pathlib import Path
import tempfile
import unittest

from mika.speech import spoken_text
from mika.tts_notation import DATA_PATH, Notation


class SpokenNotation(unittest.TestCase):
    def test_czech_ordinal_hour_and_calendar_ranges(self):
        for text, expected in (
            ("10.–11. hodiny", "desáté až jedenácté hodiny"),
            ("Kolem 10. - 11. hodiny.", "Kolem desáté až jedenácté hodiny."),
            ("**21.–22. listopadu**", "dvacátého prvního až dvacátého druhého listopadu"),
            ("21. — 22. LISTOPADU", "dvacátého prvního až dvacátého druhého LISTOPADU"),
            ("Od 21. DO 22. listopadu", "Od dvacátého prvního do dvacátého druhého listopadu"),
            ("Teplota 10–11 °C", "Teplota 10 až 11 stupňů Celsia"),
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "cs"), expected)

    def test_czech_units_and_prefixes(self):
        for text, expected in (
            ("1 kg, 2 kg, 5 kg, 1,5 kg", "1 kilogram, 2 kilogramy, 5 kilogramů, 1,5 kilogramu"),
            ("2,0 kg", "2,0 kilogramu"),
            ("5 mg a 5 Mg", "5 miligramů a 5 megagramů"),
            ("5 µg, 5 μg, 5 ug", "5 mikrogramů, 5 mikrogramů, 5 mikrogramů"),
            ("5 mg/mol", "5 miligramů na mol"),
            ("2 km/h", "2 kilometry za hodinu"),
            ("5 µg/m³", "5 mikrogramů na metr na třetí"),
            ("1 m/s²", "1 metr za sekundu na druhou"),
            ("5 m^−2", "5 metrů na mocninu mínus 2"),
            ("5 N·m", "5 newtonů krát metrů"),
            ("5 mg/mL", "5 miligramů na mililitr"),
            ("10 % a 1 ‰", "10 procent a 1 promile"),
            ("1 ℃, 2 ° C, 5 °F", "1 stupeň Celsia, 2 stupně Celsia, 5 stupňů Fahrenheita"),
            ("5 Qm a 5 qm", "5 quettametrů a 5 quektometrů"),
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "cs"), expected)

    def test_data_units_preserve_case_and_use_numeric_forms(self):
        for text, expected in (
            ("1 B, 2 B, 5 B, 1,5 B", "1 bajt, 2 bajty, 5 bajtů, 1,5 bajtu"),
            ("24 GB", "24 gigabajtů"),
            ("24GB", "24 gigabajtů"),
            ("24\u00a0GB", "24 gigabajtů"),
            ("**24 GB**", "24 gigabajtů"),
            ("1 GB, 2 GB, 1,5 GB", "1 gigabajt, 2 gigabajty, 1,5 gigabajtu"),
            ("5 kB, 5 MB, 5 TB", "5 kilobajtů, 5 megabajtů, 5 terabajtů"),
            ("24 Gb, 24 Gbit", "24 gigabitů, 24 gigabitů"),
            ("100 Mbit/s", "100 megabitů za sekundu"),
            ("24 GB/s", "24 gigabajtů za sekundu"),
            ("16-24 GB", "16 až 24 gigabajtů"),
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "cs"), expected)

        for text, expected in (
            ("1 GB and 24 GB", "1 gigabyte and 24 gigabytes"),
            ("24 Gb", "24 gigabits"),
            ("100 Mbit/s", "100 megabits per second"),
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "en"), expected)

    def test_ranges_use_units_or_a_typographic_dash(self):
        for text, expected in (
            ("Teplota je -10 - -5 °C.", "Teplota je mínus 10 až mínus 5 stupňů Celsia."),
            ("10-20 km/h", "10 až 20 kilometrů za hodinu"),
            ("10 - 20 kilometrů za hodinu", "10 až 20 kilometrů za hodinu"),
            ("10 m - 20 m", "10 metrů až 20 metrů"),
            ("5-10 let", "5 až 10 let"),
            ("1,5–2,5 mg/mol", "1,5 až 2,5 miligramu na mol"),
            ("10–20 unknown", "10 až 20 unknown"),
            ("5-10 °C, potom 2+3=5.", "5 až 10 stupňů Celsia, potom 2 plus 3 rovná se 5."),
            ("2026-11-16: 5-5=0", "2026-11-16: 5 mínus 5 rovná se 0"),
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "cs"), expected)

    def test_calculations_take_priority_over_ranges_and_are_not_evaluated(self):
        for text, expected in (
            ("5-5=0", "5 mínus 5 rovná se 0"),
            ("5 - 5 je deset", "5 mínus 5 je deset"),
            ("10-5 kg = 5 kg", "10 mínus 5 kilogramů rovná se 5 kilogramů"),
            ("5-5-5=-5", "5 mínus 5 mínus 5 rovná se mínus 5"),
            ("5 - 5 - 5 = -5", "5 mínus 5 mínus 5 rovná se mínus 5"),
            ("2+3*4=14", "2 plus 3 krát 4 rovná se 14"),
            ("5-5+2", "5 mínus 5 plus 2"),
            ("5 * -2 = -10", "5 krát mínus 2 rovná se mínus 10"),
            ("6/2=3", "6 děleno 2 rovná se 3"),
            ("6÷2≠4", "6 děleno 2 nerovná se 4"),
            ("3≈2,99", "3 přibližně rovná se 2,99"),
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "cs"), expected)

    def test_comparisons_survive_html_markdown_and_emoticon_cleanup(self):
        for text, expected in (
            ("≥10", "více nebo rovno 10"),
            ("<=-10", "méně nebo rovno mínus 10"),
            ("≤10", "méně nebo rovno 10"),
            (">=10", "více nebo rovno 10"),
            ("> 10", "více než 10"),
            ("<3", "méně než 3"),
            ("5<10 a >3", "5 méně než 10 a více než 3"),
            ("±2 °C", "plus mínus 2 stupně Celsia"),
            ("<b>≥10 kg</b>", "více nebo rovno 10 kilogramů"),
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "cs"), expected)

    def test_english(self):
        for text, expected in (
            ("1 kg and 5 kg", "1 kilogram and 5 kilograms"),
            ("-10 - -5 °C", "minus 10 to minus 5 degrees Celsius"),
            ("10-20 kilometers per hour", "10 to 20 kilometres per hour"),
            ("5 mg/mol", "5 milligrams per mole"),
            ("5 µg/m³", "5 micrograms per metre cubed"),
            ("10-5 kg = 5 kg", "10 minus 5 kilograms equals 5 kilograms"),
            ("5-5 is ten", "5 minus 5 is ten"),
            ("≥10 and ≤20", "greater than or equal to 10 and less than or equal to 20"),
            ("5*2=10", "5 times 2 equals 10"),
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "en"), expected)

    def test_unknown_units_identifiers_dates_and_ambiguous_ranges_are_preserved(self):
        for text in (
            "5-10 unknown",
            "5-10",
            "2026-11-16",
            "16-11-2026",
            "16/11/2026",
            "A-10",
            "C++",
            "1.2.3",
            "5 kgunknown",
            "5 kkg",
            "5 kg/unknown",
            "5 widgets",
            "1 MHzunknown",
        ):
            with self.subTest(text=text):
                self.assertEqual(spoken_text(text, "cs"), text)

    def test_catalog_is_editable_and_empty_prefix_catalog_is_respected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "notation.json"
            data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
            data["languages"]["cs"]["range"] = "CUSTOM"
            data["prefixes"] = []
            data["units"] = [
                {
                    "symbols": ["widget"],
                    "cs": ["widget"] * 4,
                    "en": ["widget"] * 2,
                    "denominator": {"cs": "widget", "en": "widget"},
                }
            ]
            path.write_text(json.dumps(data), encoding="utf-8")
            notation = Notation("cs", path)
            self.assertEqual(notation.normalize("5-10 widget"), "5 CUSTOM 10 widget")
            self.assertEqual(notation.normalize("5-10 kg"), "5-10 kg")
            data["units"] = []
            path.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(Notation("cs", path).normalize("5-10 kg"), "5-10 kg")
