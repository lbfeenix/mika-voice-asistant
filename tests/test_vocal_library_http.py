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

from mika.vocal_generation import generation_error, reaction_model
from mika.vocal_library import VocalLibrary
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
            if isinstance(node, ast.FunctionDef)
            and node.name in ("do_GET", "do_POST", "_handle_post")
        ]
        self.generation_failure = None
        self.voice = "elevenlabs:cs:fixture"
        self.model = "eleven_v4"
        self.provider = SimpleNamespace(configured=lambda: True, synthesize=self.synthesize)

    def synthesize(self, text, voice, speed, *, model):
        self.assertEqual((voice, model), (self.voice, self.model))
        if self.generation_failure:
            raise ValueError(self.generation_failure)
        return wav()

    def test_multiple_variants_use_expressive_fallback_and_survive_a_failed_replacement(self):
        group = self.request("/api/vocal-library/create", {"name": "Thinking"})[1]["id"]
        model = "eleven_flash_v2_5"
        body = {
            "id": group,
            "prompt": "Hmm…\n[thoughtful] Hmm… hmm…",
            "voice": self.voice,
            "model": model,
        }
        self.assertEqual(self.request("/api/vocal-library/generate", body)[0], 200)
        query = urlencode({"voice": self.voice, "model": model})
        catalog = self.request("/api/vocal-library?" + query)[1]
        self.assertEqual(catalog["generationModel"], self.model)
        self.assertEqual(catalog["generationError"], "")
        files = catalog["groups"][0]["files"]
        self.assertEqual([x["generated"]["prompt"] for x in files], body["prompt"].splitlines())
        self.assertTrue(all(not clip["outdated"] for clip in files))
        self.assertEqual(len({clip["id"] for clip in catalog["clips"]}), 2)

        original_synthesize = self.provider.synthesize

        def fail_second(text, voice, speed, *, model):
            if text == "Second variant":
                raise ValueError("ElevenLabs credits are exhausted.")
            return original_synthesize(text, voice, speed, model=model)

        self.provider.synthesize = fail_second
        body["prompt"] = "First variant\nSecond variant"
        self.assertEqual(self.request("/api/vocal-library/generate", body)[0], 400)
        self.assertEqual(
            self.request("/api/vocal-library?" + query)[1]["groups"][0]["files"], files
        )

    def request(self, path, body=None, raw=None, token="token", origin=None):
        namespace = {
            "resources_active": lambda: False,
            "ROOT": self.root,
            "VocalLibrary": VocalLibrary,
            "generation_error": generation_error,
            "reaction_model": reaction_model,
            "ELEVENLABS": self.provider,
            "APP_TOKEN": "token",
            "data_store": lambda: SimpleNamespace(boolean_setting=lambda key: True),
            "urlparse": urlparse,
            "parse_qs": parse_qs,
            "secrets": secrets,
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
        fake._handle_post = namespace["_handle_post"].__get__(fake)
        namespace["do_GET" if body is None and raw is None else "do_POST"](fake)
        return replies[0]

    def test_generate_replace_play_without_a_cloud_voice_and_delete(self):
        reply = self.request("/api/vocal-library?voice=a")
        self.assertEqual(reply[0], 200)
        self.assertIn("Select an ElevenLabs voice", reply[1]["generationError"])
        group = self.request("/api/vocal-library/create", {"name": "Thinking"})[1]["id"]
        body = {
            "id": group,
            "prompt": "[thoughtful] Hmm…",
            "voice": self.voice,
            "model": self.model,
        }
        generated = self.request("/api/vocal-library/generate", body)
        self.assertEqual(generated[0], 200)
        identifier = generated[1]["id"]
        current = self.request(
            "/api/vocal-library?" + urlencode({"voice": self.voice, "model": self.model})
        )[1]
        self.assertFalse(current["groups"][0]["files"][0]["outdated"])
        self.assertEqual(current["groups"][0]["files"][0]["generated"]["prompt"], body["prompt"])
        catalog = self.request("/api/vocal-library?voice=local")[1]
        self.assertTrue(catalog["groups"][0]["files"][0]["outdated"])
        self.assertEqual(catalog["clips"][0]["kind"], group)
        preview = self.request(
            "/api/vocal-library/audio?" + urlencode({"voice": "local", "id": identifier})
        )
        self.assertEqual(preview[:3], (200, wav(), "audio/wav"))
        self.generation_failure = "ElevenLabs credits are exhausted."
        self.assertEqual(self.request("/api/vocal-library/generate", body)[0], 400)
        self.assertEqual(self.request("/api/vocal-library")[1]["clips"][0]["id"], identifier)
        self.generation_failure = None
        self.assertEqual(self.request("/api/vocal-library/generate", body)[0], 200)
        self.assertNotEqual(self.request("/api/vocal-library")[1]["clips"][0]["id"], identifier)
        self.assertEqual(len(list((self.root / "library/sources").iterdir())), 1)
        self.assertEqual(self.request("/api/vocal-library/delete", {"id": group})[0], 200)
        self.assertEqual(self.request("/api/vocal-library")[1]["clips"], [])

    def test_bad_tokens_and_remote_origins_do_not_mutate(self):
        for extra in ({"token": "bad"}, {"origin": "https://example.com"}):
            with self.subTest(extra=extra):
                self.assertEqual(
                    self.request("/api/vocal-library/create", {"name": "Blocked"}, **extra)[0], 403
                )
        self.assertFalse(VocalLibrary(self.root).active())

    def test_upload_and_unknown_group_fail_without_new_files(self):
        group = self.request("/api/vocal-library/create", {"name": "Test"})[1]["id"]
        query = urlencode({"group": group, "name": "bad.wav", "gender": "masculine"})
        self.assertEqual(self.request("/api/vocal-library/upload?" + query, raw=b"not wav")[0], 404)
        self.assertEqual(self.request("/api/vocal-library/delete", {"id": "../outside"})[0], 400)
        self.assertEqual(list((self.root / "library/sources").iterdir()), [])


if __name__ == "__main__":
    unittest.main()
