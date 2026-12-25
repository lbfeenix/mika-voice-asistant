"""ElevenLabs voice modes use the ordinary audio routes without live credentials."""

import io
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import wave

from mika import server
from mika.config_defaults import load_defaults
from mika.elevenlabs import ElevenLabs, ElevenLabsError
from mika.elevenlabs_limits import ElevenLabsLimitMonitor
from mika.speech_audio_cache import SpeechAudioCache


def recording():
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        audio.writeframes(b"\0\0" * 8000)
    return output.getvalue()


class ElevenLabsTests(unittest.TestCase):
    def test_limit_monitor_records_thresholds_once_per_period_and_keeps_reset_time(self):
        with tempfile.TemporaryDirectory() as directory:
            recorded = []

            def monitor():
                return ElevenLabsLimitMonitor(
                    directory, read=lambda: (None, None), record_alerts=recorded.extend
                )

            current = monitor()
            for remaining in (20, 19, 10, 9, 0):
                current._accept(
                    "workspace", {"remaining": remaining, "limit": 100, "resetsAt": 2000}, 1000
                )
            snapshot = current.snapshot()
            self.assertEqual(snapshot["credits"]["resetsAt"], 2000)
            self.assertEqual([item["threshold"] for item in snapshot["events"]], [20, 10, 0])
            self.assertTrue(all(item["id"].startswith("elevenlabs-limit:") for item in recorded))
            current = monitor()
            current._accept("workspace", {"remaining": 0, "limit": 100, "resetsAt": 2000}, 1000)
            current._accept("workspace", {"remaining": 0, "limit": 100, "resetsAt": 2000}, 2001)
            self.assertEqual(current.snapshot()["events"], [])
            current._accept("workspace", {"remaining": 8, "limit": 100, "resetsAt": 3000}, 2001)
            self.assertEqual([item["threshold"] for item in current.snapshot()["events"]], [10])

    def test_limit_snapshot_reads_the_workspace_and_subscription_in_one_request(self):
        with tempfile.TemporaryDirectory() as directory:
            provider = ElevenLabs(directory)
            with (
                patch.object(provider, "key", return_value="secret"),
                patch.object(
                    provider,
                    "_json",
                    return_value={
                        "workspace_id": "workspace",
                        "subscription": {
                            "tier": "free",
                            "character_count": 18,
                            "character_limit": 100,
                            "next_character_count_reset_unix": 2000,
                        },
                    },
                ) as request,
            ):
                account, credits = provider.limits()
                self.assertEqual(credits, {"remaining": 82, "limit": 100, "resetsAt": 2000})
                request.assert_called_once_with("GET", "/v1/user", key="secret")
                self.assertNotEqual(account, "workspace")

    @unittest.skipUnless(os.name == "nt", "DPAPI requires Windows")
    def test_api_key_is_encrypted_and_environment_is_used_after_removal(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.dict(os.environ, {"ELEVENLABS_API_KEY": "environment-key"}),
        ):
            provider = ElevenLabs(directory)
            provider.save_key("stored-key")
            self.assertNotIn(b"stored-key", provider.path.read_bytes())
            self.assertEqual(provider.key(), "stored-key")
            provider.save_key("")
            self.assertFalse(provider.path.exists())
            self.assertEqual(provider.key(), "environment-key")

    def test_api_transport_sends_only_expected_voice_payloads(self):
        provider = ElevenLabs(".")
        pcm = b"\x02\x01" * 2400
        data = recording()
        with patch.object(provider, "_request", return_value=pcm) as request:
            wav = provider.synthesize("Test speech.", "elevenlabs:cs:voice_id", 1.5)
            method, path, body, content_type = request.call_args.args
            self.assertEqual((method, content_type), ("POST", "application/json"))
            self.assertEqual(path, "/v1/text-to-speech/voice_id?output_format=pcm_24000")
            self.assertEqual(json.loads(body)["model_id"], "eleven_flash_v2_5")
            self.assertEqual(json.loads(body)["language_code"], "cs")
            self.assertEqual(json.loads(body)["voice_settings"]["speed"], 1.2)
            with wave.open(io.BytesIO(wav), "rb") as audio:
                self.assertEqual(audio.getframerate(), 24000)
                self.assertEqual(audio.readframes(2400), pcm)
            request.return_value = b'{"text":" Test. ","language_code":"ces"}'
            self.assertEqual(provider.transcribe(data, "cs"), ("Test.", "cs"))
            method, path, body, content_type = request.call_args.args
            self.assertEqual((method, path), ("POST", "/v1/speech-to-text"))
            self.assertTrue(content_type.startswith("multipart/form-data; boundary="))
            self.assertIn(b'name="model_id"\r\n\r\nscribe_v3', body)
            self.assertIn(b'name="language_code"\r\n\r\ncs', body)
            self.assertIn(data, body)

    def test_selectable_models_send_their_supported_options(self):
        provider = ElevenLabs(".")
        with patch.object(provider, "_request", return_value=b"\0\0") as request:
            provider.synthesize(
                "Test speech.", "elevenlabs:cs:voice_id", 0.85, model="eleven_multilingual_v2"
            )
            body = json.loads(request.call_args.args[2])
            self.assertEqual(body["model_id"], "eleven_multilingual_v2")
            self.assertEqual(body["voice_settings"], {"speed": 0.85})
            self.assertNotIn("language_code", body)
            provider.synthesize("Test speech.", "elevenlabs:cs:voice_id", 0.85, model="eleven_v4")
            body = json.loads(request.call_args.args[2])
            self.assertEqual(body["model_id"], "eleven_v4")
            self.assertEqual(body["language_code"], "cs")
            self.assertNotIn("voice_settings", body)

    def test_quota_error_does_not_expose_provider_payload(self):
        provider = ElevenLabs(".")
        with patch("mika.elevenlabs.HTTPSConnection") as connect:
            response = connect.return_value.getresponse.return_value
            response.status = 401
            response.read.return_value = (
                b'{"detail":{"status":"quota_exceeded","message":"private text"}}'
            )
            with self.assertRaisesRegex(ElevenLabsError, "credits are exhausted") as error:
                provider._request("POST", "/v1/speech-to-text", key="secret")
            self.assertNotIn("private text", str(error.exception))
            connect.return_value.close.assert_called_once()

    def test_paid_plan_error_is_distinct_from_exhausted_credits(self):
        provider = ElevenLabs(".")
        with patch("mika.elevenlabs.HTTPSConnection") as connect:
            response = connect.return_value.getresponse.return_value
            response.status = 402
            response.read.return_value = (
                b'{"detail":{"code":"paid_plan_required","status":"payment_required"}}'
            )
            with self.assertRaisesRegex(ElevenLabsError, "requires a paid plan"):
                provider._request("POST", "/v1/text-to-speech/example", key="secret")

    def test_voice_catalog_keeps_library_voices_visible_and_uses_the_last_verified_plan(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        provider = ElevenLabs(folder.name)
        infinity = {
            "voice_id": "two",
            "name": "Infinity Voice",
            "is_bookmarked": True,
            "sharing": {"status": "copied"},
        }
        personal = {"voice_id": "one", "name": "Anna", "sharing": {"status": "enabled"}}
        default = {"voice_id": "default", "name": "Zara", "category": "premade"}

        def result(method, path, *, key):
            if path == "/v1/user/subscription":
                return {"tier": tier, "character_count": 12, "character_limit": 100}
            self.assertNotIn("voice_type=", path)
            self.assertIn("include_custom_rates=false", path)
            self.assertIn("include_live_moderated=false", path)
            if "next_page_token=next" in path:
                return {"voices": [personal]}
            return {"voices": [default, infinity], "has_more": True, "next_page_token": "next"}

        tier = "free"
        with (
            patch.object(provider, "key", return_value="secret"),
            patch.object(provider, "_json", side_effect=result) as api,
        ):
            self.assertEqual(len(provider.voices("cs")), 3)
            self.assertEqual(api.call_count, 2)
            self.assertEqual(provider._subscription("secret")[0], "free")
            voices = provider.voices("cs")
            self.assertEqual(
                [(voice["id"], voice.get("selectable", True)) for voice in voices],
                [
                    ("elevenlabs:cs:default", True),
                    ("elevenlabs:cs:one", True),
                    ("elevenlabs:cs:two", False),
                ],
            )
            tier = "starter"
            self.assertEqual(provider._subscription("secret")[0], "starter")
            self.assertTrue(all(voice.get("selectable", True) for voice in provider.voices("cs")))
            self.assertEqual(api.call_count, 8)
        restarted = ElevenLabs(folder.name)
        self.assertEqual(restarted._tier("secret"), "starter")
        self.assertIsNone(restarted._tier("different-key"))

    def test_voice_catalog_hides_unbookmarked_copies_and_expired_voices(self):
        provider = ElevenLabs(".")
        payload = {
            "voices": [
                {"voice_id": "default", "name": "Default", "is_bookmarked": False},
                {"voice_id": "unknown", "name": "Unknown", "sharing": {"status": "copied"}},
                {
                    "voice_id": "removed",
                    "name": "Removed",
                    "is_bookmarked": False,
                    "sharing": {"status": "copied"},
                },
                {
                    "voice_id": "expired",
                    "name": "Expired",
                    "is_bookmarked": True,
                    "sharing": {"status": "copied", "disable_at_unix": 1000},
                },
                {
                    "voice_id": "pending",
                    "name": "Pending",
                    "is_bookmarked": True,
                    "sharing": {"status": "copied", "disable_at_unix": 3000},
                },
            ]
        }
        with (
            patch.object(provider, "key", return_value="secret"),
            patch.object(provider, "_json", return_value=payload),
            patch("mika.elevenlabs.time.time", return_value=2000),
        ):
            self.assertEqual(
                [voice["name"] for voice in provider.voices("cs")],
                ["Default", "Pending", "Unknown"],
            )

    def test_permission_checks_distinguish_missing_and_unverified_without_audio(self):
        provider = ElevenLabs(".")

        def request(method, path, body=None, content_type=None, *, key):
            self.assertEqual(key, "test-key")
            if path == "/v1/speech-to-text":
                self.assertEqual(method, "POST")
                self.assertNotIn(b'name="file"', body)
                raise ElevenLabsError("No recording", ("invalid_parameters",))
            if path.startswith("/v1/text-to-speech/"):
                self.assertEqual(method, "POST")
                self.assertEqual(json.loads(body)["text"], "")
                raise ElevenLabsError("Timed out")
            self.assertEqual(method, "GET")
            if path.startswith("/v2/voices?"):
                raise ElevenLabsError("Missing permission", ("unauthorized", "missing_permissions"))
            self.assertEqual(path, "/v1/user/subscription")
            return b'{"character_count":12,"character_limit":100}'

        with (
            patch.object(provider, "key", return_value="test-key"),
            patch.object(provider, "_request", side_effect=request),
        ):
            self.assertEqual(
                provider.check_permissions(),
                {
                    "permissions": {
                        "speech_to_text": "available",
                        "text_to_speech": "unverified",
                        "user_read": "available",
                        "voices_read": "missing",
                    },
                    "credits": {"remaining": 88, "limit": 100},
                    "tier": None,
                },
            )

    def test_voice_scope_error_reports_required_read_permission(self):
        provider = ElevenLabs(".")
        with (
            patch.object(provider, "key", return_value="secret"),
            patch("mika.elevenlabs.HTTPSConnection") as connect,
        ):
            response = connect.return_value.getresponse.return_value
            response.status = 401
            response.read.return_value = (
                b'{"detail":{"code":"unauthorized","status":"missing_permissions",'
                b'"message":"Missing voices_read."}}'
            )
            with self.assertRaisesRegex(ElevenLabsError, "Voices Read permission"):
                provider.voices("cs")

    def test_routes_return_credits_and_keep_online_transcription_opt_in(self):
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        root = f"http://127.0.0.1:{http.server_port}"
        values = load_defaults()["settings"]

        def post(path, data, *, token=True, reference=False):
            headers = {"Content-Type": "audio/wav"}
            if isinstance(data, dict):
                headers["Content-Type"] = "application/json"
                data = json.dumps(data).encode()
            if token:
                headers["X-Local-Token"] = server.APP_TOKEN
            if reference:
                headers["X-STT-Reference"] = "sample"
            return urlopen(Request(root + path, data=data, headers=headers), timeout=5)

        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(server.ELEVENLABS, "path", ElevenLabs(directory).path),
            patch.dict("os.environ", {"ELEVENLABS_API_KEY": "secret"}),
            patch.object(server, "data_store") as store,
            patch.object(server.ELEVENLABS, "_request") as api,
            patch.object(server.SPEECH, "audio_cache", SpeechAudioCache(directory)),
            patch.object(server, "load_recognition_model") as load_model,
            patch.object(server, "STATE", server.STATE.copy()),
        ):
            store.return_value.boolean_setting.side_effect = values.__getitem__
            store.return_value.effective_settings.return_value = values
            store.return_value.recognition_settings.return_value = load_defaults()[
                "speechRecognition"
            ]
            api.return_value = b'{"character_count":12,"character_limit":100}'
            with self.assertRaises(HTTPError) as error:
                post("/api/elevenlabs", {"action": "credits"}, token=False)
            self.assertEqual(error.exception.code, 403)
            with post("/api/elevenlabs", {"action": "credits"}) as response:
                self.assertEqual(json.load(response), {"remaining": 88, "limit": 100})
            api.reset_mock()
            path = "/api/transcribe?model=elevenlabs&language=cs&automatic=true"
            with self.assertRaises(HTTPError) as error:
                post(path, recording())
            self.assertEqual(error.exception.code, 400)
            values["model"] = "elevenlabs"
            with self.assertRaises(HTTPError) as error:
                post(path, recording(), token=False)
            self.assertEqual(error.exception.code, 403)
            with self.assertRaises(HTTPError) as error:
                post(path, recording(), reference=True)
            self.assertEqual(error.exception.code, 400)
            api.assert_not_called()
            api.return_value = b'{"text":"Test.","language_code":"ces"}'
            with post(path, recording()) as response:
                job = json.load(response)["job_id"]
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with urlopen(root + "/api/status", timeout=5) as response:
                    status = json.load(response)
                if status["phase"] in ("done", "error"):
                    break
                time.sleep(0.01)
            self.assertEqual((status["job_id"], status["phase"]), (job, "done"), status)
            self.assertEqual(status["result"]["text"], "Test.")
            self.assertEqual(status["result"]["device"], "online")
            load_model.assert_not_called()

            api.return_value = b"\0\0" * 2400
            values["elevenLabsTtsModel"] = "eleven_multilingual_v2"
            payload = {"text": "Test speech.", "voice": "elevenlabs:en:example"}
            with post("/api/speech/synthesize", payload) as response:
                audio_data = response.read()
            with wave.open(io.BytesIO(audio_data), "rb") as audio:
                self.assertEqual(audio.getframerate(), 24000)
                self.assertGreater(audio.getnframes(), 2400)
            self.assertEqual(
                json.loads(api.call_args.args[2])["model_id"], "eleven_multilingual_v2"
            )
            with post("/api/speech/synthesize", {**payload, "model": "eleven_v3"}):
                self.assertEqual(json.loads(api.call_args.args[2])["model_id"], "eleven_v3")
            api.reset_mock()
            with self.assertRaises(HTTPError) as error:
                post("/api/speech/synthesize", {**payload, "model": "scribe_v3"})
            self.assertEqual(error.exception.code, 400)
            api.assert_not_called()

            payload.update(cacheAudio=True, voiceName="Example voice", model="eleven_flash_v2_5")
            with post("/api/speech/synthesize", {**payload, "speed": 1.5}) as response:
                cached_audio = response.read()
            with post("/api/speech/synthesize", {**payload, "speed": 1.2}) as response:
                self.assertEqual(response.read(), cached_audio)
            api.assert_called_once()
            index = server.SPEECH.audio_cache.index
            entries = json.loads(index.read_text(encoding="utf-8"))["entries"]
            [(key, entry)] = entries.items()
            self.assertEqual(entry["speed"], 1.2)
            self.assertEqual(entry["voiceName"], "Example voice")
            self.assertEqual(entry["text"], "Test speech.")
            self.assertEqual(entry["model"], "eleven_flash_v2_5")
            self.assertEqual(index, Path(directory) / "speech-audio-cache.json")
            wav = Path(directory) / "speech-audio-cache" / (key + ".wav")
            self.assertEqual(wav.read_bytes(), cached_audio)

            wav.write_bytes(b"damaged")
            with post("/api/speech/synthesize", {**payload, "speed": 1.2}) as response:
                self.assertEqual(response.read(), cached_audio)
            self.assertEqual(api.call_count, 2)
            self.assertEqual(wav.read_bytes(), cached_audio)

            with post("/api/speech/synthesize", {**payload, "model": "eleven_v3"}):
                pass
            self.assertEqual(api.call_count, 3)

            api.reset_mock()
            opening = {**payload, "text": "Good morning."}
            with post(
                "/api/speech/synthesize", {**opening, "cacheAudio": False, "pendingAnswer": "first"}
            ) as response:
                pending_audio = response.read()
            self.assertNotIn("Good morning.", index.read_text(encoding="utf-8"))
            with post(
                "/api/speech/synthesize",
                {
                    **opening,
                    "text": "Long opening.",
                    "cacheAudio": False,
                    "pendingAnswer": "second",
                },
            ):
                pass
            with post(
                "/api/speech/finish-answer", {"pendingAnswer": "second", "cacheAudio": False}
            ):
                pass
            with post("/api/speech/finish-answer", {"pendingAnswer": "second", "cacheAudio": True}):
                pass
            self.assertNotIn("Long opening.", index.read_text(encoding="utf-8"))
            self.assertNotIn("Good morning.", index.read_text(encoding="utf-8"))
            with post("/api/speech/finish-answer", {"pendingAnswer": "first", "cacheAudio": True}):
                pass
            with post("/api/speech/synthesize", opening) as response:
                self.assertEqual(response.read(), pending_audio)
            self.assertEqual(api.call_count, 2)
