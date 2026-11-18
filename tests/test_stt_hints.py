import json
import unittest
from urllib.parse import quote
from unittest.mock import Mock, patch
from mika.stt_hints import decode_stt_hints, command_context
from mika.config_defaults import load_defaults
from tests.test_backend import silence
from tests.test_stt_quality import segment
from mika import server


class SpeechHints(unittest.TestCase):
    def test_context_uses_enabled_localized_phrases_and_preserves_empty_lists(self):
        settings = {
            "assistantAddress": "Fallback",
            "languageProfiles": {"en": {"assistantAddress": "Mika"}},
            "eventReactions": [
                {"enabled": True, "phrases": {"en": ["wave", "wave"], "cs": ["zamávej"]}},
                {"enabled": False, "phrases": {"en": ["disabled phrase"]}},
                {"enabled": True, "phrases": {"en": []}, "text": {"en": ["Response"]}},
            ],
        }
        self.assertEqual(command_context(settings, "en"), "Mika. wave")
        self.assertIsNone(command_context(settings, "auto"))
        settings["languageProfiles"]["en"]["assistantAddress"] = ""
        settings["eventReactions"] = []
        self.assertIsNone(command_context(settings, "en"))

    def test_context_keeps_later_commands_beyond_the_header_hint_count(self):
        settings = {
            "eventReactions": [
                {"enabled": True, "phrases": {"en": [f"command {i}" for i in range(60)]}}
            ]
        }
        self.assertIn("command 59", command_context(settings, "en"))
        settings["eventReactions"][0]["phrases"]["en"] = [
            f"command {i} " + "x" * 95 for i in range(60)
        ] + ["late"]
        self.assertLessEqual(len(command_context(settings, "en")), 1000)
        self.assertTrue(command_context(settings, "en").endswith("late"))

    def test_optional_context_is_limited_to_short_automatic_recordings(self):
        for automatic, enabled, limit, language, expected in (
            (True, True, 6, "en", True),
            (True, False, 6, "en", False),
            (False, True, 6, "en", False),
            (True, True, 1, "en", False),
            (True, True, 6, "auto", False),
        ):
            tuning = load_defaults()["speechRecognition"]
            tuning.update(commandContext=enabled, commandContextMaxSeconds=limit)
            model = Mock()
            model.transcribe.return_value = (iter([segment("Mika wave")]), None)
            with (
                self.subTest(automatic=automatic, enabled=enabled, limit=limit, language=language),
                patch.object(server, "MODEL", model),
                patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
                patch.object(server, "update") as update,
            ):
                server.JOB_LOCK.acquire()
                server.transcribe(
                    silence(seconds=2),
                    "turbo",
                    "cpu",
                    True,
                    automatic,
                    language=language,
                    tuning=tuning,
                    context="Mika. wave",
                    hints="Mika. old hints",
                )
                self.assertEqual(
                    model.transcribe.call_args.kwargs.get("initial_prompt"),
                    "Mika. wave" if expected else None,
                )
                self.assertEqual(
                    update.call_args.kwargs["result"]["command_context_applied"], expected
                )
                self.assertEqual(
                    model.transcribe.call_args.kwargs.get("hotwords"),
                    "Mika. old hints" if automatic and not expected else None,
                )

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
            tuning = load_defaults()["speechRecognition"]
            tuning["commandContext"] = True
            server.transcribe(
                silence(),
                "turbo",
                "cpu",
                True,
                True,
                hints="Miko. ukloň se",
                context="Miko. ukloň se",
                tuning=tuning,
            )
            self.assertTrue(update.call_args.kwargs["result"]["rejected"])
