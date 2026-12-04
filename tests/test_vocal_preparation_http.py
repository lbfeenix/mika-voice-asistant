"""The former CosyVoice preparation endpoints are unavailable in the app."""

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

    def test_old_routes_do_not_start_or_cancel_conversion(self):
        for route in ("ensure", "cancel"):
            with self.subTest(route=route):
                reply, calls = self.request(f"/api/vocal-reactions/{route}", {"voice": "local"})
                self.assertEqual(reply[0], 404)
                self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
