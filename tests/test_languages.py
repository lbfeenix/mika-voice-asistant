import unittest, tempfile
from unittest.mock import Mock, patch
from mika.storage import Store, validated_settings
from mika.profile_context import profile_from_settings
from mika.animation_library import AnimationLibrary
from tests.test_animation_library import glb, document
from tests.test_stt_quality import segment
from tests.test_backend import silence
from mika import server
from mika.speech import Speech, spoken_text


class Languages(unittest.TestCase):
    def test_settings_and_commands_survive_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            values = {
                "uiLanguage": "en",
                "communicationLanguage": "cs",
                "recognitionLanguage": "auto",
                "languageProfiles": {
                    "cs": {"assistantAddress": "Anno", "speechVoice": "cs_CZ-kasandra-medium"},
                    "en": {"assistantAddress": "Anna", "speechVoice": "en_US-lessac-medium"},
                },
            }
            store = Store(folder)
            store.patch_settings(values)
            self.assertEqual(Store(folder).settings()["values"], values)
            library = AnimationLibrary(store)
            identifier = library.upload("wave.vrma", glb(document()))
            library.update({"id": identifier, "name": "Custom", "description": ""})
            events = store.resolved_events()
            event = next(
                item
                for item in events
                if item["event"] == "custom" and "system-wake" in item["animations"]
            )
            event["animations"] = [identifier]
            event["phrases"] = {"cs": ["custom wave"], "en": ["custom greeting"]}
            store.patch_settings({"eventReactions": events})
            self.assertEqual(Store(folder).resolved_events(), events)

        for values in (
            {"uiLanguage": "bad"},
            {"recognitionLanguage": "xx"},
            {"languageProfiles": {"fr": {}}},
            {"languageProfiles": {"en": {"assistantAddress": ""}}},
            {"languageProfiles": {"en": {"assistantAddress": "a\nb"}}},
        ):
            with self.subTest(values=values), self.assertRaises(ValueError):
                validated_settings(values)

    def test_language_controls_llm_even_without_profile(self):
        self.assertEqual(
            profile_from_settings({"profileEnabled": False, "communicationLanguage": "en"}),
            {"language": "English"},
        )
        self.assertEqual(
            profile_from_settings({"communicationLanguage": "cs"})["language"], "Czech"
        )
        self.assertNotIn("language", profile_from_settings({"profileEnabled": True}))

    def test_recognition_language_forwarding(self):
        for language, expected in [("cs", "cs"), ("en", "en"), ("auto", None)]:
            model = Mock()
            model.transcribe.return_value = (
                iter([segment("Hello Mika")]),
                Mock(language="en", duration=1),
            )
            with (
                patch.object(server, "MODEL", model),
                patch.object(server, "MODEL_KEY", ("turbo", "cpu")),
                patch.object(server, "update") as update,
            ):
                server.JOB_LOCK.acquire()
                server.transcribe(silence(), "turbo", "cpu", True, language=language)
                self.assertEqual(model.transcribe.call_args.kwargs["language"], expected)
                self.assertEqual(update.call_args.kwargs["result"]["language"], "en")

    def test_speech_language_metadata_and_code_notice(self):
        voices = Speech("models/piper").voices()
        self.assertEqual(
            next(v for v in voices if v["id"] == "en_US-lessac-medium")["language"], "en"
        )
        code = "```python\nprint(1)\nprint(2)\n```"
        self.assertIn("code sample", spoken_text(code, "en"))
        self.assertIn("Ukázka kódu", spoken_text(code))
