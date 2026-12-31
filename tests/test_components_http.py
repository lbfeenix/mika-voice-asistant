"""Component routes reject remote origins, missing tokens and invalid operations."""

import ast
from pathlib import Path
import secrets
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
from urllib.parse import parse_qs, urlparse

from mika.components import ComponentBusy

ROOT = Path(__file__).resolve().parents[1]


class ComponentHTTPTests(unittest.TestCase):
    def request(self, body=None, *, token="token", origin=None, error=None):
        tree = ast.parse((ROOT / "mika/server.py").read_text(encoding="utf-8"))
        handler = next(
            node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "Handler"
        )
        methods = [
            node
            for node in handler.body
            if isinstance(node, ast.FunctionDef)
            and node.name in ("do_GET", "do_POST", "_handle_post")
        ]
        manager = Mock()
        manager.start.return_value = {"operation": {"phase": "queued"}}
        manager.start.side_effect = error
        manager.catalog.return_value = {"components": []}
        namespace = {
            "urlparse": urlparse,
            "parse_qs": parse_qs,
            "secrets": secrets,
            "APP_TOKEN": "token",
            "component_manager": lambda: manager,
            "ComponentBusy": ComponentBusy,
        }
        exec(
            compile(
                ast.fix_missing_locations(ast.Module(body=methods, type_ignores=[])),
                "<handler>",
                "exec",
            ),
            namespace,
        )
        replies = []
        headers = {"X-Local-Token": token}
        if origin:
            headers["Origin"] = origin
        fake = SimpleNamespace(
            path="/api/components?refresh=1",
            headers=headers,
            server=SimpleNamespace(server_port=8765),
            local_request=lambda: True,
            json_body=lambda *args: body,
            reply=lambda *args: replies.append(args),
        )
        fake._handle_post = namespace["_handle_post"].__get__(fake)
        namespace["do_POST" if body is not None else "do_GET"](fake)
        return replies[0], manager

    def test_status_and_refresh_are_read_only(self):
        reply, manager = self.request()
        self.assertEqual(reply, (200, {"components": []}))
        manager.catalog.assert_called_once_with(refresh=True)
        manager.start.assert_not_called()

    def test_install_and_uninstall_are_accepted(self):
        for action in ("install", "uninstall"):
            reply, manager = self.request({"component": "stt", "action": action})
            self.assertEqual(reply[0], 202)
            manager.start.assert_called_once_with("stt", action)

    def test_invalid_requests_start_nothing(self):
        for extra in ({"token": "wrong"}, {"origin": "https://example.com"}):
            reply, manager = self.request({"component": "stt", "action": "install"}, **extra)
            self.assertEqual(reply[0], 403)
            manager.start.assert_not_called()
        reply, manager = self.request({"component": "stt"})
        self.assertEqual(reply[0], 400)
        manager.start.assert_not_called()

    def test_busy_conflicts_and_install_errors_are_reported(self):
        for error, status in (
            (ComponentBusy("busy"), 409),
            (ValueError("invalid"), 400),
            (OSError("disk"), 500),
        ):
            reply, _ = self.request({"component": "stt", "action": "install"}, error=error)
            self.assertEqual(reply[0], status)


if __name__ == "__main__":
    unittest.main()
