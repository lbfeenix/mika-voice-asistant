"""Exercise correlation, MCP transport, opt-in isolation, and stale replies."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika.bridge_probe import BridgeProbe, handler_class, rpc, RESOURCE


def request(method, **params):
    return {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}


class ProbeTests(unittest.TestCase):
    def test_round_trip_rejects_duplicates_and_wrong_identifiers(self):
        probe = BridgeProbe()
        turn = probe.submit("What is six times seven?")
        with self.assertRaises(ValueError):
            probe.submit("Another question")
        with self.assertRaises(ValueError):
            probe.transition("wrong", "forwarding")
        probe.transition(turn["id"], "forwarding")
        result = rpc(
            probe,
            request("tools/call", name="mika_reply", arguments={"id": turn["id"], "text": "42"}),
        )
        self.assertFalse(result["result"].get("isError", False))
        self.assertEqual(probe.snapshot()["phase"], "answered")
        duplicate = rpc(
            probe,
            request("tools/call", name="mika_reply", arguments={"id": turn["id"], "text": "43"}),
        )
        self.assertTrue(duplicate["result"]["isError"])
        self.assertEqual(probe.snapshot()["answer"], "42")
        self.assertEqual(probe.snapshot()["answer_source"], "mcp:mika_reply")
        probe.transition(turn["id"], "delivered")
        self.assertEqual(probe.snapshot()["phase"], "delivered")

    def test_timeout_and_cancellation_prevent_late_playback(self):
        now = [0]
        probe = BridgeProbe(lambda: now[0])
        turn = probe.submit("Hello")
        probe.transition(turn["id"], "forwarding")
        now[0] = 181
        with self.assertRaises(ValueError):
            probe.transition(turn["id"], "answered", answer="Late")
        turn = probe.submit("Next")
        probe.transition(turn["id"], "cancelled")
        with self.assertRaises(ValueError):
            probe.transition(turn["id"], "forwarding")

    def test_mcp_discovery_ui_and_validation(self):
        probe = BridgeProbe()
        self.assertIn("tools", rpc(probe, request("initialize"))["result"]["capabilities"])
        tools = rpc(probe, request("tools/list"))["result"]["tools"]
        self.assertEqual(len(tools), 5)
        widget = rpc(probe, request("resources/read", uri=RESOURCE))["result"]["contents"][0]
        self.assertIn("ui/message", widget["text"])
        self.assertNotIn("<!-- WIDGET_SCRIPT -->", widget["text"])
        for arguments in ({}, {"id": 7, "text": "Hi"}, {"id": "x", "text": "Hi", "extra": True}):
            self.assertTrue(
                rpc(probe, request("tools/call", name="mika_reply", arguments=arguments))["result"][
                    "isError"
                ]
            )
        self.assertIsNone(rpc(probe, {"jsonrpc": "2.0", "method": "notifications/initialized"}))


class DirectSpeechTests(unittest.TestCase):
    def test_chatgpt_can_initiate_speech_without_a_local_question(self):
        probe = BridgeProbe()
        probe.set_enabled(True)
        result = rpc(probe, request("tools/call", name="mika_say", arguments={"text": "Hello"}))
        self.assertFalse(result["result"].get("isError", False))
        turn = probe.snapshot()
        self.assertEqual(turn["origin"], "chatgpt")
        self.assertEqual(turn["answer_source"], "mcp:mika_say")
        self.assertEqual(turn["answer"], "Hello")
        self.assertEqual(turn["phase"], "answered")

    def test_direct_speech_requires_enable_and_preserves_pending_turn(self):
        probe = BridgeProbe()
        with self.assertRaises(ValueError):
            probe.say("Hello")
        probe.set_enabled(True)
        turn = probe.submit("Pending question")
        with self.assertRaises(ValueError):
            probe.say("Must not replace the question")
        self.assertEqual(probe.snapshot()["id"], turn["id"])
        with self.assertRaises(ValueError):
            probe.say("")


class DisableTests(unittest.TestCase):
    def test_disabling_cancels_pending_reply_even_without_browser_poll(self):
        probe = BridgeProbe()
        probe.set_enabled(True)
        turn = probe.submit("Question")
        probe.transition(turn["id"], "forwarding")
        probe.set_enabled(False)
        self.assertEqual(probe.snapshot()["phase"], "cancelled")
        with self.assertRaises(ValueError):
            probe.transition(turn["id"], "answered", answer="Late reply")


class MinimalHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code, payload, kind="application/json; charset=utf-8", extra_headers=None):
        raw = json.dumps(payload).encode() if isinstance(payload, dict) else payload
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(raw)))
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(raw)

    def local_request(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.reply(403, {"error": "Invalid host"})
            return False
        return True

    def json_body(self, maximum):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= maximum:
            raise ValueError("Invalid request size")
        return json.loads(self.rfile.read(size))

    def do_GET(self):
        self.reply(200, b'<script src="/boot.js"></script>', "text/html")

    def do_POST(self):
        self.json_body(32_000)
        self.reply(200, {"normal": True})


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), handler_class(MinimalHandler, "test-token")
        )
        self.server.bridge_probe = BridgeProbe()
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def post(self, path, body, **headers):
        req = Request(
            self.url + path,
            json.dumps(body).encode(),
            {"Content-Type": "application/json", **headers},
        )
        return urlopen(req, timeout=3)

    def test_http_round_trip_and_standalone_guard(self):
        token = {"X-Local-Token": "test-token"}
        with self.post("/probe/enable", {"enabled": True}, **token):
            pass
        with self.post("/probe/submit", {"text": "Test"}, **token) as response:
            turn = json.load(response)["turn"]
        for name, arguments in (
            ("mika_claim", {"id": turn["id"]}),
            ("mika_reply", {"id": turn["id"], "text": "Reply"}),
        ):
            with self.post(
                "/probe/mcp", request("tools/call", name=name, arguments=arguments)
            ) as response:
                self.assertFalse(json.load(response)["result"].get("isError", False))
        with self.post("/probe/delivered", {"id": turn["id"]}, **token) as response:
            self.assertEqual(json.load(response)["turn"]["phase"], "delivered")
        with self.assertRaises(HTTPError) as error:
            self.post("/api/chat/send", {})
        with error.exception as response:
            self.assertEqual(response.code, 409)
            self.assertIn("experimental bridge is active", json.load(response)["error"])
        with self.post("/probe/enable", {"enabled": False}, **token):
            pass
        with self.post("/api/chat/send", {}) as response:
            self.assertTrue(json.load(response)["normal"])

    def test_origin_token_and_injection(self):
        with urlopen(self.url, timeout=3) as response:
            self.assertIn(b"/probe/mika.js", response.read())
        for path, headers in (
            ("/probe/submit", {}),
            ("/probe/mcp", {"Origin": "https://untrusted.example"}),
            ("/probe/mcp", {"Host": "untrusted.example"}),
        ):
            # Authorization is checked before reading the body. An empty POST
            # also avoids a Windows TCP reset when the server rejects headers.
            rejected = Request(self.url + path, data=b"", headers=headers, method="POST")
            with self.assertRaises(HTTPError) as error:
                urlopen(rejected, timeout=3)
            self.assertEqual(error.exception.code, 403)
            error.exception.close()


if __name__ == "__main__":
    unittest.main()
