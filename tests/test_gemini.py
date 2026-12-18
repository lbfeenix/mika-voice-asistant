"""Gemini speech integration without live API credits."""

import base64
import io
import json
import os
import threading
import tempfile
import unittest
import wave
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.gemini import GEMINI_DISABLED, Gemini
from mika.speech import Speech
from mika.storage import validated_settings


def sample_wav():
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(24000)
        audio.writeframes(b"\0\0" * 2400)
    return buffer.getvalue()


class GeminiSpeechTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.gemini = Gemini(self.directory.name)
        self.voice = "gemini:cs:lite:Sulafat"
        self.speech = Speech(self.directory.name, gemini=self.gemini)

    def test_selectable_voices_and_language_profiles(self):
        voices = self.gemini.voices("cs")
        self.assertEqual(len(voices), 120)
        self.assertIn(self.voice, [voice["id"] for voice in voices])
        self.assertEqual(
            len([voice for voice in voices if voice["model"] == "gemini-3.1-flash-tts-preview"]), 30
        )
        self.assertEqual(
            validated_settings({"geminiTtsModel": "gemini-3.1-flash-tts-preview"})[
                "geminiTtsModel"
            ],
            "gemini-3.1-flash-tts-preview",
        )
        with self.assertRaises(ValueError):
            validated_settings({"geminiTtsModel": "gemini-2.5-pro-preview-tts"})
        with self.assertRaisesRegex(ValueError, "Invalid Gemini voice"):
            self.gemini.item("gemini:cs:pro25:Sulafat")
        profile = {
            "cs": {
                "speechEngine": "gemini",
                "speechVoice": self.voice,
                "speechVoices": {"gemini": self.voice},
            }
        }
        self.assertEqual(
            validated_settings({"languageProfiles": profile})["languageProfiles"], profile
        )
        with self.assertRaisesRegex(ValueError, "Invalid Gemini voice"):
            self.gemini.item("gemini:cs:lite:unknown")

    def test_missing_key_fails_before_network(self):
        with patch("mika.gemini.HTTPSConnection") as connection:
            with self.assertRaisesRegex(ValueError, "free-tier project"):
                self.speech.synthesize("Hello", self.voice)
            connection.assert_not_called()

    def test_synthesis_uses_google_wav_and_selected_model(self):
        raw = sample_wav()
        result = {
            "steps": [
                {
                    "type": "model_output",
                    "content": [{"type": "audio", "data": base64.b64encode(raw).decode()}],
                }
            ]
        }
        with (
            patch.object(self.gemini, "key", return_value="test-key"),
            patch("mika.gemini.HTTPSConnection") as connection,
        ):
            client = connection.return_value
            response = client.getresponse.return_value
            response.status = 200
            response.read.return_value = json.dumps(result).encode()
            audio, metrics = self.speech.synthesize("Hello", self.voice, lead_in_ms=0)
            self.assertEqual(audio, raw)
            self.assertEqual(metrics["audio_seconds"], 0.1)
            _, path, body, headers = client.request.call_args.args
            self.assertEqual(path, "/v1beta/interactions")
            self.assertEqual(headers["x-goog-api-key"], "test-key")
            request = json.loads(body)
            self.assertEqual(request["model"], "gemini-3.8-flash-lite-tts")
            self.assertFalse(request["store"])
            self.assertEqual(request["generation_config"]["speech_config"], [{"voice": "Sulafat"}])

    def test_legacy_models_generate_pcm_wav(self):
        pcm = b"\x10\x00" * 2400
        result = {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "inlineData": {
                                    "mimeType": "audio/L16;codec=pcm;rate=24000",
                                    "data": base64.b64encode(pcm).decode(),
                                }
                            }
                        ]
                    }
                }
            ]
        }
        with (
            patch.object(self.gemini, "key", return_value="test-key"),
            patch("mika.gemini.HTTPSConnection") as connection,
        ):
            response = connection.return_value.getresponse.return_value
            response.status = 200
            response.read.return_value = json.dumps(result).encode()
            for variant, model in (
                ("flash25", "gemini-2.5-flash-preview-tts"),
                ("flash31", "gemini-3.1-flash-tts-preview"),
            ):
                with self.subTest(model=model):
                    audio, metrics = self.speech.synthesize(
                        "Ahoj", f"gemini:cs:{variant}:Sulafat", lead_in_ms=0
                    )
                    self.assertEqual(metrics["audio_seconds"], 0.1)
                    with wave.open(io.BytesIO(audio), "rb") as wav:
                        self.assertEqual(wav.getframerate(), 24000)
                        self.assertEqual(wav.readframes(wav.getnframes()), pcm)
                    _, path, body, _ = connection.return_value.request.call_args.args
                    self.assertEqual(path, f"/v1beta/models/{model}:generateContent")
                    self.assertEqual(
                        json.loads(body)["generationConfig"]["speechConfig"]["voiceConfig"][
                            "prebuiltVoiceConfig"
                        ]["voiceName"],
                        "Sulafat",
                    )

    def test_quota_error_does_not_retry(self):
        with (
            patch.object(self.gemini, "key", return_value="test-key"),
            patch("mika.gemini.HTTPSConnection") as connection,
        ):
            client = connection.return_value
            response = client.getresponse.return_value
            response.status = 429
            response.read.return_value = json.dumps(
                {
                    "error": {
                        "message": "Rate limit exceeded for model gemini-3.8-flash-lite-tts (limit: 10 requests per day on Free Tier). Please retry in 21h43m47s or upgrade your tier.",
                        "code": "too_many_requests",
                    }
                }
            ).encode()
            with self.assertRaisesRegex(
                ValueError,
                "daily limit of 10 requests for gemini-3.8-flash-lite-tts reached. Try again in 21h43m47s",
            ):
                self.speech.synthesize("Hello", self.voice)
            client.request.assert_called_once()
            response.read.return_value = b'{"error":{"message":"Service busy"}}'
            with self.assertRaisesRegex(ValueError, "quota reached or service busy"):
                self.speech.synthesize("Hello", self.voice)

    @unittest.skipUnless(os.name == "nt", "DPAPI requires Windows")
    def test_api_key_is_encrypted_and_removed(self):
        self.gemini.save_key("test-key")
        self.assertNotIn(b"test-key", self.gemini.path.read_bytes())
        self.assertEqual(self.gemini.key(), "test-key")
        self.gemini.save_key("")
        self.assertFalse(self.gemini.path.exists())
        self.assertEqual(self.gemini.key(), "")

    def test_http_catalog_and_key_confirmation(self):
        self.enterContext(patch.object(server, "GEMINI", self.gemini))
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        endpoint = f"http://127.0.0.1:{http.server_port}/api/gemini"

        def request(body, token=server.APP_TOKEN):
            return urlopen(
                Request(endpoint, data=json.dumps(body).encode(), headers={"X-Local-Token": token})
            )

        with self.assertRaises(HTTPError) as error:
            request({"action": "voices", "language": "cs"}, "")
        self.assertEqual(error.exception.code, 403)
        with request({"action": "voices", "language": "cs"}) as response:
            self.assertEqual(len(json.load(response)["voices"]), 120)
        with patch.object(self.gemini, "save_key") as save:
            with self.assertRaises(HTTPError) as error:
                request({"action": "key", "key": "test-key"})
            self.assertEqual(error.exception.code, 400)
            save.assert_not_called()
            with request({"action": "key", "key": "test-key", "freeTier": True}) as response:
                self.assertEqual(response.status, 200)
            save.assert_called_once_with("test-key")
        with patch.object(self.gemini, "enabled", return_value=False):
            for body in (
                {"action": "status"},
                {"action": "voices", "language": "cs"},
                {"action": "key", "key": "test-key", "freeTier": True},
                {"action": "key", "key": ""},
            ):
                with self.assertRaises(HTTPError) as error:
                    request(body)
                self.assertEqual(error.exception.code, 400)
                self.assertEqual(json.load(error.exception)["error"], GEMINI_DISABLED)
                error.exception.close()

    def test_disabled_provider_preserves_key_and_blocks_cached_or_new_speech(self):
        self.gemini.path.write_bytes(b"existing-protected-key")
        with (
            patch.object(self.gemini, "enabled", return_value=False),
            patch("mika.gemini.HTTPSConnection") as network,
        ):
            for action in (
                lambda: self.gemini.save_key(""),
                lambda: self.gemini.voices("cs"),
                lambda: self.gemini.synthesize("Hello", self.voice, 1),
                lambda: self.speech.synthesize("Hello", self.voice, cache_audio=True),
            ):
                with self.assertRaisesRegex(ValueError, "temporarily disabled"):
                    action()
            network.assert_not_called()
        self.assertEqual(self.gemini.path.read_bytes(), b"existing-protected-key")
