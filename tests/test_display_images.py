import base64
import json
from math import hypot
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.display_images import DisplayImages
from mika.file_storage import restore_backup
from mika.storage import Store

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII="
)


class DisplayImageTests(unittest.TestCase):
    def test_fullscreen_mode_survives_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            store.patch_settings({"avatarDisplayMode": "fullscreen"})
            self.assertEqual(
                Store(directory).effective_settings()["avatarDisplayMode"], "fullscreen"
            )

    def test_legacy_jarvis_background_becomes_system_avatar(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            values = json.loads(store.config_path.read_text(encoding="utf-8"))
            values["values"].update(
                avatarDisplayMode="jarvis", avatarEnabled=False, avatarIdle=False, jarvisIdle=True
            )
            store.config_path.write_text(json.dumps(values), encoding="utf-8")
            migrated = Store(directory).effective_settings()
            self.assertEqual(migrated["avatarDisplayMode"], "transparent")
            self.assertEqual(migrated["avatarModel"], "builtin-jarvis")
            self.assertTrue(migrated["avatarEnabled"])
            self.assertFalse(migrated["avatarIdle"])
            self.assertNotIn("jarvisIdle", migrated)
            self.assertNotIn(
                "jarvisIdle", json.loads(store.config_path.read_text(encoding="utf-8"))["values"]
            )
            self.assertEqual(Store(directory).effective_settings(), migrated)

    def test_restart_backup_and_delete_preserve_display_mode(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            library = DisplayImages(store)
            identifier = library.upload("Landscape.png", PNG)
            store.patch_settings(
                {"avatarDisplayMode": "image", "avatarBackgroundImage": identifier}
            )
            restarted = Store(directory)
            self.assertEqual(DisplayImages(restarted).read(identifier), (PNG, "image/png"))
            self.assertEqual(restarted.effective_settings()["avatarBackgroundImage"], identifier)
            backup = store.backup()
            with tempfile.TemporaryDirectory() as destination:
                restore_backup(Path(directory) / "backups", backup, destination)
                restored = Store(destination)
                self.assertEqual(DisplayImages(restored).read(identifier), (PNG, "image/png"))
                self.assertEqual(restored.effective_settings()["avatarDisplayMode"], "image")
            library.delete(identifier)
            self.assertEqual(library.catalog()["items"], [])
            values = Store(directory).effective_settings()
            self.assertEqual(values["avatarBackgroundImage"], "")
            self.assertEqual(values["avatarDisplayMode"], "image")

    def test_jarvis_layers_keep_defaults_and_persist_explicit_values(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            settings = store.effective_settings()
            values = {
                "jarvisShowEffects": False,
                "jarvisShowSolarSystem": False,
                "jarvisSunCentered": True,
            }
            for name, value in values.items():
                self.assertIs(settings[name], not value)
            store.patch_settings(values)
            restored = Store(directory).effective_settings()
            self.assertEqual({name: restored[name] for name in values}, values)

    def test_jarvis_layer_migration(self):
        for legacy, expected in (
            ({"jarvisShowCities": False}, True),
            ({"jarvisShowEarth": False}, False),
            ({"jarvisShowEarth": False, "jarvisShowSatellitesLeo": True}, True),
            ({"jarvisShowEarth": True, "jarvisShowSolarSystem": False}, False),
        ):
            with self.subTest(legacy=legacy), tempfile.TemporaryDirectory() as directory:
                store = Store(directory)
                config = store.settings()
                config["values"].update(legacy)
                store.config_path.write_text(json.dumps(config), encoding="utf-8")
                migrated = Store(directory)
                self.assertEqual(migrated.settings()["values"], {"jarvisShowSolarSystem": expected})
                self.assertEqual(Store(directory).settings(), migrated.settings())

    def test_http_library_and_validation(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(server, "DATA", Store(directory)),
        ):
            http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{http.server_port}"

            def post(route, data, token=True):
                return urlopen(
                    Request(
                        base + route,
                        data=data,
                        headers={"X-Local-Token": server.APP_TOKEN} if token else {},
                    )
                )

            try:
                with urlopen(base + "/jarvis-astronomy.js") as response:
                    self.assertEqual(response.headers.get_content_type(), "text/javascript")
                    self.assertIn(b"class JarvisAstronomy", response.read())
                with urlopen(base + "/vendor/astronomy.browser.min.js") as response:
                    self.assertEqual(response.headers.get_content_type(), "text/javascript")
                    self.assertIn(b"Astronomy library", response.read())
                with urlopen(base + "/assets/jarvis/bright-stars.json") as response:
                    self.assertEqual(response.headers.get_content_type(), "application/json")
                    catalog = json.load(response)
                    self.assertEqual(catalog["source"]["frame"], "J2000")
                    self.assertEqual(len(catalog["stars"]), 512)
                with urlopen(base + "/jarvis-scene.js") as response:
                    self.assertEqual(response.headers.get_content_type(), "text/javascript")
                    self.assertIn(b"class JarvisScene", response.read())
                with urlopen(base + "/jarvis-webgl.js") as response:
                    self.assertEqual(response.headers.get_content_type(), "text/javascript")
                    self.assertIn(b"class JarvisWebGL", response.read())
                with urlopen(base + "/jarvis-map-labels.js") as response:
                    self.assertEqual(response.headers.get_content_type(), "text/javascript")
                    self.assertIn(b"window.JarvisMapLabels", response.read())
                with urlopen(base + "/assets/jarvis/earth-capitals.json") as response:
                    self.assertEqual(response.headers.get_content_type(), "application/json")
                    capitals = json.load(response)["capitals"]
                    self.assertTrue(any(city["name"] == "Prague" for city in capitals))
                with urlopen(base + "/assets/jarvis/earth-borders.json") as response:
                    self.assertEqual(response.headers.get_content_type(), "application/json")
                    borders = json.load(response)
                    self.assertEqual(borders["type"], "MultiLineString")
                    self.assertGreater(len(borders["coordinates"]), 100)
                with urlopen(base + "/assets/jarvis/earth-coastlines.json") as response:
                    self.assertEqual(response.headers.get_content_type(), "application/json")
                    coastlines = json.load(response)
                    self.assertEqual(coastlines["type"], "MultiLineString")
                with urlopen(base + "/assets/jarvis/earth-coastlines-detail.json") as response:
                    self.assertEqual(response.headers.get_content_type(), "application/json")
                    detailed = json.load(response)
                    self.assertEqual(detailed["type"], "MultiLineString")
                    self.assertEqual(len(detailed["coordinates"]), len(coastlines["coordinates"]))
                    self.assertGreater(
                        sum(map(len, detailed["coordinates"])),
                        sum(map(len, coastlines["coordinates"])),
                    )
                with urlopen(base + "/assets/jarvis/earth-magnetic-field.json") as response:
                    self.assertEqual(response.headers.get_content_type(), "application/json")
                    magnetic = json.load(response)
                    self.assertEqual(magnetic["source"]["model"], "IGRF-14")
                    field_lines = magnetic["coordinates"]
                    self.assertEqual(len(field_lines), 48)
                    self.assertLess(sum(map(len, field_lines)), 2000)
                    for line in field_lines:
                        self.assertAlmostEqual(hypot(*line[0]), 1, places=4)
                        self.assertAlmostEqual(hypot(*line[-1]), 1, places=4)
                        self.assertTrue(all(0.99999 < hypot(*point) < 2.56 for point in line))
                with urlopen(base + "/assets/frames/catalog.json") as response:
                    self.assertEqual(json.load(response)["frames"][0]["id"], "01")
                with urlopen(base + "/assets/frames/01/corner.png") as response:
                    self.assertEqual(response.headers["Content-Type"], "image/png")
                    self.assertTrue(response.read().startswith(b"\x89PNG"))
                for path in (
                    "/assets/frames/../avatars/avatar.vrm",
                    "/assets/frames/README.md",
                    "/assets/frames/01/missing.png",
                    "/assets/jarvis/README.cs.md",
                ):
                    with self.assertRaises(HTTPError) as error:
                        urlopen(base + path)
                    self.assertEqual(error.exception.code, 404)
                with self.assertRaises(HTTPError) as error:
                    post("/api/display/upload?name=test.png", PNG, False)
                self.assertEqual(error.exception.code, 403)
                for name, data in [
                    ("test.svg", PNG),
                    ("test.png", b"invalid"),
                    ("../test.png", PNG),
                ]:
                    with self.assertRaises(HTTPError) as error:
                        post("/api/display/upload?name=" + name, data)
                    self.assertEqual(error.exception.code, 400)
                with post("/api/display/upload?name=test.png", PNG) as response:
                    identifier = json.load(response)["id"]
                with urlopen(base + "/api/display/images") as response:
                    self.assertEqual(
                        json.load(response)["items"], [{"id": identifier, "name": "test.png"}]
                    )
                with urlopen(base + "/api/display/image?id=" + identifier) as response:
                    self.assertEqual(response.headers["Content-Type"], "image/png")
                    self.assertEqual(response.read(), PNG)
                with post(
                    "/api/display/delete", json.dumps({"id": identifier}).encode()
                ) as response:
                    self.assertEqual(json.load(response), {"items": []})
                with self.assertRaises(HTTPError) as error:
                    urlopen(base + "/api/display/image?id=" + identifier)
                self.assertEqual(error.exception.code, 404)
            finally:
                http.shutdown()
                http.server_close()
