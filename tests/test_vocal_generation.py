"""Verify tag synthesis and isolation without making provider requests."""

import io
import unittest
from unittest.mock import Mock
import wave

from mika.vocal_generation import NO_CUT, cue_start, isolate, synthesize


def wav(*segments):
    with io.BytesIO() as output:
        with wave.open(output, "wb") as audio:
            audio.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
            for sample, milliseconds in segments:
                audio.writeframes(sample.to_bytes(2, "little", signed=True) * (milliseconds * 24))
        return output.getvalue()


class VocalGenerationTests(unittest.TestCase):
    def test_isolation_uses_the_gap_even_when_scribe_starts_late(self):
        data = wav((0, 100), (400, 300), (0, 300), (900, 400))
        output = isolate(data, 0.8)
        with wave.open(io.BytesIO(output), "rb") as audio:
            self.assertEqual(audio.getnframes(), 12000)
            self.assertNotIn((900).to_bytes(2, "little"), audio.readframes(audio.getnframes()))

    def test_contiguous_audio_is_not_published_as_a_reaction(self):
        with self.assertRaisesRegex(ValueError, "Could not isolate"):
            isolate(wav((400, 1000)), 0.5)

    def test_tag_only_prompt_adds_localized_cue_and_requests_event_timing(self):
        provider = Mock()
        provider.configured.return_value = True
        data = wav((0, 100), (400, 300), (0, 300), (900, 400))
        provider.synthesize.return_value = data
        transcript = {
            "words": [
                {"type": "audio_event", "text": "[sigh]", "start": 0.1},
                {"type": "word", "text": "Teď", "start": 0.7},
                {"type": "word", "text": "pokračujeme", "start": 0.8},
                {"type": "word", "text": "dál.", "start": 0.9},
            ]
        }
        provider.transcribe_details.return_value = transcript
        prompt, output = synthesize(provider, "[sighs]", "elevenlabs:cs:fixture", "eleven_v4")
        self.assertEqual(prompt, "[sighs]")
        self.assertLess(len(output), len(data))
        provider.synthesize.assert_called_once_with(
            "[sighs] [short pause] Teď pokračujeme dál.",
            "elevenlabs:cs:fixture",
            1.0,
            model="eleven_v4",
        )
        provider.transcribe_details.assert_called_once_with(data, "cs", events=True)

    def test_missing_followup_words_are_rejected(self):
        with self.assertRaisesRegex(ValueError, NO_CUT.replace(".", r"\.")):
            cue_start("Tak jdeme dál.", {"words": [{"type": "word", "text": "Jdeme"}]})
