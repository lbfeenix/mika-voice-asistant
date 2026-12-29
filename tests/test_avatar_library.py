import copy
from io import BytesIO
import json
from pathlib import Path
import struct
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika.avatar_library import AvatarLibrary, vrm_metadata, bundled_avatars, vrm_thumbnail
from mika.avatar_repair import pack
from mika.file_storage import restore_backup
from mika.storage import Store
from mika import server


def document(version=1):
    bones = {"hips": {"node": 0}, "head": {"node": 1}}
    return {
        "asset": {"version": "2.0"},
        "nodes": [{}, {}],
        "extensions": {
            "VRMC_vrm": {
                "meta": {
                    "name": "Test",
                    "authors": ["Autor"],
                    "licenseUrl": "https://example.com/license",
                },
                "humanoid": {"humanBones": bones},
            }
        }
        if version == 1
        else {
            "VRM": {
                "meta": {"title": "Test 0", "author": "Autor", "licenseName": "CC0"},
                "humanoid": {
                    "humanBones": [{"bone": name, **value} for name, value in bones.items()]
                },
            }
        },
    }


def glb(data):
    chunk = json.dumps(data).encode("utf-8")
    chunk += b" " * (-len(chunk) % 4)
    return struct.pack("<4sIIII", b"glTF", 2, len(chunk) + 20, len(chunk), 0x4E4F534A) + chunk


