"""Reference speech must never escape its time interval into a new voice command."""

import json
import math
from types import SimpleNamespace
from urllib.parse import quote
from unittest.mock import Mock, patch
import unittest

from mika import server
from mika.config_defaults import load_defaults, validate_recognition
from mika.recognition_reference import (
    join_reference,
    read_pcm,
    crop_words,
    target_segments,
    decode_reference,
)
from mika.stt_quality import transcription_quality
from tests.test_backend import silence
from tests.test_stt_quality import segment


def part(words, probability=0.9):
    result = segment(" ".join(text for _, _, text in words))
    result.words = [
        {"start": start, "end": end, "word": text, "probability": probability}
        for start, end, text in words
    ]
    return result


class RecognitionReferenceTests(unittest.TestCase):
    def test_audio_join_preserves_exact_target_and_boundaries(self):
        original, reference = silence(2), silence(3)
        for mode, expected_start in (("before", 3.35), ("after", 0)):
            combined, start, end = join_reference(original, reference, mode)
            self.assertAlmostEqual(start, expected_start)
            self.assertAlmostEqual(end - start, 2)
            self.assertEqual(
                read_pcm(combined)[round(start * 32000) : round(end * 32000)], read_pcm(original)
            )

    def test_cropping_keeps_repeated_target_words_and_excludes_reference(self):
        segments = [
            part([(0.1, 0.5, " Miko"), (0.6, 1, " wave"), (3, 4, " Miko"), (4, 5, " wave")])
        ]
        text, words, ambiguous = crop_words(segments, 0, 2)
        self.assertEqual(text, "Miko wave")
        self.assertEqual(len(words), 2)
        self.assertFalse(ambiguous)
        text, _, ambiguous = crop_words(segments, 1, 2)
        self.assertEqual(text, "")
        self.assertFalse(ambiguous)

    def test_uncertain_boundary_and_missing_word_times_are_not_accepted(self):
        text, _, ambiguous = crop_words([part([(1.9, 2.1, " reference")])], 0, 2)
        self.assertEqual(text, "")
        self.assertTrue(ambiguous)
        with self.assertRaises(ValueError):
            crop_words([segment("Missing timings")], 0, 2)

    def test_reference_confidence_cannot_rescue_a_weak_target(self):
        target, ambiguous = target_segments([part([(0, 1, " weak")], probability=0.1)], 2)
        self.assertFalse(ambiguous)
        self.assertIsNotNone(transcription_quality(target)[1])
        self.assertLessEqual(target[0].avg_logprob, math.log(0.1))

    def metadata(self):
        return {
            "id": "accepted-sentence",
            "text": "Mika this sentence has enough spoken words",
            "target_seconds": 2,
            "reference_seconds": 8,
            "gap_seconds": 0.35,
        }

    def test_reference_metadata_is_opt_in_and_matches_exact_audio_duration(self):
        tuning = load_defaults()["speechRecognition"]
        value = self.metadata()
        encoded = quote(json.dumps(value))
        with self.assertRaises(ValueError):
            decode_reference(encoded, 10.35, tuning, True)
        tuning["referenceAudio"] = True
        self.assertEqual(decode_reference(encoded, 10.35, tuning, True), value)
        for automatic, duration in ((False, 10.35), (True, 10.1)):
            with self.assertRaises(ValueError):
                decode_reference(encoded, duration, tuning, automatic)
        with self.assertRaises(ValueError):
            validate_recognition({"referenceMinWords": 4}, partial=True)
        validate_recognition({"referenceMinWords": 5}, partial=True)
        tuning["referenceMinWords"] = 5
        value["text"] = "Mika please wave your hand"
        self.assertEqual(decode_reference(quote(json.dumps(value)), 10.35, tuning, True), value)

    def test_server_routes_only_target_and_uses_its_original_context_limit(self):
        model = Mock()
        tuning = load_defaults()["speechRecognition"]
        tuning["referenceAudio"] = True
        target = part([(0.1, 0.5, " Mika"), (0.6, 1.2, " wave.")])
        reference = part([(3, 4, " Reference"), (5, 6, " must"), (7, 8, " disappear.")])
        model.transcribe.return_value = (iter([target, reference]), SimpleNamespace(language="en"))
        audio, _, _ = join_reference(silence(2), silence(8), "after")
        with (
            patch.object(server, "MODEL", model),
            patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
            patch.object(server, "update") as update,
        ):
            server.JOB_LOCK.acquire()
            server.transcribe(
                audio,
                "turbo",
                "cpu",
                True,
                automatic=True,
                language="en",
                tuning=tuning,
                context="Mika. wave",
                reference=self.metadata(),
            )
        result = update.call_args.kwargs["result"]
        self.assertEqual(result["text"], "Mika wave.")
        self.assertEqual(result["audio_seconds"], 2)
        self.assertEqual(result["input_audio_seconds"], 10.35)
        self.assertTrue(result["command_context_applied"])
        self.assertTrue(model.transcribe.call_args.kwargs["word_timestamps"])


if __name__ == "__main__":
    unittest.main()
