import json
import struct
import time
import ssl
import tempfile
import threading
import unittest
from http.client import HTTPConnection, HTTPSConnection
from pathlib import Path
from unittest.mock import patch, Mock

from mika import quest, quest_service, server


class HeadsetServiceTests(unittest.TestCase):
    def setUp(self):
        directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(server, "DATA", server.Store(directory)))
        self.service = quest_service.QuestService(directory / "quest")
        self.enterContext(patch.object(server, "QUEST_SERVICE", self.service))
        self.enterContext(patch.object(quest_service, "addresses", return_value=["127.0.0.1"]))
        self.enterContext(patch.object(quest_service, "load_assets", return_value={}))
        self.enterContext(
            patch.object(
                quest_service,
                "QuestServer",
                side_effect=lambda address, handler: quest.QuestServer((address[0], 0), handler),
            )
        )
        self.http = self.enterContext(server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler))
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.shutdown)
        self.addCleanup(self.service.close)
        self.port = self.http.server_port
        self.enterContext(patch.object(server, "QUEST_RELAY", server.QuestRelay()))

    def post(self, path, payload):
        client = HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            client.request(
                "POST",
                "/api/quest/" + path,
                json.dumps(payload),
                {"Content-Type": "application/json", "X-Local-Token": server.APP_TOKEN},
            )
            response = client.getresponse()
            result = json.loads(response.read())
            self.assertEqual(response.status, 200, result)
            return result
        finally:
            client.close()

    def test_remember_restart_forget(self):
        self.assertFalse(self.post("settings", {"action": "status"}).get("url"))
        state = self.post("settings", {"action": "enable", "address": "127.0.0.1"})
        self.assertIn("url", state, state)
        token = self.service.server.session.pair(state["code"].encode())
        self.service.close()
        self.service.start(self.port)
        restored = self.post("settings", {"action": "status"})
        self.assertTrue(restored["paired"])
        self.assertEqual(restored["code"], "")
        self.assertEqual(self.service.server.session.token, token)
        self.assertEqual(restored["fingerprint"], state["fingerprint"])
        self.assertNotIn(token, json.dumps(restored))
        with self.assertRaises(quest.QuestError):
            self.service.server.session.pair(state["code"].encode())
        self.post("settings", {"action": "forget"})
        self.service.start(self.port)
        self.assertIsNone(self.service.server)
        self.assertFalse(self.service.record.exists())

    def test_paired_https_endpoint_and_options(self):
        state = self.post("settings", {"action": "enable", "address": "127.0.0.1"})
        session = self.service.server.session
        token = session.pair(state["code"].encode())

        def connect(auth):
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            context.load_verify_locations(cafile=str(self.service.directory / "127.0.0.1.pem"))
            connection = HTTPSConnection(
                "127.0.0.1", self.service.server.server_port, context=context, timeout=5
            )
            try:
                connection.request(
                    "POST",
                    "/connect",
                    json.dumps({"client": "a" * 36}),
                    headers={"Authorization": "Bearer " + auth},
                )
                response = connection.getresponse()
                return response.status, json.loads(response.read())
            finally:
                connection.close()

        self.assertEqual(connect("unknown")[0], 401)
        self.assertEqual(connect(token)[0], 200)
        for speakers, mic in ((False, True), (True, False), (False, False), (True, True)):
            store = server.data_store()
            store.patch_settings({"vrSpeakers": speakers, "vrMicrophone": mic})
            self.post("link", {"page": "desktop", "audio": {}})
            status, options = connect(token)
            self.assertEqual(status, 200)
            self.assertEqual(options["speakers"], speakers)
            self.assertFalse(options["direct"])
            self.assertEqual(options["microphone"], mic)
            self.assertNotIn("token", options)
            self.assertNotIn("code", options)

    def test_direct_pcm_requires_pairing_a_live_client_and_speaker_consent(self):
        state = self.post("settings", {"action": "enable", "address": "127.0.0.1"})
        session = self.service.server.session
        token = session.pair(state["code"].encode())
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        context.load_verify_locations(cafile=str(self.service.directory / "127.0.0.1.pem"))
        client = "a" * 36

        def listen(epoch, auth=token, owner=client, trace=False):
            connection = HTTPSConnection(
                "127.0.0.1", self.service.server.server_port, context=context, timeout=5
            )
            try:
                connection.request(
                    "GET",
                    "/speakers",
                    headers={
                        "Authorization": "Bearer " + auth,
                        "X-Quest-Client": owner,
                        "X-Quest-Epoch": epoch,
                        "X-Quest-Trace": "1" if trace else "0",
                    },
                )
                response = connection.getresponse()
                return response.status, response.read()
            finally:
                connection.close()

        hello = {"client": client, "direct": True}
        self.service.headset(session, hello)
        options = {"vrSpeakers": False, "vrMicrophone": True}
        self.service.desktop("desktop", {}, options)
        self.assertEqual(listen(self.service.epoch)[0], 409)
        options["vrSpeakers"] = True
        self.service.desktop("desktop", {}, options)
        info = self.service.headset(session, hello)
        epoch = info["epoch"]
        self.assertTrue(info["direct"])
        options.update(vrAudioReserveMs=140, vrAudioLimitMs=190)
        self.service.desktop("desktop", {}, options)
        updated = self.service.headset(session, hello)
        self.assertEqual(updated["epoch"], epoch)
        self.assertEqual(updated["reserveMs"], 140)
        self.assertEqual(updated["limitMs"], 190)
        self.assertEqual(listen(epoch, auth="wrong")[0], 401)
        self.assertEqual(listen(epoch, owner="b" * 36)[0], 409)
        self.assertEqual(listen("old")[0], 409)
        stats = {"interruptions": 1, "overflows": 0, "gap": 73, "reserve": 160, "incoming": 1000}
        self.service.headset(session, dict(hello, epoch=epoch, playback=stats))
        desktop = self.service.desktop("desktop", {}, options)
        self.assertEqual(desktop["playback"], stats)
        self.assertFalse(desktop["speakers"])
        self.assertTrue(desktop["direct"])
        self.assertTrue(desktop["microphone"])
        capture = Mock(rate=48000, channels=2, device_id="39")
        # Simulate a blocked TLS writer. The callback keeps producing 10 ms packets
        # while the headset is waiting for the next 960 ms delivery.
        packets = [bytes([index]) * 3840 for index in range(96)]
        capture.active.side_effect = [True] * len(packets) + [False]

        def open_output(device_id, receive, on_error, *, pcm, timed=False):
            self.assertTrue(pcm)
            for packet in packets:
                receive(packet)
            return capture

        with patch.object(quest_service.WindowsLoopback, "open", side_effect=open_output):
            self.assertEqual(listen(epoch), (200, b"".join(packets)))
        capture.close.assert_called_once()
        self.service.trace_directory = self.service.directory.parent / "logs"
        capture.active.side_effect = [True] * 200 + [False]

        def overflow(device_id, receive, on_error, *, pcm, timed):
            self.assertTrue(timed)
            report = dict.fromkeys(
                (
                    "report",
                    "rate",
                    "frame",
                    "received",
                    "consumed",
                    "speedPpm",
                    "targetPpm",
                    "interruptions",
                    "overflows",
                    "minimum",
                    "underrunFrame",
                    "lastPacket",
                ),
                0,
            )
            report.update(
                stream=self.service.listener.id, arrivals=[[2, 20000, 480]], skippedFrames=960
            )
            self.service.headset(
                session,
                dict(hello, epoch=epoch, playback=stats, measurements=[{}, report]),
            )
            for index in range(201):
                receive(packets[0], time.perf_counter_ns(), 2 if index == 1 else 0)
            return capture

        with patch.object(quest_service.WindowsLoopback, "open", side_effect=overflow):
            status, body = listen(epoch, trace=True)
        self.assertEqual(status, 200)
        self.assertEqual(struct.unpack_from("<II", body), (2, 480))
        self.assertEqual(body[8:3848], packets[0])
        self.assertEqual(len(body), 200 * 3848)
        path = self.service.trace_directory / "quest-audio.jsonl"
        for _ in range(100):
            if path.exists() and '"captured"' in path.read_text():
                break
            time.sleep(0.01)
        records = [json.loads(line) for line in path.read_text().splitlines()]
        playback = [record for record in records if "quest" in record]
        self.assertEqual(len(playback), 1)
        self.assertEqual(playback[0]["arrivals"], [[2, 20000, 480]])
        self.assertEqual(playback[0]["quest"]["skippedFrames"], 960)
        blocks = [row for record in records for row in record.get("pc", [])]
        self.assertEqual(blocks[0][3], 2)
        self.assertEqual(records[-1]["dropped"], 1)
        self.assertEqual(records[-1]["captured"], 201)
        self.service.desktop("desktop", {}, dict(options, vrSpeakers=False))
        self.assertEqual(listen(epoch)[0], 409)

    def test_tls_timeout_closes_capture_and_keeps_failed_write_out_of_delivery_stats(self):
        capture = Mock(rate=48000, channels=2, device_id="39")
        capture.active.return_value = True
        handler = Mock()
        handler.wfile.write.side_effect = TimeoutError()
        trace = Mock(start=time.perf_counter_ns())

        def open_output(device_id, receive, on_error, *, pcm, timed):
            self.assertTrue(pcm and timed)
            receive(bytes(3840), time.perf_counter_ns(), 0)
            return capture

        with patch.object(self.service.loopback, "open", side_effect=open_output):
            stream = self.service.pcm(lambda: True, trace)
            quest_service.send_stream(handler, stream, self.fail, trace)
        capture.close.assert_called_once()
        handler.wfile.write.assert_called_once()
        records = [item.kwargs for item in trace.record.call_args_list]
        self.assertEqual(records[1]["failedWrite"], 1)
        self.assertGreaterEqual(records[1]["writeUs"], 0)
        self.assertEqual(records[-1]["pc"], [])
        self.assertEqual(records[-1]["captured"], 1)

    def test_sender_needs_live_owner_and_speaker_consent(self):
        self.post("settings", {"action": "enable", "address": "127.0.0.1"})
        session = self.service.server.session
        session.pair(session.code.encode())

        def connect(**data):
            return self.service.headset(session, {"client": "a" * 36, **data})

        connect()
        desktop = {"page": "desktop", "audio": {}}
        defaults = self.post("link", desktop)["audio"]
        self.assertFalse(defaults["speakers"])
        self.assertFalse(defaults["microphone"])
        options = {"vrSpeakers": True, "vrMicrophone": True}
        self.service.desktop("desktop", {}, options)
        offer = {"id": "one", "sdp": "test"}
        answer = {"id": "one", "sdp": "answer"}
        connect(offer=offer)
        self.assertEqual(
            self.service.desktop("desktop", {"answer": answer}, options)["offer"], offer
        )
        self.assertFalse(self.service.allowed("desktop"))
        self.assertEqual(connect(offer=offer, connected=True)["answer"], answer)
        self.assertTrue(self.service.allowed("desktop"))
        # Only the owning desktop can open the local float stream.
        capture = Mock(rate=48000, channels=2, device_id="39")
        capture.active.side_effect = [True, False]

        def open_output(device_id, receive, on_error, *, pcm, timed=False):
            self.assertTrue(pcm)
            self.assertEqual(device_id, "")
            receive(bytes(3840))
            return capture

        with patch.object(quest_service.WindowsLoopback, "open", side_effect=open_output):
            client = HTTPConnection("127.0.0.1", self.port, timeout=5)
            self.addCleanup(client.close)
            client.request(
                "POST",
                "/api/quest/pcm",
                headers={"X-Local-Token": server.APP_TOKEN, "X-Quest-Page": "desktop"},
            )
            response = client.getresponse()
            self.assertEqual(response.status, 200)
            self.assertEqual(response.getheader("X-Sample-Rate"), "48000")
            self.assertEqual(response.getheader("X-Output-Id"), "39")
            self.assertEqual(response.getheader("X-Channels"), "2")
            self.assertEqual(response.read(), bytes(3840))
            capture.close.assert_called_once()
        self.assertFalse(self.service.allowed("other"))
        # Expired leases immediately prevent a new stream even when the setting stays on.
        with patch.object(quest_service.time, "monotonic", return_value=self.service.last_seen + 1):
            self.assertFalse(self.service.allowed("desktop"))
        self.service.desktop("desktop", {}, dict(options, vrSpeakers=False))
        self.assertFalse(self.service.allowed("desktop"))
        self.assertTrue(connect()["microphone"])
        self.service.last_seen = 0
        self.assertIsNone(self.service.desktop("desktop", {}, options))
        self.assertFalse(self.service.allowed("desktop"))
