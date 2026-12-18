"""Verify first-run and adult-only online access at provider boundaries."""

import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

from mika.chatgpt import ChatGPT, ConnectionError
from mika.elevenlabs import ElevenLabs, ElevenLabsError
from mika.gemini import Gemini
from mika.google_agenda import GoogleAgendaError
from mika.google_oauth import GoogleConnection
from mika.ollama import Ollama
from mika.online_policy import (
    ONLINE_DISABLED,
    background_allowed,
    local_network_url,
    online_allowed,
)
from mika.storage import Store


class OnlinePolicyTests(unittest.TestCase):
    def test_local_home_assistant_addresses(self):
        for url in (
            "http://localhost:8123",
            "http://192.168.1.20:8123",
            "http://homeassistant.local:8123",
        ):
            self.assertTrue(local_network_url(url))
        self.assertFalse(local_network_url("https://home.example.org"))

    def test_explicit_adult_and_background_choices(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            values = store.effective_settings()
            self.assertEqual(values["onlineAccess"], "unreviewed")
            self.assertFalse(online_allowed(values))
            self.assertFalse(background_allowed(values, "chatgpt"))
            self.assertTrue(background_allowed(values, "ollama"))
            store.patch_settings({"onlineAccess": "adult"})
            self.assertTrue(online_allowed(store.effective_settings()))
            self.assertFalse(background_allowed(store.effective_settings(), "chatgpt"))
            store.patch_settings({"chatgptBackgroundConsent": True})
            self.assertTrue(background_allowed(store.effective_settings(), "chatgpt"))
            store.patch_settings({"profileAgeGroup": "8-12"})
            self.assertFalse(online_allowed(store.effective_settings()))
            store.patch_settings({"profileAgeGroup": "auto", "onlineAccess": "local"})
            self.assertFalse(online_allowed(store.effective_settings()))
            with self.assertRaises(ValueError):
                store.patch_settings({"onlineAccess": "unrestricted"})
            with self.assertRaises(ValueError):
                store.patch_settings({"chatgptBackgroundConsent": "yes"})

    def test_online_providers_reject_before_network_access(self):
        with tempfile.TemporaryDirectory() as directory:
            allow = lambda: False
            chat = ChatGPT(directory, online_allowed=allow)
            with patch("mika.chatgpt.request") as network:
                for action in (
                    lambda: chat.begin("http://127.0.0.1:8765/auth/callback"),
                    chat.token,
                    lambda: chat.answer("model", [], lambda _: None),
                ):
                    with self.assertRaisesRegex(ConnectionError, "Online services"):
                        action()
                network.assert_not_called()
            eleven = ElevenLabs(directory, online_allowed=allow)
            with patch("mika.elevenlabs.HTTPSConnection") as network:
                with self.assertRaises(ElevenLabsError) as error:
                    eleven._request("POST", "/v1/speech-to-text", b"audio")
                self.assertEqual(str(error.exception), ONLINE_DISABLED)
                network.assert_not_called()
            gemini = Gemini(directory, online_allowed=allow)
            with patch("mika.gemini.HTTPSConnection") as network:
                with self.assertRaises(ValueError) as error:
                    gemini.synthesize("text", "voice", 1)
                self.assertEqual(str(error.exception), ONLINE_DISABLED)
                network.assert_not_called()
            ollama = Ollama(online_allowed=allow)
            ollama.catalog = [{"id": "cloud://model", "name": "model", "cloud": True}]
            with patch.object(ollama, "show") as network:
                with self.assertRaises(ConnectionError) as error:
                    ollama.answer("cloud://model", [], lambda _: None)
                self.assertEqual(str(error.exception), ONLINE_DISABLED)
                network.assert_not_called()
            google = GoogleConnection(Path(directory), online_allowed=allow)
            with patch("mika.google_oauth._post") as network:
                for action in (google.start, google.agenda):
                    with self.assertRaises(GoogleAgendaError) as error:
                        action()
                    self.assertEqual(str(error.exception), ONLINE_DISABLED)
                network.assert_not_called()
