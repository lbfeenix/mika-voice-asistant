"""Verify cold-start warm-up without loading weights or requiring CUDA."""

import base64
import contextlib
import io
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
import wave

import numpy as np

from mika.xtts_worker import Worker
from mika.xtts_text import SpeechTokenizer


class XttsWarmup(unittest.TestCase):
    def setUp(self):
        self.worker = Worker(Path("unused-model"))
        self.voice = {"gpt_cond_latent": object(), "speaker_embedding": object()}
        self.inference = Mock(return_value={"wav": np.zeros(240, dtype=np.float32)})
        self.worker.model = SimpleNamespace(
            speaker_manager=SimpleNamespace(speakers={"First": self.voice, "Second": self.voice}),
            config=SimpleNamespace(audio=SimpleNamespace(output_sample_rate=24000)),
            tokenizer=SimpleNamespace(char_limits={"cs": 186, "en": 250}),
            inference=self.inference,
        )
        self.torch = SimpleNamespace(
            inference_mode=contextlib.nullcontext, cuda=SimpleNamespace(synchronize=Mock())
        )
        modules = patch.dict(sys.modules, {"torch": self.torch})
        modules.start()
        self.addCleanup(modules.stop)

    def prepare(self, **options):
        return self.worker.execute(
            {
                "action": "prepare",
                "language": "en",
                "speaker": "First",
                "warmup_text": "Ready.",
                **options,
            }
        )

    def test_model_load_wraps_tokenizer_for_both_inference_methods(self):
        worker = Worker(Path("unused-model"))
        tokenizer = Mock()
        model = Mock(tokenizer=tokenizer)
        model.to.return_value = model
        self.torch.cuda.is_available = Mock(return_value=True)
        with patch.dict(
            sys.modules,
            {
                "TTS.tts.configs.xtts_config": SimpleNamespace(XttsConfig=Mock()),
                "TTS.tts.models.xtts": SimpleNamespace(Xtts=Mock(return_value=model)),
            },
        ):
            worker.load()
        self.assertIsInstance(worker.model.tokenizer, SpeechTokenizer)
        worker.model.tokenizer.encode("Hello.", lang="en")
        tokenizer.encode.assert_called_once_with("Hello", lang="en")
        worker.load()
        self.assertIs(worker.model.tokenizer.tokenizer, tokenizer)

    def test_warmup_is_silent_once_per_worker_and_uses_the_real_inference_path(self):
        response = self.prepare()
        self.assertTrue(self.worker.warmed)
        self.assertNotIn("wav", response)
        self.assertIn("warmup_seconds", response)
        self.inference.assert_called_once_with(
            "Ready.",
            "en",
            self.voice["gpt_cond_latent"],
            self.voice["speaker_embedding"],
            speed=1.0,
        )
        self.prepare()
        self.prepare(language="cs", speaker="Second")
        self.assertEqual(self.inference.call_count, 1)
        response = self.worker.execute(
            {
                "action": "synthesize",
                "language": "en",
                "speaker": "First",
                "text": "Actual speech.",
                "speed": 0.85,
            }
        )
        self.assertEqual(self.inference.call_count, 2)
        with wave.open(io.BytesIO(base64.b64decode(response["wav"])), "rb") as audio:
            self.assertEqual(audio.getnframes(), 240)
            self.assertEqual(audio.getframerate(), 24000)

    def test_disabled_warmup_is_skipped_and_can_be_enabled_later(self):
        self.prepare(warmup_text=None)
        self.inference.assert_not_called()
        self.assertFalse(self.worker.warmed)
        self.prepare()
        self.assertEqual(self.inference.call_count, 1)

    def test_real_synthesis_also_warms_the_worker(self):
        self.worker.execute(
            {
                "action": "synthesize",
                "language": "en",
                "speaker": "First",
                "text": "Actual speech.",
                "speed": 1.0,
            }
        )
        self.prepare()
        self.assertEqual(self.inference.call_count, 1)

    def test_czech_dates_are_normalized_before_model_inference(self):
        self.worker.execute(
            {
                "action": "synthesize",
                "language": "cs",
                "speaker": "First",
                "text": "Od 16. do 22. listopadu 2026.",
                "speed": 1.0,
            }
        )
        self.assertEqual(
            self.inference.call_args.args[0], "Od šestnáctého do dvacátého druhého listopadu 2026"
        )

    def test_stream_yields_before_generating_the_next_chunk_and_normalizes_dates(self):
        progress = []

        class Tensor:
            def detach(self):
                return self

            def cpu(self):
                return self

            def numpy(self):
                return np.zeros(240, dtype=np.float32)

        def generate(*args, **kwargs):
            progress.append("first")
            yield Tensor()
            progress.append("second")
            yield Tensor()

        self.worker.model.inference_stream = Mock(side_effect=generate)
        packets = self.worker.stream(
            {
                "action": "stream",
                "language": "cs",
                "speaker": "First",
                "text": "16. listopadu",
                "speed": 1.0,
            }
        )
        self.assertEqual(next(packets)["event"], "audio")
        self.assertEqual(progress, ["first"])
        self.assertEqual([packet["event"] for packet in packets], ["audio", "done"])
        self.assertEqual(
            self.worker.model.inference_stream.call_args.args[0], "šestnáctého listopadu"
        )
        self.assertTrue(self.worker.warmed)
        self.inference.assert_not_called()

    def test_failed_warmup_remains_retryable_and_does_not_report_ready(self):
        self.inference.side_effect = ValueError("CUDA out of memory.")
        with self.assertRaisesRegex(ValueError, "CUDA out of memory"):
            self.prepare()
        self.assertFalse(self.worker.warmed)
        self.inference.side_effect = None
        self.inference.return_value = {"wav": np.array([np.nan])}
        with self.assertRaisesRegex(ValueError, "invalid audio"):
            self.prepare()
        self.assertFalse(self.worker.warmed)
        self.inference.return_value = {"wav": np.zeros(240)}
        self.prepare()
        self.assertTrue(self.worker.warmed)

    def test_long_text_splits_at_word_boundaries_without_spacy(self):
        text = " ".join(["hello"] * 50) + "."
        request = {
            "action": "synthesize",
            "language": "en",
            "speaker": "First",
            "text": text,
            "speed": 1.0,
        }
        tensor = Mock()
        tensor.detach.return_value.cpu.return_value.numpy.return_value = np.zeros(240)
        self.worker.model.inference_stream = Mock(return_value=[tensor])
        splitter = Mock(side_effect=ImportError("spaCy is unavailable"))
        with patch.dict(
            sys.modules,
            {"TTS.tts.layers.xtts.tokenizer": SimpleNamespace(split_sentence=splitter)},
        ):
            reply = self.worker.execute(request)
            packets = list(self.worker.stream({**request, "action": "stream"}))
        with wave.open(io.BytesIO(base64.b64decode(reply["wav"])), "rb") as audio:
            self.assertEqual(audio.getnframes(), 480)
        self.assertEqual([packet["event"] for packet in packets], ["audio", "audio", "done"])
        segments = [call.args[0] for call in self.inference.call_args_list]
        self.assertEqual(
            segments, [call.args[0] for call in self.worker.model.inference_stream.call_args_list]
        )
        self.assertEqual(" ".join(segments), text)
        self.assertTrue(all(len(segment) <= 250 for segment in segments))


if __name__ == "__main__":
    unittest.main()
