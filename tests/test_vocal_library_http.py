"""Exercise the real library HTTP handlers without loading speech models."""

import ast
import io
import json
from pathlib import Path
import secrets
import tempfile
from types import SimpleNamespace
import unittest
from urllib.parse import parse_qs, urlencode, urlparse

from mika.vocal_library import MAX_UPLOAD_BYTES, VocalLibrary
from tests.test_vocal_library import wav

ROOT = Path(__file__).resolve().parents[1]


class VocalLibraryHTTPTests(unittest.TestCase):
    def setUp(self):
        (ROOT / "test-output").mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=ROOT / "test-output")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / "config.defaults.json").write_text(
            json.dumps(
                {
                    "settings": {"assistantGender": "masculine"},
                    "vocalReactions": {"directory": "old", "libraryDirectory": "library"},
                }
            )
        )
        tree = ast.parse((ROOT / "mika/server.py").read_text(encoding="utf-8"))
        handler = next(
            node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "Handler"
        )
        self.methods = [
            node
            for node in handler.body
            if isinstance(node, ast.FunctionDef) and node.name in ("do_GET", "do_POST")
        ]
        self.invalidations = []

    def request(self, path, body=None, raw=None, token="token", origin=None):
        namespace = {
            "resources_active": lambda: False,
            "ROOT": self.root,
            "VocalLibrary": VocalLibrary,
            "MAX_VOCAL_UPLOAD_BYTES": MAX_UPLOAD_BYTES,
            "APP_TOKEN": "token",
            "data_store": lambda: SimpleNamespace(boolean_setting=lambda key: True),
            "urlparse": urlparse,
            "parse_qs": parse_qs,
            "secrets": secrets,
            "vocal_preparation": lambda: SimpleNamespace(
                library_changed=lambda: self.invalidations.append(True)
            ),
        }
        exec(
            compile(
                ast.fix_missing_locations(ast.Module(body=self.methods, type_ignores=[])),
                "<handler>",
                "exec",
            ),
            namespace,
        )
        headers = {"X-Local-Token": token, "Content-Length": str(len(raw or b""))}
        if origin:
            headers["Origin"] = origin
        replies = []
        fake = SimpleNamespace(
            path=path,
            headers=headers,
            server=SimpleNamespace(server_port=8765),
            local_request=lambda: True,
            json_body=lambda *args: body,
            rfile=io.BytesIO(raw or b""),
            connection=SimpleNamespace(settimeout=lambda *args: None),
            reply=lambda *args: replies.append(args),
        )
        namespace["do_GET" if body is None and raw is None else "do_POST"](fake)
        return replies[0]

    def test_create_upload_preview_rename_and_delete(self):
        reply = self.request("/api/vocal-library?voice=a")
        self.assertEqual(reply[0], 200)
        group = self.request("/api/vocal-library/create", {"name": "Custom laugh"})[1]["id"]
        query = urlencode({"group": group, "name": "male laugh.wav", "gender": "masculine"})
        uploaded = self.request("/api/vocal-library/upload?" + query, raw=wav())
        self.assertEqual(uploaded[0], 200)
        identifier = uploaded[1]["id"]
        catalog = self.request("/api/vocal-library?voice=a")[1]
        self.assertTrue(catalog["clips"][0]["original"])
        original = self.request(
            "/api/vocal-library/audio?"
            + urlencode({"voice": "a", "id": identifier, "mode": "original"})
        )
        self.assertEqual(original[:3], (200, wav(), "audio/wav"))
        missing = self.request(
            "/api/vocal-library/audio?"
            + urlencode({"voice": "a", "id": identifier, "mode": "converted"})
        )
        self.assertEqual(missing[0], 400)
        self.assertEqual(
            self.request("/api/vocal-library/rename", {"id": group, "name": "Renamed"})[0], 200
        )
        self.assertEqual(self.request("/api/vocal-library?voice=a")[1]["clips"][0]["kind"], group)
        self.assertEqual(
            self.request("/api/vocal-library/delete", {"id": group, "file": identifier})[0], 200
        )
        self.assertEqual(self.request("/api/vocal-library?voice=a")[1]["clips"], [])
        self.assertGreaterEqual(len(self.invalidations), 5)

    def test_bad_tokens_and_remote_origins_do_not_mutate(self):
        for extra in ({"token": "bad"}, {"origin": "https://example.com"}):
            with self.subTest(extra=extra):
                self.assertEqual(
                    self.request("/api/vocal-library/create", {"name": "Blocked"}, **extra)[0], 403
                )
        self.assertFalse(VocalLibrary(self.root).active())
        self.assertEqual(self.invalidations, [])

    def test_invalid_upload_and_unknown_group_fail_without_new_files(self):
        group = self.request("/api/vocal-library/create", {"name": "Test"})[1]["id"]
        query = urlencode({"group": group, "name": "bad.wav", "gender": "masculine"})
        self.assertEqual(self.request("/api/vocal-library/upload?" + query, raw=b"not wav")[0], 400)
        self.assertEqual(self.request("/api/vocal-library/delete", {"id": "../outside"})[0], 400)
        self.assertEqual(list((self.root / "library/sources").iterdir()), [])


if __name__ == "__main__":
    unittest.main()
