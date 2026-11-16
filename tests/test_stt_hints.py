import json
import unittest
from urllib.parse import quote
from unittest.mock import Mock, patch
from mika.stt_hints import decode_stt_hints
from tests.test_backend import silence
from tests.test_stt_quality import segment
from mika import server


class SpeechHints(unittest.TestCase):
    def test_unicode_bounded_and_deduplicated(self):
        self.assertIsNone(decode_stt_hints(None))
        self.assertEqual(
            decode_stt_hints(quote(json.dumps(["Miko", "ukloň se", "Miko"]))), "Miko. ukloň se"
        )
        for value in (
            "bad-json",
            "{}",
            "[123]",
            '["\\n"]',
            json.dumps(["a"] * 41),
            json.dumps(["x" * 201]),
            json.dumps(["x" * 199 + str(i) for i in range(6)]),
        ):
            with self.subTest(value=value), self.assertRaises(ValueError):
                decode_stt_hints(quote(value))

    def test_hints_reach_local_model_only_in_voice_mode(self):
        model = Mock()
        for automatic in (False, True):
            model.transcribe.return_value = (iter([segment("Miko ukloň se")]), None)
            with (
                patch.object(server, "MODEL", model),
                patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
                patch.object(server, "update"),
            ):
                server.JOB_LOCK.acquire()
                server.transcribe(
                    silence(), "turbo", "cpu", True, automatic, hints="Miko. ukloň se"
                )
            self.assertEqual(
                model.transcribe.call_args.kwargs.get("hotwords"),
                "Miko. ukloň se" if automatic else None,
            )

    def test_hints_do_not_bypass_confidence_gate(self):
        model = Mock()
        model.transcribe.return_value = (iter([segment("Miko ukloň se", probability=0.8)]), None)
        with (
            patch.object(server, "MODEL", model),
            patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
            patch.object(server, "update") as update,
        ):
            server.JOB_LOCK.acquire()
            server.transcribe(silence(), "turbo", "cpu", True, True, hints="Miko. ukloň se")
            self.assertTrue(update.call_args.kwargs["result"]["rejected"])
