from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from mika.stt_quality import transcription_quality
from mika.config_defaults import load_defaults
from tests.test_backend import silence
from mika import server


def segment(text, probability=0.02, logprob=-0.2, compression=1.0):
    return SimpleNamespace(
        text=text,
        start=0,
        end=0.7,
        no_speech_prob=probability,
        avg_logprob=logprob,
        compression_ratio=compression,
    )


class RecognitionQuality(unittest.TestCase):
    def test_custom_decoder_vad_and_quality_options_reach_model(self):
        tuning = load_defaults()["speechRecognition"]
        tuning.update(
            beamSize=2,
            temperature=0.2,
            conditionOnPreviousText=True,
            vadThreshold=0.7,
            vadMinSpeechMs=150,
            vadSilenceMs=900,
            vadSpeechPadMs=450,
        )
        tuning["qualityLevels"]["strict"]["wordNoSpeech"] = 0.8
        model = Mock()
        model.transcribe.return_value = (iter([segment("Konec.", probability=0.5)]), None)
        with (
            patch.object(server, "MODEL", model),
            patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
            patch.object(server, "update") as update,
        ):
            server.JOB_LOCK.acquire()
            server.transcribe(silence(), "turbo", "cpu", True, True, tuning=tuning)
        options = model.transcribe.call_args.kwargs
        self.assertEqual(options["beam_size"], 2)
        self.assertEqual(options["temperature"], 0.2)
        self.assertTrue(options["condition_on_previous_text"])
        self.assertEqual(
            options["vad_parameters"],
            {
                "threshold": 0.7,
                "min_speech_duration_ms": 150,
                "min_silence_duration_ms": 900,
                "speech_pad_ms": 450,
            },
        )
        self.assertFalse(update.call_args.kwargs["result"]["rejected"])

    def test_configurable_strictness_and_clear_short_answers(self):
        borderline = [segment("Konec.", probability=0.3, logprob=-0.4)]
        self.assertIsNone(transcription_quality(borderline, "normal")[1])
        self.assertEqual(transcription_quality(borderline, "strict")[1], "likely_non_speech")
        self.assertEqual(
            transcription_quality(
                [segment("Konec.", probability=0.1, logprob=-0.45)], "very-strict"
            )[1],
            "low_confidence",
        )
        for level in ("relaxed", "normal", "strict", "very-strict"):
            for text in ("Ano.", "Ne.", "Ahoj Miko, jaké bude počasí?"):
                self.assertIsNone(transcription_quality([segment(text)], level)[1])
        with self.assertRaises(ValueError):
            transcription_quality([], "invalid")

    def test_uncertain_cough_text_and_clear_short_answers(self):
        self.assertIsNotNone(transcription_quality([segment("Konec.", probability=0.5)])[1])
        self.assertIsNotNone(transcription_quality([segment("Konec.", logprob=-0.8)])[1])
        for text in ["Ano.", "Ne.", "Konec.", "Ahoj Miko, jak se máš?"]:
            self.assertIsNone(transcription_quality([segment(text)])[1], text)
        self.assertIsNone(transcription_quality([])[1])

    def test_weak_or_repetitive_longer_speech(self):
        for part in [
            segment("Tohle je otázka.", probability=0.7),
            segment("Tohle je otázka.", logprob=-1.2),
            segment("Tohle je otázka.", compression=3),
        ]:
            self.assertIsNotNone(transcription_quality([part])[1])

    def test_auto_blocks_entire_clip_but_manual_preserves_diagnostics(self):
        model = Mock()
        for automatic in (False, True):
            model.transcribe.return_value = (iter([segment("Konec.", probability=0.5)]), None)
            with (
                patch.object(server, "MODEL", model),
                patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
                patch.object(server, "update") as update,
            ):
                server.JOB_LOCK.acquire()
                server.transcribe(silence(), "turbo", "cpu", True, automatic)
                result = update.call_args.kwargs["result"]
                self.assertEqual(result["text"], "" if automatic else "Konec.")
                self.assertEqual(result["raw_text"], "Konec.")
                self.assertEqual(result["rejected"], automatic)
                self.assertIn("avg_logprob", result["segments"][0])

    def test_requested_level_reaches_automatic_filter(self):
        model = Mock()
        for level, rejected in [("normal", False), ("strict", True), ("very-strict", True)]:
            model.transcribe.return_value = (
                iter([segment("Konec.", probability=0.3, logprob=-0.4)]),
                None,
            )
            with (
                patch.object(server, "MODEL", model),
                patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
                patch.object(server, "update") as update,
            ):
                server.JOB_LOCK.acquire()
                server.transcribe(silence(), "turbo", "cpu", True, True, level)
                result = update.call_args.kwargs["result"]
                self.assertEqual(result["quality_level"], level)
                self.assertEqual(result["rejected"], rejected)
