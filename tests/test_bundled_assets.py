"""Distribution catalogs integrate with playback without becoming user uploads."""

import copy
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import urlopen

from mika import server
from mika.animation_library import AnimationLibrary
from mika.bundled_assets import asset_catalog
from mika.display_images import DisplayImages
from mika.ground_library import GroundLibrary
from mika.storage import Store
from mika.vocal_library import VocalLibrary
from tests.test_animation_library import document, glb
from tests.test_display_images import PNG
from tests.test_ground_library import glb as ground_glb
from tests.test_vocal_library import wav

ROOT = Path(__file__).resolve().parents[1]


class BundledAssetsTests(unittest.TestCase):
    def setUp(self):
        (ROOT / "test-output").mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=ROOT / "test-output")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        for name in (
            "config.defaults.json",
            "data/vocal-reaction-library.defaults.json",
        ):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes((ROOT / name).read_bytes())
        self.entries = {}
        self.data = {
            "backgrounds": PNG,
            "animations": glb(document()),
            "sounds": wav(),
            "grounds": ground_glb(),
        }
        for kind, suffix in (
            ("backgrounds", ".png"),
            ("animations", ".vrma"),
            ("sounds", ".wav"),
            ("grounds", ".glb"),
        ):
            directory = self.root / "web/assets" / kind
            directory.mkdir(parents=True)
            (directory / ("sample" + suffix)).write_bytes(self.data[kind])
            self.entries[kind] = [
                {
                    "id": "builtin-sample",
                    "name": "Sample",
                    "file": "sample" + suffix,
                    "author": "Test author",
                    "license": "Test fixture only",
                    "source": "Locally generated test data",
                }
            ]
            if kind == "sounds":
                self.entries[kind][0].update(
                    group="builtin-reaction", labels={"en": "Sample"}, gender="feminine"
                )
            self.save(kind)
        self.patch = patch("mika.bundled_assets.PROJECT_ROOT", self.root)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.store = Store(self.root / "user")

    def save(self, kind):
        (self.root / "web/assets" / kind / "catalog.json").write_text(
            json.dumps({kind: self.entries[kind]}), encoding="utf-8"
        )

    def test_background_selection_and_animation_playback_preserve_uploads(self):
        backgrounds = DisplayImages(self.store)
        upload = backgrounds.upload("Uploaded.png", PNG)
        self.assertEqual(len(backgrounds.catalog()["items"]), 2)
        self.store.patch_settings({"avatarBackgroundImage": "builtin-sample"})
        self.assertEqual(backgrounds.read("builtin-sample"), (PNG, "image/png"))
        with self.assertRaises(ValueError):
            backgrounds.delete("builtin-sample")
        backgrounds.delete(upload)
        self.assertEqual(backgrounds.catalog()["items"][0]["id"], "builtin-sample")
        animations = AnimationLibrary(self.store)
        self.assertEqual(animations.read("builtin-sample"), self.data["animations"])
        self.assertTrue(animations.catalog()["items"][0]["builtin"])
        with self.assertRaises(ValueError):
            animations.delete("builtin-sample")
        with self.assertRaises(ValueError):
            animations.update({"id": "builtin-sample", "name": "Changed"})

    def test_ground_selection_preserves_uploads_and_protects_bundled_models(self):
        library = GroundLibrary(self.store)
        uploaded = library.upload("Uploaded.glb", ground_glb())
        self.assertEqual(len(library.catalog()["items"]), 2)
        self.assertTrue(library.catalog()["items"][0]["builtin"])
        self.store.patch_settings({"avatarGround": "custom", "avatarGroundModel": "builtin-sample"})
        self.assertEqual(
            GroundLibrary(Store(self.root / "user")).read("builtin-sample"), ground_glb()
        )
        with self.assertRaises(ValueError):
            library.delete("builtin-sample")
        library.delete(uploaded)
        self.assertEqual(self.store.effective_settings()["avatarGroundModel"], "builtin-sample")
        with self.assertRaises(ValueError):
            library.read("builtin-missing")
        self.entries["grounds"] = []
        self.save("grounds")
        self.assertEqual(library.catalog(), {"items": []})

    def test_ground_catalog_rejects_external_model_resources(self):
        (self.root / "web/assets/grounds/sample.glb").write_bytes(
            ground_glb(images=[{"uri": "https://example.com/texture.png"}])
        )
        with self.assertRaises(ValueError):
            GroundLibrary(self.store).catalog()
        with self.assertRaises(ValueError):
            GroundLibrary(self.store).read("builtin-sample")

    def test_sound_defaults_remain_separate_from_writable_groups(self):
        library = VocalLibrary(self.root)
        group = library.create("My recording")
        custom = library.upload(group, "custom.wav", "feminine", wav(1200))
        self.assertEqual(len(library.catalog()["groups"]), 2)
        for action in (
            lambda: library.rename("builtin-reaction", "Changed"),
            lambda: library.delete("builtin-reaction"),
            lambda: library.upload("builtin-reaction", "extra.wav", "feminine", wav()),
        ):
            with self.assertRaises(ValueError):
                action()
        self.assertEqual(library.read("builtin-sample")[0], self.data["sounds"])
        library.rename(group, "Renamed")
        library.delete(group, custom)
        persisted = json.loads((library.directory / "index.json").read_text(encoding="utf-8"))
        self.assertEqual([item["id"] for item in persisted["groups"]], [group])
        self.assertEqual(len(library.catalog()["clips"]), 1)

    def test_catalog_rejects_escape_duplicate_missing_file_and_incomplete_provenance(self):
        original = copy.deepcopy(self.entries["backgrounds"])
        for change in (
            {"file": "../outside.png"},
            {"file": "/outside.png"},
            {"file": "https://example.com/image.png"},
            {"file": "missing.png"},
            {"license": ""},
            {"id": "uploaded-id"},
        ):
            self.entries["backgrounds"] = [{**original[0], **change}]
            self.save("backgrounds")
            with self.subTest(change=change), self.assertRaises(ValueError):
                asset_catalog("backgrounds")
        self.entries["backgrounds"] = original * 2
        self.save("backgrounds")
        with self.assertRaises(ValueError):
            asset_catalog("backgrounds")

    def test_http_catalogs_files_and_unlisted_paths(self):
        VocalLibrary(self.root).initialize()
        with patch.object(server, "DATA", self.store), patch.object(server, "ROOT", self.root):
            http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            self.addCleanup(http.server_close)
            self.addCleanup(http.shutdown)
            base = f"http://127.0.0.1:{http.server_port}"
            for route in ("/api/display/images", "/api/animations", "/api/ground"):
                with urlopen(base + route) as response:
                    self.assertEqual(json.load(response)["items"][0]["id"], "builtin-sample")
            with urlopen(base + "/api/ground/model?id=builtin-sample") as response:
                self.assertEqual(response.headers["Content-Type"], "model/gltf-binary")
                self.assertEqual(response.read(), self.data["grounds"])
            with urlopen(base + "/api/vocal-library") as response:
                self.assertEqual(
                    json.load(response)["groups"][0]["files"][0]["id"], "builtin-sample"
                )
            for kind in self.entries:
                with urlopen(base + "/assets/" + kind + "/catalog.json") as response:
                    self.assertEqual(json.load(response)[kind][0]["id"], "builtin-sample")
                with urlopen(base + asset_catalog(kind)[0]["url"]) as response:
                    self.assertEqual(response.read(), self.data[kind])
                for filename in ("missing.wav", "../avatars/avatar.vrm", "README.md"):
                    with self.assertRaises(HTTPError) as error:
                        urlopen(base + "/assets/" + kind + "/" + filename)
                    self.assertEqual(error.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
