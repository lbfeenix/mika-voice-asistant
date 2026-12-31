import json
import ipaddress
import ssl
import tempfile
import threading
import time
import unittest
from http.client import HTTPConnection, HTTPSConnection
from unittest.mock import Mock, patch

from mika import quest, quest_relay, server


class QuestBridge(unittest.TestCase):
    def setUp(self):
        self.mika = Mock()
        self.mika.language = "cs"
        self.mika.reaction = None
        self.mika.emoji_mappings = []
        self.mika.voice = {"voice": "test"}
        self.mika.answer.return_value = ["Answer."]
        self.mika.request.return_value = b"audio"
        self.http = quest.QuestServer(("127.0.0.1", 0), quest.QuestHandler)
        self.http.context, self.fingerprint = quest.tls_context(ipaddress.ip_address("127.0.0.1"))
        self.http.authority = f"127.0.0.1:{self.http.server_port}"
        self.http.origin = "https://" + self.http.authority
        self.http.assets = {}
        self.session = self.http.session = quest.Session(self.mika)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)
        self.headers = {}

    def request(self, path, body=None, status=200):
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
        client = HTTPSConnection("127.0.0.1", self.http.server_port, timeout=5, context=context)
        try:
            client.connect()
            certificate = quest.x509.load_der_x509_certificate(
                client.sock.getpeercert(binary_form=True)
            )
            self.assertEqual(
                certificate.fingerprint(quest.hashes.SHA256()).hex(":"), self.fingerprint
            )
            client.request("GET" if body is None else "POST", path, body, self.headers)
            response = client.getresponse()
            self.assertIn("media-src 'self' blob:", response.getheader("Content-Security-Policy"))
            data = response.read()
            self.assertEqual(response.status, status, data)
            if response.getheader("Content-Type").startswith("application/json"):
                return json.loads(data)
            return data
        finally:
            client.close()

    def pair(self):
        result = self.request("/pair", self.session.code.encode())
        self.assertEqual(result["language"], "cs")
        token = result["token"]
        self.headers["Authorization"] = "Bearer " + token

    def test_only_one_headset_and_no_general_proxy(self):
        self.request("/avatar", status=401)
        self.request("/avatar/selection", status=401)
        self.request("/turn/1", bytes(9600), status=401)
        self.headers["Origin"] = "https://example.com"
        self.request("/pair", self.session.code.encode(), status=403)
        self.headers.clear()
        self.pair()
        self.request("/pair", self.session.code.encode(), status=409)
        self.request("/api/settings", status=404)
        self.request("/api/chat/send", b"{}", status=404)
        self.mika.request.assert_not_called()

    def test_live_selection_exposes_only_the_current_vrm_id(self):
        self.pair()
        for identifier in ("builtin", "custom", "builtin"):
            self.mika.request.return_value = {
                "selectedAvatar": identifier,
                "csrf": "private",
                "items": [],
            }
            self.assertEqual(self.request("/avatar/selection"), {"id": identifier})
            self.mika.request.assert_called_with("/api/avatars?selection=1")

    def test_retry_after_repeater_disconnect(self):
        self.pair()
        self.request("/turn/1", bytes(9598), status=409)
        self.request("/turn/1", bytes(9600))
        self.request("/turn/1", bytes(9600))
        for _ in range(50):
            if not self.request("/status")["busy"]:
                break
            time.sleep(0.01)
        self.mika.answer.assert_called_once_with(bytes(9600))
        self.request("/audio/0/0", status=409)
        self.request("/audio/1/1", status=409)
        for _ in range(2):
            self.assertEqual(self.request("/audio/1/0"), b"audio")
        self.mika.request.assert_called_once_with(
            "/api/speech/synthesize", {"voice": "test", "text": "Answer."}
        )

    def test_only_assigned_animations_are_available_to_the_paired_headset(self):
        self.request("/animations", status=401)
        self.request("/animation/clip", status=401)
        self.pair()
        self.mika.animation_settings.return_value = {
            "motions": [{"id": "clip"}, {"id": "system-bow"}]
        }
        self.request("/animations")
        self.request("/animation/unassigned", status=409)
        self.request("/animation/system-bow", status=409)
        self.request("/animation/clip?path=private", status=404)
        self.mika.request.assert_not_called()
        self.mika.request.return_value = b"clip"
        self.assertEqual(self.request("/animation/clip"), b"clip")
        self.mika.request.assert_called_once_with("/api/animations/file?id=clip")

    def test_room_delivers_only_the_claimed_speech_and_returns_receipt(self):
        relay = quest_relay.QuestRelay()
        identifier = "a" * 32
        self.request("/room", b"{}", status=401)
        self.pair()

        def request(path, data):
            if path == "/api/quest/link":
                self.assertEqual(data["role"], "headset")
                return relay.headset(data["key"], data)
            self.assertEqual(path, "/api/speech/synthesize")
            self.assertEqual(data["text"], "Meeting")
            return b"speech"

        self.mika.request.side_effect = request
        self.mika.activity_packet.side_effect = quest.Mika(0).activity_packet
        self.request("/room", b'{"ready":true}')
        room = relay.desktop({"page": "pc"})
        event = {"id": identifier, "kind": "reminder", "text": "Meeting"}
        self.assertTrue(
            relay.desktop({"page": "pc", "room": room["id"], "enqueue": event})["accepted"]
        )
        packet = self.request("/room", b"{}")["event"]
        self.assertTrue(packet["speech"])
        self.assertNotIn("text", packet)
        self.assertEqual(self.request("/event-audio/" + identifier), b"speech")
        self.assertEqual(self.request("/event-audio/" + identifier), b"speech")
        result = {"id": identifier, "played": True}
        self.request("/room", json.dumps({"result": result}).encode())
        self.assertEqual(relay.desktop({"page": "pc"})["results"], {identifier: True})
        self.request("/event-audio/" + identifier, status=409)

    def test_speech_uses_clean_text_and_returns_face_cues(self):
        self.mika.emoji_mappings = [
            {"enabled": True, "tokens": ["😉"], "emotion": "wink", "animation": "system-nod"}
        ]
        self.mika.answer.return_value = ["Hello 😉", "😉"]
        self.session.process(bytes(9600))
        result = self.session.status()
        self.assertEqual(result["error"], "")
        self.assertEqual(result["cues"][0][0]["emotion"], "wink")
        self.assertEqual(result["cues"][1][0]["animation"], "system-nod")
        self.assertEqual(self.session.speech(0, 0), b"audio")
        self.assertTrue(self.session.speech(0, 1).startswith(b"RIFF"))
        self.mika.request.assert_called_once_with(
            "/api/speech/synthesize", {"voice": "test", "text": "Hello"}
        )

    def test_pairing_attempt_limit(self):
        for _ in range(5):
            self.request("/pair", b"wrong", status=409)
        self.request("/pair", self.session.code.encode(), status=409)


