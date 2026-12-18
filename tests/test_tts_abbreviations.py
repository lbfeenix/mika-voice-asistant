"""Regression coverage for explicit abbreviation pronunciations in speech text."""

import json
from pathlib import Path
import tempfile
import unittest

from mika.speech import spoken_text
from mika.tts_abbreviations import normalize_abbreviations


class SpokenAbbreviations(unittest.TestCase):
    def test_pronunciations_follow_the_voice_language(self):
        self.assertEqual(spoken_text("CPU, GPU, USB.", "cs"), "sí pí jú, dží pí jú, ú es bé.")
        self.assertEqual(
            spoken_text("CPU, GPU, USB.", "en"), "see pee you, jee pee you, you ess bee."
        )
        self.assertEqual(spoken_text("GPU", "de"), "GPU")

    def test_abbreviations_and_units_share_speech_preparation(self):
        self.assertEqual(
            spoken_text("**GPU** (24 GB VRAM), SSD: 1 TB; 100 Mbit/s.", "cs"),
            "dží pí jú (24 gigabajtů ví ram), es es dé: 1 terabajt; 100 megabitů za sekundu.",
        )
        self.assertEqual(
            spoken_text("VR/VRAM; HTTP/HTTPS", "cs"), "ví ár/ví ram; há té té pé/há té té pé es"
        )

    def test_unknown_words_case_and_identifiers_are_preserved(self):
        text = "ABC XYZ gpu Gpu GPU2 xGPU GPUčka gpu_name"
        self.assertEqual(normalize_abbreviations(text, "cs"), text)
        self.assertEqual(normalize_abbreviations("GPU_name name_GPU", "cs"), "GPU_name name_GPU")
        self.assertEqual(spoken_text("GPU_name GPU_ _GPU", "cs"), "GPUname GPU GPU")

    def test_catalog_edits_empty_values_and_single_pass_replacements(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "abbreviations.json"
            path.write_text(
                json.dumps({"cs": {"A+B": "custom", "GPU": "CPU", "CPU": "spoken", "USB": ""}}),
                encoding="utf-8",
            )
            self.assertEqual(
                normalize_abbreviations("GPU CPU USB A+B", "cs", path), "CPU spoken  custom"
            )
            path.write_text(json.dumps({"cs": {}}), encoding="utf-8")
            self.assertEqual(normalize_abbreviations("GPU", "cs", path), "GPU")
