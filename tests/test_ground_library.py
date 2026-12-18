import json
from pathlib import Path
import struct
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.file_storage import restore_backup
from mika.ground_library import GroundLibrary, validate_ground
from mika.storage import Store, validated_settings


def glb(**extra):
    positions = struct.pack("<9f", -1, 3, -1, 0, 3, 1, 1, 3, -1)
    document = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
        "buffers": [{"byteLength": len(positions)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(positions)}],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,
                "count": 3,
                "type": "VEC3",
                "min": [-1, 3, -1],
                "max": [1, 3, 1],
            }
        ],
        **extra,
    }
    encoded = json.dumps(document).encode()
    encoded += b" " * (-len(encoded) % 4)
    return (
        struct.pack("<4sII", b"glTF", 2, 28 + len(encoded) + len(positions))
        + struct.pack("<II", len(encoded), 0x4E4F534A)
        + encoded
        + struct.pack("<II", len(positions), 0x004E4942)
        + positions
    )


class GroundLibraryTests(unittest.TestCase):
    def test_restart_backup_restore_and_delete(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            library = GroundLibrary(store)
            data = glb()
            identifier = library.upload("Marble pedestal.glb", data)
            store.patch_settings(
                {
                    "avatarGround": "custom",
                    "avatarGroundModel": identifier,
                    "avatarGroundColor": "#123456",
                    "avatarGroundScale": 1.5,
                    "avatarGroundRotation": -30,
                    "avatarGroundOffset": 0.02,
                }
            )
            restarted = Store(directory)
            self.assertEqual(GroundLibrary(restarted).read(identifier), data)
            self.assertEqual(restarted.effective_settings()["avatarGroundModel"], identifier)
            backup = restarted.backup()
            with tempfile.TemporaryDirectory() as destination:
                restore_backup(Path(directory) / "backups", backup, destination)
                restored = Store(destination)
                self.assertEqual(GroundLibrary(restored).read(identifier), data)
                self.assertEqual(restored.effective_settings()["avatarGroundScale"], 1.5)
            library.delete(identifier)
            self.assertEqual(library.catalog(), {"items": []})
            values = Store(directory).effective_settings()
            self.assertEqual(values["avatarGroundModel"], "")
            self.assertEqual(values["avatarGround"], "none")
            self.assertEqual(values["avatarGroundColor"], "#123456")

    def test_validation_rejects_external_resources_and_invalid_files(self):
        validate_ground(glb())
        for uri in ("https://example.com/image.png", "file:///secret.png", "../image.png", 7):
            with self.subTest(uri=uri), self.assertRaises(ValueError):
                validate_ground(glb(images=[{"uri": uri}]))
        for data in (b"invalid", glb()[:-1], glb(meshes=[]), glb(asset={"version": "1.0"})):
            with self.assertRaises(ValueError):
                validate_ground(data)
        with tempfile.TemporaryDirectory() as directory:
            library = GroundLibrary(Store(directory))
            for filename in ("../test.glb", "test.gltf", "test.glb/other", ""):
                with self.assertRaises(ValueError):
                    library.upload(filename, glb())
            with self.assertRaises(ValueError):
                library.read("../test.glb")

    def test_settings_validation(self):
        for key, value in (
            ("avatarGroundColor", "red"),
            ("avatarGroundColor", "#fff"),
            ("avatarGroundModel", "../model"),
            ("avatarGroundScale", 0),
            ("avatarGroundRotation", 181),
            ("avatarGroundOffset", float("nan")),
            ("avatarGroundOffset", True),
        ):
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                validated_settings({key: value})

    def test_http_upload_read_delete_and_token(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(server, "DATA", Store(directory)),
        ):
            http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{http.server_port}"

            def post(path, data, token=True):
                return urlopen(
                    Request(
                        base + path,
                        data=data,
                        headers={"X-Local-Token": server.APP_TOKEN} if token else {},
                    )
                )

            try:
                with self.assertRaises(HTTPError) as error:
                    post("/api/ground/upload?name=test.glb", glb(), False)
                self.assertEqual(error.exception.code, 403)
                with self.assertRaises(HTTPError) as error:
                    post("/api/ground/upload?name=test.glb", b"invalid")
                self.assertEqual(error.exception.code, 400)
                with post("/api/ground/upload?name=test.glb", glb()) as response:
                    identifier = json.load(response)["id"]
                with urlopen(base + "/api/ground") as response:
                    self.assertEqual(
                        json.load(response)["items"], [{"id": identifier, "name": "test.glb"}]
                    )
                with urlopen(base + "/api/ground/model?id=" + identifier) as response:
                    self.assertEqual(response.headers["Content-Type"], "model/gltf-binary")
                    self.assertEqual(response.read(), glb())
                with post(
                    "/api/ground/delete", json.dumps({"id": identifier}).encode()
                ) as response:
                    self.assertEqual(json.load(response), {"items": []})
                with self.assertRaises(HTTPError) as error:
                    urlopen(base + "/api/ground/model?id=" + identifier)
                self.assertEqual(error.exception.code, 404)
            finally:
                http.shutdown()
                http.server_close()