class QuestConversation(unittest.TestCase):
    def test_pc_api_and_spoken_reply(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(server, "DATA", server.Store(directory)))
        auth = Mock()
        auth.catalog = [{"id": "test-model", "name": "Test"}]
        auth.models.return_value = auth.catalog
        auth.public_status.return_value = {
            "connected": True,
            "plan_enabled": True,
            "pending": False,
        }
        auth.answer.return_value = ("Spoken answer.", None)
        self.enterContext(patch.object(server, "AUTH", auth))
        self.enterContext(patch.dict(server.CHAT, {}))
        self.enterContext(patch.dict(server.STATE, {}))
        server.reset_chat()

        def recognize(data, *args, **kwargs):
            self.assertAlmostEqual(server.validate_wav(data), 0.5)
            server.update(phase="done", result={"text": transcript})
            server.JOB_LOCK.release()

        self.enterContext(patch.object(server, "transcribe", recognize))
        http = self.enterContext(server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler))
        threading.Thread(target=http.serve_forever, daemon=True).start()
        self.addCleanup(http.shutdown)
        mika = quest.Mika(http.server_port)
        mika.configure()
        settings = mika.animation_settings()
        self.assertEqual(settings["enabled"], False)
        self.assertTrue(settings["idle"])
        self.assertTrue(
            {"idle", "thinking", "speaking", "question-input-completed", "music-dance"}
            <= settings["events"].keys()
        )
        self.assertGreater(settings["dance"]["intensity"], 0)
        with patch.object(server, "QUEST_RELAY", quest_relay.QuestRelay()):
            session = quest.Session(mika)
            session.room({"ready": True, "source": "pc"})
            room = mika.request("/api/quest/link", {"page": "pc"})
            self.assertTrue(room["active"])
            self.assertEqual(room["source"], "pc")
            for part in ("highFive", "headStroke", "face"):
                session.room({"ready": True, "interaction": part})
                self.assertEqual(
                    mika.request("/api/quest/link", {"page": "pc"})["interaction"], part
                )
                self.assertIsNone(mika.request("/api/quest/link", {"page": "pc"})["interaction"])
            for part in ("any", "outside", "unknown", {"event": "stop"}):
                with self.assertRaises(quest.QuestError):
                    session.room({"ready": True, "interaction": part})
            for name in ("person-present", "person-absent", "reminder-fired"):
                kind = "camera" if name.startswith("person-") else "reminder"
                event = {
                    "id": "b" * 32,
                    "kind": kind,
                    "event": name,
                    "definition": settings["events"][name]["id"],
                    "lines": ["Hello"],
                }
                receipt = mika.request(
                    "/api/quest/link", {"page": "pc", "room": room["id"], "enqueue": event}
                )
                self.assertTrue(receipt["accepted"])
                packet = session.room({"ready": True})["event"]
                self.assertEqual(packet["reaction"]["id"], event["definition"])
                self.assertTrue(packet["speech"])
                session.room({"result": {"id": event["id"], "played": True}})
            session.room({"leave": True})
            self.assertFalse(mika.request("/api/quest/link", {"page": "pc"})["active"])
        config = mika.request("/api/settings")
        config["values"].update(
            {
                "avatarIdle": False,
                "avatarRandomIdle": True,
                "avatarIdleMin": 15,
                "avatarIdleMax": 30,
                "emojiMappings": [],
            }
        )
        idle = next(event for event in config["eventDefinitions"] if event["event"] == "idle")
        idle["animations"] = ["clip", "system-bow"]
        idle["selection"] = "sequence"
        idle["cooldown"] = 60
        library = {"items": [{"id": "clip", "rules": {"repeatCount": 2, "description": "Hidden"}}]}
        with patch.object(mika, "request", side_effect=[config, library]):
            settings = mika.animation_settings()
        self.assertFalse(settings["idle"])
        self.assertTrue(settings["enabled"])
        self.assertEqual((settings["min"], settings["max"]), (15, 30))
        self.assertEqual(
            settings["events"]["idle"],
            {
                "id": idle["id"],
                "animations": ["clip", "system-bow"],
                "selection": "sequence",
                "cooldown": 60,
            },
        )
        self.assertEqual(settings["motions"][0], {"id": "clip", "rules": {"repeatCount": 2}})
        transcript = "Miko, ukloň se."
        self.assertTrue(mika.answer(bytes(16000)))
        self.assertEqual(mika.reaction["motions"][0]["id"], "system-bow")
        self.assertEqual(mika.answer(bytes(16000)), [])
        self.assertEqual(mika.reaction["motions"][0]["id"], "system-bow")
        transcript = "Ukloň se."
        with self.assertRaises(quest.QuestError):
            mika.answer(bytes(16000))
        auth.answer.assert_not_called()
        transcript = "Ahoj Miko!"
        mika.answer(bytes(16000))
        transcript = "Ukloň se."
        mika.answer(bytes(16000))
        self.assertEqual(mika.reaction["motions"][0]["id"], "system-bow")
        transcript = "Konec Miko."
        mika.answer(bytes(16000))
        transcript = "Ukloň se."
        with self.assertRaises(quest.QuestError):
            mika.answer(bytes(16000))
        auth.answer.assert_not_called()
        transcript = "Ahoj Miko!"
        mika.answer(bytes(16000))
        with self.assertRaises(quest.QuestError):
            mika.route("Ukloň se.", mika.deadline + 3)
        config = mika.request("/api/settings")
        values = config["values"]
        language = config["defaults"]["communicationLanguage"]
        values["languageProfiles"] = {language: {"assistantAddress": "Alex"}}
        bow = next(
            item for item in config["eventDefinitions"] if "system-bow" in item["animations"]
        )
        bow["phrases"][language] = ["Hluboká úklona"]
        with patch.object(mika, "request", return_value=config):
            with self.assertRaises(quest.QuestError):
                mika.route("Miko, hluboká úklona.", mika.deadline + 1)
            self.assertIsNone(mika.route("Alex, hluboká úklona.", mika.deadline + 1))
            self.assertEqual(mika.reaction["motions"][0]["id"], "system-bow")
            bow["enabled"] = False
            self.assertEqual(
                mika.route("Alex, hluboká úklona.", mika.deadline + 1)["question"],
                "hluboká úklona.",
            )
            values.update(
                {"llmProvider": "ollama", "ollamaModel": "local-model", "webSearch": True}
            )
            request = mika.route("Alex, jaké je dnes počasí?", mika.deadline + 1)
            self.assertEqual(request["provider"], "ollama")
            self.assertEqual(request["model"], "local-model")
            self.assertFalse(request["web_search"])
            self.assertEqual(request["local_event_ids"], [])
            values.update({"llmProvider": "chatgpt", "chatModel": ""})
            self.assertEqual(mika.route("Alex, test.", mika.deadline + 1)["model"], "")
        mika.deadline = 0
        transcript = "Miko, jaké je dnes počasí?"
        self.assertTrue(mika.avatar().startswith(b"glTF"))
        store = server.data_store()
        store.patch_settings(
            {
                "staticLocation": "Brno",
                "webSearch": True,
                "localCommandsLLM": True,
                "developmentProjectPath": directory,
                "googleAgendaSources": {
                    "connectionId": "a" * 32,
                    "calendarIds": ["selected"],
                    "taskListIds": [],
                },
            }
        )
        home = Mock()
        catalog = [{"type": "namespace", "name": "home_assistant", "tools": []}]
        connection = Mock()
        connection.acquire.return_value = {"client": home, "tools": catalog}
        with (
            patch.object(server, "home_connection_settings", return_value={"enabled": True}),
            patch.object(server, "HOME_CONNECTION", connection),
        ):
            self.assertEqual(mika.answer(bytes(16000)), ["Spoken answer."])
        auth.answer.assert_called_once()
        options = auth.answer.call_args.kwargs
        self.assertIs(options["home_client"], home)
        self.assertIs(options["home_tools"], catalog)
        self.assertIn("mcp_tools", options)
        self.assertIn("create_reminder", options["local_tools"].names)
        self.assertIn("save_memory", options["local_tools"].names)
        self.assertNotIn("draft_development_task", options["local_tools"].names)
        self.assertNotIn("run_local_event", options["local_tools"].names)
        clock = options["client_clock"]
        self.assertIn("local", clock)
        self.assertIn("offset_minutes", clock)
        self.assertEqual(options["location"]["mode"], "static")
        self.assertEqual(options["location"]["text"], "Brno")
        self.assertEqual(options["location"].get("timezone", ""), clock["timezone"])
        self.assertTrue(options["web_search"])

        store.patch_settings({"staticLocation": "", "webSearch": False})
        self.assertEqual(mika.answer(bytes(16000)), ["Spoken answer."])
        options = auth.answer.call_args.kwargs
        self.assertIsNone(options.get("location"))
        self.assertFalse(options.get("web_search", False))
        with patch.object(
            server.SPEECH,
            "synthesize",
            return_value=(
                quest.write_pcm(bytes(16000)),
                {"synthesis_seconds": 0.1, "load_seconds": 0, "audio_seconds": 0.5},
            ),
        ) as synthesize:
            output = mika.request(
                "/api/speech/synthesize", {**mika.voice, "text": "Spoken answer."}
            )
            self.assertEqual(server.validate_wav(output), 0.5)
            self.assertEqual(synthesize.call_args.args[1], mika.voice["voice"])
        self.assertEqual(auth.answer.call_count, 2)

    def test_accept_only_the_current_conversation_or_its_automatic_successor(self):
        mika = quest.Mika(0)
        mika.request = Mock(
            side_effect=[
                {"phase": "idle", "conversation_id": "original"},
                {"turn": 1},
                {"phase": "idle", "conversation_id": "original"},
                {"turn": 2},
            ]
        )
        answer = {
            "conversation_id": "new",
            "automatic_conversation_from": "original",
            "history": [{"role": "assistant", "content": "Answer."}],
        }
        mika.wait = Mock(side_effect=[answer, {**answer, "automatic_conversation_from": None}])
        self.assertEqual(mika.chat({"question": "Hello"}), ["Answer."])
        with self.assertRaises(quest.QuestError):
            mika.chat({"question": "Hello"})

    def test_reminder_uses_its_own_confirmation_instead_of_the_previous_answer(self):
        mika = quest.Mika(0)
        mika.request = Mock(side_effect=[{"phase": "idle", "conversation_id": "chat"}, {"turn": 7}])
        mika.wait = Mock(
            return_value={
                "conversation_id": "chat",
                "reaction": {"event": "reminder-created", "text": "Reminder saved."},
                "history": [{"role": "assistant", "content": "Previous answer."}],
            }
        )
        self.assertEqual(mika.chat({"question": "Remind me at noon."}), ["Reminder saved."])
        self.assertFalse(mika.request.call_args.args[1]["browser_actions"])
        mika.request.side_effect = [{"phase": "idle", "conversation_id": "chat"}, {"turn": 8}]
        mika.wait.return_value["reaction"]["text"] = ""
        self.assertEqual(mika.chat({"question": "Cancel the reminder."}), [])

    def test_another_turn_cannot_supply_the_answer(self):
        mika = quest.Mika(0)
        mika.request = Mock(return_value={"turn": 5, "phase": "done"})
        with self.assertRaises(quest.QuestError):
            mika.wait("/api/chat/status", "turn", 4)
