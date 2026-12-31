"""Check the Android wire format against the real PC request handler in an isolated profile."""

from contextlib import closing
from datetime import datetime, timedelta, timezone
from http.client import HTTPConnection, HTTPSConnection
import io
import ipaddress
import json
from pathlib import Path
import ssl
from tempfile import TemporaryDirectory
from threading import Thread
from unittest import TestCase
from unittest.mock import Mock, patch
import wave as wav

from mika import mobile_service, server
from mika.mobile import MobileGateway, iso
from mika.reminders import ReminderScheduler
from mika.storage import Store
from tests.test_avatar_library import document, glb


class MobileTests(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.tmp_path = Path(directory.name)

    def replace(self, module, name, value):
        replacement = patch.object(module, name, value)
        replacement.start()
        self.addCleanup(replacement.stop)

    def test_mobile_touch_reactions(self):
        store = Store(self.tmp_path)
        settings = store.effective_settings()
        settings["eventReactions"] = []
        original = server.mobile_avatar(store, settings)
        settings["eventReactions"] = [
            {
                "id": "tap",
                "enabled": True,
                "event": "custom",
                "clickParts": ["head"],
                "animations": ["system-question-end"],
                "selection": "sequence",
                "text": {"cs": ["Hello"], "en": ["Hello"]},
                "phrases": {"cs": [], "en": []},
            }
        ]
        reaction = settings["eventReactions"][0]
        avatar = server.mobile_avatar(store, settings)
        assert avatar["version"] != original["version"]
        assert avatar["commands"] == []
        assert avatar["touches"][0]["rules"]["clickParts"] == ["head"]
        assert avatar["touches"][0]["animations"] == ["system-question-end"]
        assert any(item["id"] == "system-question-end" for item in avatar["performance"]["motions"])
        reaction["animations"] = []
        assert server.mobile_avatar(store, settings)["touches"][0]["text"] == ["Hello"]
        reaction["enabled"] = False
        assert server.mobile_avatar(store, settings)["version"] == original["version"]

    def test_microphone_stream_is_bounded_and_complete(self):
        self.assertEqual(
            mobile_service.read_microphone(io.BytesIO(b"2\r\nab\r\n4\r\ncdef\r\n0\r\n\r\n")),
            b"abcdef",
        )
        for value in (b"3\r\nx", b"zz\r\n", b"200000\r\n", b"1\r\na\r\n"):
            with self.assertRaises(ValueError):
                mobile_service.read_microphone(io.BytesIO(value))

    def test_pc_voice_respects_language_and_service_switches(self):
        values = Store(self.tmp_path).effective_settings()
        values.update(recognitionEnabled=False, speechEnabled=False)
        status = server.mobile_voice(values)
        self.assertFalse(status["stt"]["enabled"])
        self.assertFalse(status["tts"]["enabled"])
        values.update(
            recognitionLanguage="auto", recognitionEnabled=True, model=server.ELEVENLABS_MODEL
        )
        with (
            patch.object(server, "online_allowed", return_value=True),
            patch.object(server.ELEVENLABS, "configured", return_value=True),
        ):
            status = server.mobile_voice(values)
            self.assertTrue(status["stt"]["cloud"])
            self.assertTrue(status["stt"]["enabled"])
            self.assertEqual(status["recognitionLanguage"], "auto")

    def test_pc_voice_checks_installation_language_and_explicit_empty_selection(self):
        store = Store(self.tmp_path)
        values = store.effective_settings()
        values.update(speechEnabled=True, speechVoice="", communicationLanguage="cs")
        voice = values["languageProfiles"]["cs"]["speechVoice"]
        with patch.object(server.SPEECH.library, "installed", return_value=True):
            result = server.mobile_voice(values, store=store)
            self.assertTrue(result["tts"]["enabled"])
            self.assertEqual(result["tts"]["voice"], voice)
            with patch.object(store, "settings", return_value={"values": {"speechVoice": ""}}):
                self.assertFalse(server.mobile_voice(values, store=store)["tts"]["enabled"])
            values.update(communicationLanguage="en", speechVoice=voice)
            self.assertFalse(server.mobile_voice(values)["tts"]["enabled"])
        values.update(communicationLanguage="cs", speechVoice=voice)
        with patch.object(server.SPEECH.library, "installed", return_value=False):
            self.assertFalse(server.mobile_voice(values)["tts"]["enabled"])

    def test_pc_transcription_finishes_with_the_initial_provider(self):
        store = Store(self.tmp_path)
        settings = store.effective_settings()
        settings["model"] = server.ELEVENLABS_MODEL
        pcm = bytes(16000)

        def recognize(data, language):
            self.assertEqual(language, "en")
            with wav.open(io.BytesIO(data), "rb") as audio:
                self.assertEqual(audio.getframerate(), 16000)
                self.assertEqual(audio.readframes(8000), pcm)
            settings["model"] = "turbo"
            return "Hello", "en"

        with (
            patch.object(server, "data_store", return_value=store),
            patch.object(server.ELEVENLABS, "transcribe", side_effect=recognize),
            patch.object(server, "update") as progress,
            patch.object(server, "load_recognition_model") as local,
        ):
            self.assertEqual(server.mobile_transcription(pcm, settings, "en"), "Hello")
            local.assert_not_called()
            progress.assert_not_called()
            self.assertFalse(server.JOB_LOCK.locked())

    def test_phone_audio_through_the_tls_listener(self):
        gateway = MobileGateway(self.tmp_path)
        store = Store(self.tmp_path)
        self.replace(server, "mobile_gateway", lambda: gateway)
        self.replace(server, "data_store", lambda: store)
        self.replace(mobile_service, "local_ipv4_addresses", lambda: ["127.0.0.1"])
        self.replace(mobile_service, "ALLOWED_NETWORKS", (ipaddress.ip_network("127.0.0.0/8"),))
        local = server.LocalHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(local.server_close)
        Thread(target=local.serve_forever, daemon=True).start()
        self.addCleanup(local.shutdown)
        listener = mobile_service.MobileTLSService(self.tmp_path, local.server_port, port=0)
        listener.start("127.0.0.1")
        self.addCleanup(listener.stop)
        paired = gateway.pair(gateway.create_pairing()["code"], "Phone")
        headers = {"Authorization": "Bearer " + paired["token"]}
        caps = {
            "stt": {"enabled": True},
            "tts": {"enabled": True, "voice": "test"},
            "recognitionLanguage": "cs",
        }
        self.replace(server, "mobile_voice", lambda settings, **kwargs: caps)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        tls.load_verify_locations(cafile=str(self.tmp_path / "127.0.0.1.pem"))

        def post(path, data):
            with closing(
                HTTPSConnection("127.0.0.1", listener.server.server_port, context=tls, timeout=5)
            ) as conn:
                conn.request(
                    "POST",
                    "/api/mobile/" + path,
                    data,
                    headers,
                    encode_chunked=not isinstance(data, bytes),
                )
                response = conn.getresponse()
                result = response.read()
                assert response.status == 200, result
                return result

        with patch.object(server, "mobile_transcription", return_value="Hello") as stt:
            chunks = [bytes(4096)] * 4
            self.assertEqual(json.loads(post("stt", iter(chunks))), {"text": "Hello"})
            self.assertEqual(stt.call_args.args[0], b"".join(chunks))
        sample = io.BytesIO()
        with wav.open(sample, "wb") as recording:
            recording.setparams((1, 2, 16000, 0, "NONE", ""))
            recording.writeframes(bytes(130000))
        with patch.object(server.SPEECH, "synthesize", return_value=(sample.getvalue(), {})) as tts:
            self.assertEqual(
                post("tts", b'{"text":"Hello"}'), (16000).to_bytes(4, "big") + bytes(130000)
            )
            self.assertEqual(tts.call_args.args[:2], ("Hello", "test"))

    def test_mobile_chat_uses_pc_web_search_setting(self):
        store = Store(self.tmp_path)
        self.replace(server, "data_store", lambda: store)
        self.replace(server, "mobile_gateway", Mock())
        self.replace(server, "model_provider", lambda _: Mock(catalog=[{"id": "test-model"}]))
        for enabled in (True, False):
            with self.subTest(enabled=enabled):
                store.patch_settings({"llmProvider": "chatgpt", "webSearch": enabled})
                handler = Mock(spec=server.Handler)
                handler.headers = {"Authorization": "Bearer test"}
                handler.json_body.return_value = {
                    "question": "What is tomorrow's weather?",
                    "model": "test-model",
                    "web_search": not enabled,
                }
                server.Handler._handle_post(handler, "/api/mobile/chat")
                forwarded = handler._handle_post.call_args
                self.assertEqual(forwarded.args, ("/api/chat/send",))
                self.assertIs(forwarded.kwargs["mobile_chat"]["web_search"], enabled)

    def test_mobile_model_tools_clock_location_and_reply(self):
        store = Store(self.tmp_path)
        store.patch_settings(
            {
                "llmProvider": "chatgpt",
                "llmEnabled": True,
                "staticLocation": "Brno",
                "googleAgendaSources": {
                    "connectionId": "a" * 32,
                    "calendarIds": ["selected"],
                    "taskListIds": [],
                },
                "webSearch": True,
                "localCommandsLLM": True,
                "summaryEnabled": False,
            }
        )
        self.replace(server, "data_store", lambda: store)
        self.replace(server, "mobile_gateway", Mock())
        scheduler = ReminderScheduler(self.tmp_path)
        self.replace(server, "reminder_scheduler", lambda: scheduler)
        self.replace(server, "CHAT", {"turn": 0, "phase": "idle"})
        self.replace(server, "home_connection_settings", lambda _: {"enabled": True})
        cache = Mock()
        home = Mock()
        tools = [{"type": "namespace", "name": "home_assistant", "tools": []}]
        cache.acquire.return_value = {"client": home, "tools": tools}
        self.replace(server, "HOME_CONNECTION", cache)
        model = Mock(catalog=[{"id": "test-model"}])
        model.public_status.return_value = {"pending": False}
        model.answer.return_value = ("The light is on.", None)
        self.replace(server, "model_provider", lambda _: model)
        clock = {"utc": "2026-12-31T23:10:00Z", "timezone": "Asia/Tokyo", "offset_minutes": 540}
        position = {"latitude": 35.68, "longitude": 139.69, "accuracy": 800}
        cases = [
            ({"coordinates": position}, {"mode": "browser", **position}),
            ({"coordinates": None}, None),
            ({}, {"mode": "static", "text": "Brno"}),
        ]
        for phone, expected in cases:
            with self.subTest(phone=phone):
                handler = Mock(spec=server.Handler)
                handler.headers = {"Authorization": "Bearer test"}
                handler._handle_post.side_effect = lambda *a, **kw: server.Handler._handle_post(
                    handler, *a, **kw
                )
                handler.json_body.return_value = {
                    "question": "Is the kitchen light on?",
                    "model": "test-model",
                    "clientClock": clock,
                    **phone,
                }
                handler._handle_post("/api/mobile/chat")
                code, sent = handler.reply.call_args.args
                self.assertEqual(code, 202, sent)
                self.assertTrue(server.CHAT_LOCK.acquire(timeout=5))
                server.CHAT_LOCK.release()
                result = server.mobile_chat_status(sent["turnId"])
                self.assertEqual(result["status"], "complete", server.CHAT["message"])
                self.assertEqual(result["content"], "The light is on.")
                self.assertEqual(result["conversationId"], sent["conversationId"])
                if phone.get("coordinates"):
                    first_turn = sent["turnId"]
                options = model.answer.call_args.kwargs
                self.assertIs(options["home_client"], home)
                self.assertIs(options["home_tools"], tools)
                self.assertIn("mcp_tools", options)
                self.assertTrue(options["web_search"])
                self.assertIn("create_reminder", options["local_tools"].names)
                self.assertNotIn("run_local_event", options["local_tools"].names)
                self.assertEqual(options["client_clock"]["local"], "2027-01-01T08:10:00+09:00")
                if expected is None:
                    self.assertNotIn("location", options)
                else:
                    self.assertEqual(options["location"], {**expected, "timezone": "Asia/Tokyo"})
                cache.release.assert_called_with(cache.acquire.return_value, failed=False)
        self.assertNotEqual(first_turn, sent["turnId"])
        self.assertNotEqual(
            server.mobile_chat_status(first_turn)["conversationId"], sent["conversationId"]
        )
        with patch.dict(server.CHAT, phase="error", text="Partial text"):
            self.assertEqual(server.mobile_chat_status(sent["turnId"]), {"status": "error"})

    def test_mobile_rejects_bad_coordinates_and_time_before_starting_a_turn(self):
        store = Store(self.tmp_path)
        self.replace(server, "data_store", lambda: store)
        self.replace(server, "mobile_gateway", Mock())
        self.replace(server, "ensure_chat", lambda: None)
        for invalid in (
            {"coordinates": {"latitude": 91, "longitude": 0}},
            {"coordinates": "invalid"},
            {"clientClock": {"timezone": "bad\nzone"}},
        ):
            handler = Mock(spec=server.Handler)
            handler.headers = {"Authorization": "Bearer test"}
            handler._handle_post.side_effect = lambda *a, **kw: server.Handler._handle_post(
                handler, *a, **kw
            )
            handler.json_body.return_value = {"question": "What time is it?", **invalid}
            handler._handle_post("/api/mobile/chat")
            self.assertEqual(handler.reply.call_args.args[0], 400)

    def test_mobile_lifecycle(self):
        tmp_path = self.tmp_path
        gateway = MobileGateway(tmp_path)
        store = Store(tmp_path)
        scheduler = ReminderScheduler(tmp_path)
        self.replace(server, "mobile_gateway", lambda: gateway)
        self.replace(server, "data_store", lambda: store)
        self.replace(server, "reminder_scheduler", lambda: scheduler)
        self.replace(server.GOOGLE_CONNECTION, "status", lambda: {"connected": False})

        class TestListener:
            def start(self, address, vpn=None):
                assert address == "192.168.10.2"
                return {
                    "running": True,
                    "fingerprint": "b" * 64,
                    "address": address,
                    "url": "https://192.168.10.2:8767",
                }

        self.replace(server, "mobile_tls_service", lambda _: TestListener())
        local = server.LocalHTTPServer(("127.0.0.1", 0), server.Handler)
        thread = Thread(target=local.serve_forever, daemon=True)
        thread.start()

        def request(endpoint, body=None, token=None, desktop=False, status=200):
            headers = {"Content-Type": "application/json"}
            if desktop:
                headers["X-Local-Token"] = server.APP_TOKEN
            if token:
                headers["Authorization"] = "Bearer " + token
            connection = HTTPConnection("127.0.0.1", local.server_port, timeout=10)
            try:
                payload = body
                if body is not None and not isinstance(body, bytes):
                    payload = json.dumps(body).encode()
                connection.request(
                    "POST" if body is not None else "GET",
                    "/api/quest/link" if endpoint == "link" else "/api/mobile/" + endpoint,
                    payload,
                    headers,
                )
                response = connection.getresponse()
                if response.getheader("Content-Type") in (
                    "model/gltf-binary",
                    "application/octet-stream",
                ):
                    assert response.status == status
                    return response.read()
                result = json.loads(response.read())
                assert response.status == status, result.get("error")
                return result
            finally:
                connection.close()

        try:
            request("watch", status=403)
            assert request("watch", desktop=True) == {"days": []}
            request("pairing", status=403)
            pairing = request("pairing?address=192.168.10.2", desktop=True)
            assert pairing["qrImage"].startswith("data:image/png;base64,")
            qr = pairing["qr"]
            assert qr["v"] == 1 and len(qr["fingerprint"]) == 64
            body = {"code": qr["code"], "deviceName": "Test phone"}
            device = request("pair", body)
            assert device["snapshot"]["serverId"] == pairing["serverId"] == device["serverId"]
            assert device["snapshot"]["danceCommand"]["phrases"]
            request("pair", body, status=400)
            token = device["token"]
            assert request("snapshot?identity=1", token=token) == {
                "serverId": device["serverId"],
                "userId": device["userId"],
            }
            request("chat?turnId=invalid", token=token, status=400)
            request("chat?turnId=" + "a" * 32, status=401)
            assert request("chat?turnId=" + "a" * 32, token=token) == {"status": "unavailable"}
            request("voice", status=401)
            request("stt", b"audio", status=401)
            request("tts", {"text": "Hello"}, status=401)
            assert request("voice", token=token) == device["snapshot"]["voice"]
            pcm = bytes(16000)
            voice = {"stt": {"enabled": False}, "tts": {"enabled": False}}
            with patch.object(server, "mobile_voice", return_value=voice):
                request("stt", pcm, token, status=409)
                request("tts", {"text": "Hello"}, token, status=409)
                voice["stt"]["enabled"] = voice["tts"]["enabled"] = True
                request("stt", b"short", token, status=400)
                request("stt", bytes(16001), token, status=400)
                request("tts", {"text": " "}, token, status=400)

            avatar = device["snapshot"]["avatar"]
            values = store.effective_settings()
            assert device["snapshot"]["appearance"] == {
                "mode": values["themeMode"],
                "color": values["themeColor"],
            }
            assert avatar["model"] == "builtin"
            runtime = avatar["performance"]
            assert runtime["idle"]
            assert avatar["moving"] == runtime["idle"]
            assert runtime["dance"]["rhythm"] == store.effective_settings()["musicDanceRhythm"]
            assert request("scene?version=" + avatar["version"], token=token) == {}
            scene = "scene?version=" + avatar["version"] + "&voice="
            updated = request(scene + "initial", token=token)
            assert set(updated) == {"voice"}
            assert request(scene + updated["voice"]["version"], token=token) == {}
            with patch.object(server, "mobile_voice", return_value={"version": "new"}):
                assert request(scene + updated["voice"]["version"], token=token) == {
                    "voice": {"version": "new"}
                }

            request("scene", status=401)
            wave = next(
                rule for rule in avatar["commands"] if "zamávej levou rukou" in rule["phrases"]
            )
            assert wave["animations"] == ["system-question-end"]
            assert any(item["id"] == wave["animations"][0] for item in runtime["motions"])
            request("avatar?id=builtin", token="not-paired", status=401)
            request("avatar?id=missing", token=token, status=404)
            library = server.AvatarLibrary(store)
            selected = library.upload("Phone.vrm", glb(document()))
            library.select(selected)
            changed = request("scene?version=" + avatar["version"], token=token)["avatar"]
            assert changed["model"] == selected
            assert changed["version"] != avatar["version"]
            assert request("snapshot", token=token)["avatar"] == changed
            assert request("avatar?id=" + selected, token=token) == library.read(selected)
            library.select("builtin")
            request("avatar?id=" + selected, token=token, status=404)

            self.replace(server, "MOBILE_MUSIC_ALLOWED", server.threading.Event())
            self.replace(server.MUSIC_CAPTURE, "mobile_features", lambda: {"frame": None})
            request("rhythm", token=token, status=403)
            request("music", {"enabled": True}, token=token, status=403)
            request("music", {"enabled": True}, desktop=True)
            assert request("scene", token=token)["avatar"]["pcMusic"]
            assert request("rhythm", token=token) == {"frame": None}
            packet = {"page": "test", "running": True}
            assert request("link", packet, desktop=True)["phoneMusic"]
            features = {"time": 12, "energy": 0.8, "bands": {"bass": 0.4}, "bpm": 120}
            request("link", {**packet, "phoneFeatures": features}, desktop=True)
            frame = request("rhythm", token=token)["frame"]
            assert frame["features"] == features
            assert request("rhythm", token=token)["frame"] == frame
            request("link", {**packet, "running": False}, desktop=True)
            assert request("rhythm", token=token) == {"frame": None}
            request("music", {"enabled": False}, desktop=True)
            now = datetime.now(timezone.utc)
            reminder = {
                "id": "test-reminder",
                "title": "Call home",
                "dueAt": iso(now + timedelta(days=1)),
                "status": "pending",
            }
            items = [
                {"id": "a", "type": "reminder", "payload": reminder, "createdAt": iso(now)},
                {"id": "b", "type": "note", "payload": {"text": "Offline"}, "createdAt": iso(now)},
            ]
            file = {"name": "share.pdf", "mime": "application/pdf", "data": "YWJj"}
            items[1]["payload"]["attachment"] = file
            for _ in range(2):
                assert request("sync", {"items": items}, token)["accepted"] == ["a", "b"]
            assert len(scheduler.list()) == 1
            snapshot = request("snapshot", token=token)
            assert len(snapshot["reminders"]) == 1
            assert snapshot["reminders"][0]["id"] == reminder["id"]
            assert snapshot["reminders"][0]["dueAt"].replace("+00:00", "Z") == reminder["dueAt"]
            assert len(snapshot["notes"]) == 1
            assert "data" not in snapshot["notes"][0]["payload"]["attachment"]
            request("attachment?id=b", status=401)
            request("attachment?id=a", token=token, status=404)
            assert request("attachment?id=b", token=token)["attachment"] == file
            assert request("inbox?id=b", desktop=True)["attachment"] == file
            assert "data" not in request("inbox", desktop=True)["notes"][0]["payload"]["attachment"]
            reminder["status"] = "done"
            done = {
                "id": "c",
                "type": "reminder",
                "payload": reminder,
                "createdAt": iso(now + timedelta(seconds=1)),
            }
            request("sync", {"items": [done]}, token)
            request("sync", {"items": items}, token)
            assert not request("snapshot", token=token)["reminders"]
            assert not scheduler.list()
            request("inbox", token=token, status=403)
            values = store.effective_settings()
            model = values["chatModel" if values["llmProvider"] == "chatgpt" else "ollamaModel"]
            client = type(
                "LocalModels",
                (),
                {"catalog": [{"id": model}], "models": lambda _: [{"id": "test-provider"}]},
            )()
            self.replace(server, "model_provider", lambda _: client)
            self.replace(server, "ensure_chat", lambda: None)
            invalid = request("chat", {"question": "", "conversationId": None}, token, status=400)
            assert "question" in invalid["error"].lower()
            assert request("snapshot", token=token)["conversations"] == []
            store.patch_settings({"llmEnabled": False})
            self.replace(server, "CHAT", {"phase": "idle", "turn": 0})
            provider = Mock()
            self.replace(server, "model_provider", provider)
            sent = request(
                "chat",
                {"question": "Miko, zapamatuj si, mám rád astronomii"},
                token,
                status=202,
            )
            self.assertTrue(server.CHAT_LOCK.acquire(timeout=5))
            server.CHAT_LOCK.release()
            assert request("chat?turnId=" + sent["turnId"], token=token)["status"] == "complete"
            provider.assert_not_called()
            request("snapshot", token="not-paired", status=401)

            assert request("inbox", desktop=True)["notes"][0]["payload"]["text"] == "Offline"
            request("revoke", {"deviceId": device["deviceId"]}, desktop=True)
            request("snapshot", token=token, status=401)
        finally:
            local.shutdown()
            local.server_close()
            thread.join()