class AvatarFiles(unittest.TestCase):
    def test_embedded_thumbnail_in_both_vrm_versions(self):
        image = b"\x89PNG\r\n\x1a\n"
        for version in (0, 1):
            model = document(version)
            if version == 1:
                model["extensions"]["VRMC_vrm"]["meta"]["thumbnailImage"] = 0
            else:
                model["extensions"]["VRM"]["meta"]["texture"] = 1
                model["textures"] = [{}, {"source": 0}]
            model["images"] = [{"bufferView": 0, "mimeType": "image/png"}]
            view = {"buffer": 0, "byteOffset": 4, "byteLength": len(image)}
            model["bufferViews"] = [view]
            chunks = [(0x004E4942, b"mesh" + image)]
            self.assertEqual(vrm_thumbnail(BytesIO(pack(model, chunks))), (image, "image/png"))
            view["byteOffset"] = -1
            self.assertIsNone(vrm_thumbnail(BytesIO(pack(model, chunks))))
            view["byteOffset"] = 8
            self.assertIsNone(vrm_thumbnail(BytesIO(pack(model, chunks))))

    def test_jarvis_is_a_protected_system_avatar(self):
        with tempfile.TemporaryDirectory() as directory:
            library = AvatarLibrary(Store(directory))
            item = next(
                item for item in library.catalog()["items"] if item["id"] == "builtin-jarvis"
            )
            self.assertTrue(item["system"])
            self.assertTrue(item["builtin"])
            self.assertEqual(item["renderer"], "jarvis")
            self.assertEqual(item["url"], "")
            self.assertNotIn("file", item)
            avatar = library.upload("test.vrm", glb(document()))
            library.select(avatar)
            library.select(item["id"])
            reopened = AvatarLibrary(Store(directory))
            self.assertEqual(reopened.catalog()["selected"], item["id"])
            self.assertEqual(reopened.catalog()["selectedAvatar"], avatar)
            self.assertEqual(reopened.selection()["selectedAvatar"], avatar)
            reopened.select("builtin", keep_visualization=True)
            self.assertEqual(reopened.selection()["selected"], item["id"])
            self.assertEqual(reopened.selection()["selectedAvatar"], "builtin")
            reopened.select(avatar, keep_visualization=True)
            self.assertEqual(AvatarLibrary(Store(directory)).selection()["selectedAvatar"], avatar)
            with self.assertRaises(ValueError):
                library.delete(item["id"])
            reopened.delete(avatar)
            self.assertEqual(reopened.catalog()["selected"], item["id"])
            self.assertEqual(reopened.catalog()["selectedAvatar"], "builtin")

    def test_multiple_bundled_avatars_use_catalog_metadata_and_persist_selection(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            catalog = {"avatars": []}
            for identifier in ("builtin", "builtin-second"):
                (root / (identifier + ".vrm")).write_bytes(glb(document()))
                catalog["avatars"].append(
                    {
                        "id": identifier,
                        "name": identifier,
                        "author": "Test author",
                        "version": "1.0",
                        "license": "https://example.com/license",
                        "file": identifier + ".vrm",
                    }
                )
            path = root / "catalog.json"
            path.write_text(json.dumps(catalog), encoding="utf-8")
            with patch("mika.avatar_library.AVATAR_DIRECTORY", root):
                library = AvatarLibrary(Store(root / "storage"))
                self.assertEqual(len(library.catalog()["items"]), 2)
                library.select("builtin-second")
                self.assertEqual(library.catalog()["selected"], "builtin-second")
                self.assertEqual(
                    library.catalog()["items"][1]["url"], "/assets/avatars/builtin-second.vrm"
                )
                for identifier in ("builtin", "builtin-second"):
                    with self.assertRaises(ValueError):
                        library.delete(identifier)
                for filename in ("../outside.vrm", "/outside.vrm", "https://example.com/a.vrm"):
                    catalog["avatars"][1]["file"] = filename
                    path.write_text(json.dumps(catalog), encoding="utf-8")
                    with self.subTest(filename=filename), self.assertRaises(ValueError):
                        bundled_avatars()

    def test_vrm_versions_and_shipped_model(self):
        for version in (0, 1):
            self.assertEqual(vrm_metadata(glb(document(version)))["author"], "Autor")
        self.assertEqual(
            vrm_metadata(Path("web/assets/avatars/avatar.vrm").read_bytes())["version"], "1.0"
        )

    def test_invalid_external_truncated_and_fake_models(self):
        base = document()
        invalid = []
        external = copy.deepcopy(base)
        external["images"] = [{"uri": "https://example.com/tracker.png"}]
        invalid.append(glb(external))
        local = copy.deepcopy(base)
        local["buffers"] = [{"uri": "../../connections.dpapi"}]
        invalid.append(glb(local))
        missing = copy.deepcopy(base)
        missing["extensions"] = {}
        invalid.append(glb(missing))
        bad_bone = copy.deepcopy(base)
        bad_bone["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"] = 50
        invalid.append(glb(bad_bone))
        invalid.extend([b"fake vrm", glb(base)[:-3], glb(base) + b"extra"])
        for data in invalid:
            with self.subTest(data=data[:20]), self.assertRaises(ValueError):
                vrm_metadata(data)

    def test_library_restart_backup_selection_delete_and_fallback(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            library = AvatarLibrary(store)
            ids = [library.upload(f"Postava {i}.vrm", glb(document(i % 2))) for i in range(3)]
            self.assertEqual(len(library.catalog()["items"]), 5)
            library.select(ids[1])
            data = library.read(ids[1])
            camera = {"direction": [0, 0, 1], "free": {"distance": 3, "target": [0.2, 1.2, 0]}}
            library.save_camera(camera)
            self.assertEqual(AvatarLibrary(Store(directory)).catalog()["selected"], ids[1])
            backup = store.backup()
            with tempfile.TemporaryDirectory() as destination:
                restore_backup(Path(directory) / "backups", backup, destination)
                restored = AvatarLibrary(Store(destination))
                self.assertEqual(restored.catalog()["selected"], ids[1])
                self.assertEqual(restored.read(ids[1]), data)
                self.assertEqual(
                    next(
                        item["camera"]
                        for item in restored.catalog()["items"]
                        if item["id"] == ids[1]
                    ),
                    camera,
                )
            chat = store.new_conversation()
            store.delete(chat)
            self.assertEqual(
                library.read(ids[1]), data, "Deleting a chat must not delete avatar assets"
            )
            library.delete(ids[1])
            self.assertEqual(library.catalog()["selected"], "builtin")
            self.assertEqual(
                store.settings()["values"]["avatarCamera"],
                camera,
                "Deleting an avatar preserves the shared camera",
            )
            self.assertEqual(len(library.catalog()["items"]), 4)
            with self.assertRaises(ValueError):
                library.read(ids[1])
            with self.assertRaises(ValueError):
                library.delete("builtin")
            with self.assertRaises(ValueError):
                library.select("missing")
            with self.assertRaises(ValueError):
                library.upload("../unsafe.vrm", data)

    def test_shared_rotation_and_free_view_validation_and_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            library = AvatarLibrary(store)
            library.store.patch_settings({"avatarView": "free"})
            for camera in (
                {"direction": [0, 0, 1], "free": None},
                {"direction": [1, 0, 0], "free": {"distance": 3.5, "target": [0.2, 1, -0.3]}},
            ):
                library.save_camera(camera)
                reloaded = Store(directory)
                self.assertEqual(reloaded.settings()["values"]["avatarCamera"], camera)
                self.assertEqual(reloaded.settings()["values"]["avatarView"], "free")
            for broken in (
                {"direction": [0, 0, 0], "free": None},
                {"direction": [0, 0, 2], "free": None},
                {"direction": [True, 0, 0], "free": None},
                {"direction": [float("nan"), 0, 1], "free": None},
                {"direction": [10**400, 0, 0], "free": None},
                {"direction": [0, 0, 1], "free": {"distance": 0, "target": [0, 1, 0]}},
                {"direction": [0, 0, 1], "free": {"distance": float("inf"), "target": [0, 1, 0]}},
                {"direction": [0, 0, 1], "free": {"distance": True, "target": [0, 1, 0]}},
                {"direction": [0, 0, 1], "free": {"distance": 3, "target": [0, 1]}},
                {"direction": [0, 0, 1], "free": {"distance": 3, "target": [0, 1, 0], "extra": 1}},
                {"direction": [0, 0, 1], "free": None, "extra": 1},
            ):
                with self.subTest(broken=broken), self.assertRaises(ValueError):
                    library.save_camera(broken)
                self.assertEqual(store.settings()["values"]["avatarCamera"], camera)
            library.save_camera(None)
            self.assertIsNone(Store(directory).settings()["values"]["avatarCamera"])

    def test_camera_is_shared_across_selection_deletion_and_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            library = AvatarLibrary(store)
            identifier = library.upload("Example.vrm", glb(document()))
            camera = {"direction": [1, 0, 0], "free": {"distance": 3, "target": [0.2, 1, 0.1]}}
            library.save_camera(camera)
            library.select(identifier)
            self.assertTrue(all(item["camera"] == camera for item in library.catalog()["items"]))
            reloaded = AvatarLibrary(Store(directory))
            self.assertTrue(all(item["camera"] == camera for item in reloaded.catalog()["items"]))
            library.delete(identifier)
            self.assertEqual(library.catalog()["items"][0]["camera"], camera)
            library.save_camera(None)
            self.assertTrue(all(item["camera"] is None for item in library.catalog()["items"]))
            self.assertIsNone(Store(directory).settings()["values"]["avatarCamera"])


class AvatarHttp(unittest.TestCase):
    def test_http_upload_select_download_delete_and_csrf(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(server, "DATA", Store(directory)),
        ):
            http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{http.server_port}"

            def post(route, data, token=True, origin=None):
                headers = {"X-Local-Token": server.APP_TOKEN} if token else {}
                if origin:
                    headers["Origin"] = origin
                return urlopen(Request(base + route, data=data, headers=headers))

            try:
                with urlopen(base + "/api/avatars") as response:
                    self.assertEqual(json.load(response)["selected"], "builtin")
                for token, origin in [(False, None), (True, "https://example.com")]:
                    with self.assertRaises(HTTPError) as error:
                        post("/api/avatars/upload?name=test.vrm", glb(document()), token, origin)
                    self.assertEqual(error.exception.code, 403)
                with post("/api/avatars/upload?name=test.vrm", glb(document())) as response:
                    identifier = json.load(response)["id"]
                with urlopen(base + "/api/avatars/thumbnail?id=" + identifier) as response:
                    self.assertEqual(response.status, 204)
                with urlopen(base + "/api/avatars/thumbnail?id=builtin") as response:
                    self.assertEqual(response.headers["Content-Type"], "image/png")
                    self.assertTrue(response.read().startswith(b"\x89PNG"))
                camera = {"direction": [0, 0, 1], "free": {"distance": 3, "target": [0, 1, 0]}}
                with post("/api/avatars/view", json.dumps({"camera": camera}).encode()) as response:
                    self.assertTrue(
                        all(item["camera"] == camera for item in json.load(response)["items"])
                    )
                camera = {"direction": [0, 0, 1], "free": {"distance": 4, "target": [0.2, 1, 0]}}
                with post("/api/avatars/view", json.dumps({"camera": camera}).encode()) as response:
                    self.assertEqual(
                        next(
                            item["camera"]
                            for item in json.load(response)["items"]
                            if item["id"] == identifier
                        ),
                        camera,
                    )
                with post("/api/avatars/view", json.dumps({"camera": None}).encode()) as response:
                    self.assertIsNone(
                        next(
                            item["camera"]
                            for item in json.load(response)["items"]
                            if item["id"] == identifier
                        )
                    )
                body = json.dumps({"id": identifier}).encode()
                with post("/api/avatars/select", body) as response:
                    self.assertEqual(json.load(response)["selected"], identifier)
                with urlopen(base + "/api/avatars?selection=1") as response:
                    self.assertEqual(
                        json.load(response),
                        {"selected": identifier, "selectedAvatar": identifier},
                    )
                with urlopen(base + "/api/avatars/model?id=" + identifier) as response:
                    self.assertEqual(response.read(), glb(document()))
                with post("/api/avatars/select", b'{"id":"builtin-jarvis"}') as response:
                    self.assertEqual(json.load(response)["selected"], "builtin-jarvis")
                with post(
                    "/api/avatars/select", b'{"id":"builtin","keepVisualization":true}'
                ) as response:
                    catalog = json.load(response)
                    self.assertEqual(catalog["selected"], "builtin-jarvis")
                    self.assertEqual(catalog["selectedAvatar"], "builtin")
                with post("/api/avatars/select", body) as response:
                    self.assertEqual(json.load(response)["selected"], identifier)
                with post("/api/avatars/delete", body) as response:
                    self.assertEqual(json.load(response)["selected"], "builtin")
                with urlopen(base + "/api/avatars?selection=1") as response:
                    self.assertEqual(json.load(response)["selectedAvatar"], "builtin")
                with self.assertRaises(HTTPError) as error:
                    urlopen(base + "/api/avatars/model?id=" + identifier)
                self.assertEqual(error.exception.code, 404)
            finally:
                http.shutdown()
                http.server_close()
