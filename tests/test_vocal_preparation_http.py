"""Preparation routes enforce local request protection and forward job identity."""

import ast
from pathlib import Path
import secrets
from types import SimpleNamespace
import unittest
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]


class PreparationHTTPTests(unittest.TestCase):
    def request(self, route, body, *, token="token", origin=None):
        tree = ast.parse((ROOT / "mika/server.py").read_text(encoding="utf-8"))
        handler = next(
            node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "Handler"
        )
        method = next(
            node
            for node in handler.body
            if isinstance(node, ast.FunctionDef) and node.name == "do_POST"
        )
        calls = []
        replies = []
        manager = SimpleNamespace(
            ensure=lambda *args: calls.append(("ensure", args)) or {"phase": "queued"},
            cancel=lambda *args: calls.append(("cancel", args)) or {"phase": "cancelled"},
        )
        namespace = {
            "resources_active": lambda: False,
            "urlparse": urlparse,
            "secrets": secrets,
            "APP_TOKEN": "token",
            "vocal_preparation": lambda: manager,
        }
        exec(
            compile(
                ast.fix_missing_locations(ast.Module(body=[method], type_ignores=[])),
                "<handler>",
                "exec",
            ),
            namespace,
        )
        headers = {"X-Local-Token": token}
        if origin:
            headers["Origin"] = origin
        fake = SimpleNamespace(
            path=route,
            headers=headers,
            server=SimpleNamespace(server_port=8765),
            local_request=lambda: True,
            json_body=lambda *args: body,
            reply=lambda *args: replies.append(args),
        )
        namespace["do_POST"](fake)
        return replies[0], calls

    def test_start_preserves_voice_speed_and_selection_revision(self):
        reply, calls = self.request(
            "/api/vocal-reactions/ensure",
            {"voice": "voice-a", "speed": 1.15, "retry": True, "client": "tab", "selection": 4},
        )
        self.assertEqual(reply[0], 200)
        self.assertEqual(calls, [("ensure", ("voice-a", 1.15, True, "tab", 4))])

    def test_cancel_includes_job_revision(self):
        reply, calls = self.request(
            "/api/vocal-reactions/cancel", {"voice": "voice-a", "revision": 3}
        )
        self.assertEqual(reply[0], 200)
        self.assertEqual(calls, [("cancel", ("voice-a", 3))])

    def test_bad_token_or_remote_origin_starts_nothing(self):
        for extra in ({"token": "wrong"}, {"origin": "https://example.com"}):
            with self.subTest(extra=extra):
                reply, calls = self.request(
                    "/api/vocal-reactions/ensure", {"voice": "voice-a"}, **extra
                )
                self.assertEqual(reply[0], 403)
                self.assertEqual(calls, [])

    def test_invalid_retry_is_rejected(self):
        reply, calls = self.request(
            "/api/vocal-reactions/ensure", {"voice": "voice-a", "retry": "yes"}
        )
        self.assertEqual(reply[0], 400)
        self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
