import copy
import json
from pathlib import Path
import struct
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from mika.animation_library import AnimationLibrary, animation_metadata, normalize_animation
from mika.file_storage import restore_backup
from mika.storage import Store
from mika import server


def document():
    return {
        "asset": {"version": "2.0"},
        "nodes": [{"translation": [0, 1, 0], "children": [1]}, {}],
        "animations": [{"samplers": [], "channels": []}],
        "extensions": {
            "VRMC_vrm_animation": {
                "specVersion": "1.0",
                "humanoid": {"humanBones": {"hips": {"node": 0}, "head": {"node": 1}}},
            }
        },
    }


def glb(doc):
    data = json.dumps(doc).encode()
    data += b" " * (-len(data) % 4)
    return struct.pack("<4sIIII", b"glTF", 2, len(data) + 20, len(data), 0x4E4F534A) + data


class AnimationFiles(unittest.TestCase):
    def test_missing_version_is_repaired_and_stored(self):
        doc = document()
        del doc["extensions"]["VRMC_vrm_animation"]["specVersion"]
        original = glb(doc)
        repaired = normalize_animation(original)
        self.assertEqual(animation_metadata(repaired), {"clips": 1, "bones": 2})
        self.assertEqual(normalize_animation(repaired), repaired)
        with tempfile.TemporaryDirectory() as folder:
            library = AnimationLibrary(Store(folder))
            identifier = library.upload("legacy.vrma", original)
            stored = library.catalog()["items"][0]
            self.assertEqual(stored["size"], len(repaired))
            with library.store.connection() as db:
                row = db.execute(
                    "SELECT * FROM avatar_animations WHERE id=?", (identifier,)
                ).fetchone()
                self.assertEqual(library.store.files.read(row), repaired)
        for version in (None, "1.0-draft", "2.0"):
            doc["extensions"]["VRMC_vrm_animation"]["specVersion"] = version
            with self.subTest(version=version), self.assertRaises(ValueError):
                normalize_animation(glb(doc))
        del doc["extensions"]["VRMC_vrm_animation"]["specVersion"]
        doc["buffers"] = [{"uri": "external.bin"}]
        with self.assertRaises(ValueError):
            normalize_animation(glb(doc))

    def test_validation(self):
        self.assertEqual(animation_metadata(glb(document())), {"clips": 1, "bones": 2})
        invalid = []
        for key, value in [
            ("buffers", [{"uri": "https://example.com/data"}]),
            ("images", [{}]),
            ("animations", []),
        ]:
            doc = document()
            doc[key] = value
            invalid.append(glb(doc))
        doc = document()
        doc["nodes"][1]["children"] = [0]
        invalid.append(glb(doc))
        invalid.extend([b"not VRMA", glb(document())[:-1], glb(document()) + b"bad"])
        for data in invalid:
            with self.assertRaises(ValueError):
                animation_metadata(data)

    def test_duration_persists_in_catalog(self):
        doc = document()
        doc["buffers"] = [{"byteLength": 8}]
        doc["bufferViews"] = [{"buffer": 0, "byteLength": 8}]
        doc["accessors"] = [{"bufferView": 0, "componentType": 5126, "type": "SCALAR", "count": 2}]
        doc["animations"][0]["samplers"] = [{"input": 0, "output": 0}]
        payload = json.dumps(doc).encode()
        payload += b" " * (-len(payload) % 4)
        data = (
            struct.pack("<4sIIII", b"glTF", 2, 28 + len(payload) + 8, len(payload), 0x4E4F534A)
            + payload
            + struct.pack("<IIff", 8, 0x004E4942, 0, 3.6)
        )
        self.assertEqual(animation_metadata(data)["duration"], 3.6)
        with tempfile.TemporaryDirectory() as folder:
            store = Store(folder)
            library = AnimationLibrary(store)
            identifier = library.upload("bow.vrma", data)
            self.assertEqual(library.catalog()["items"][0]["duration"], 3.6)

    def test_restart_backup_restore_and_delete(self):
        with tempfile.TemporaryDirectory() as folder:
            store = Store(folder)
            library = AnimationLibrary(store)
            data = glb(document())
            identifier = library.upload("Úklona.vrma", data)
            self.assertEqual(AnimationLibrary(Store(folder)).read(identifier), data)
            self.assertEqual(library.catalog()["items"][0]["name"], "Úklona")
            backup = store.backup()
            with tempfile.TemporaryDirectory() as destination:
                restore_backup(Path(folder) / "backups", backup, destination)
                self.assertEqual(AnimationLibrary(Store(destination)).read(identifier), data)
            library.delete(identifier)
            self.assertEqual(library.catalog()["items"], [])
            with self.assertRaises(ValueError):
                library.read(identifier)
            with self.assertRaises(ValueError):
                library.upload("../x.vrma", data)

    def test_edit_rules_title_restart_and_backup(self):
        with tempfile.TemporaryDirectory() as folder:
            store = Store(folder)
            library = AnimationLibrary(store)
            identifier = library.upload("original.vrma", glb(document()))
            body = {
                "id": identifier,
                "name": "Pozdrav",
                "description": "Přátelské zamávání",
                "repeatCount": 3,
                "heightOffsetCm": 10.4,
                "danceBpm": 123.5,
            }
            library.update(body)
            restored = AnimationLibrary(Store(folder)).catalog()["items"][0]
            self.assertEqual(restored["name"], "Pozdrav")
            self.assertEqual(
                restored["rules"],
                {
                    key: body[key]
                    for key in ("description", "repeatCount", "heightOffsetCm", "danceBpm")
                },
            )
            for patch in (
                {"danceBpm": True},
                {"danceBpm": 29},
                {"danceBpm": 301},
                {"danceBpm": float("nan")},
                {"danceBpm": float("inf")},
            ):
                with self.subTest(patch=patch), self.assertRaises(ValueError):
                    library.update({**body, **patch})
            for patch in (
                {"repeatCount": 0},
                {"repeatCount": 21},
                {"repeatCount": True},
                {"repeatCount": 1.5},
                {"name": ""},
                {"description": 1},
                {"events": []},
                {"commandsByLanguage": {"en": []}},
                {"danceEnabled": False},
            ):
                with self.assertRaises(ValueError):
                    library.update({**body, **patch})
            store.patch_settings(
                {"avatarRandomIdle": True, "avatarIdleMin": 15, "avatarIdleMax": 45}
            )
            library.update({**body, "danceBpm": None})
            self.assertIsNone(library.catalog()["items"][0]["rules"]["danceBpm"])
            library.update(body)
            self.assertEqual(Store(folder).settings()["values"]["avatarIdleMin"], 15)
            with self.assertRaises(ValueError):
                store.patch_settings({"avatarIdleMin": 0})
            backup = store.backup()
            with tempfile.TemporaryDirectory() as destination:
                restore_backup(Path(folder) / "backups", backup, destination)
                self.assertEqual(
                    AnimationLibrary(Store(destination)).catalog()["items"][0]["rules"],
                    restored["rules"],
                )

    def test_repeat_counts_for_uploaded_and_builtin_animations(self):
        with tempfile.TemporaryDirectory() as folder:
            store = Store(folder)
            library = AnimationLibrary(store)
            identifier = library.upload("repeat.vrma", glb(document()))
            self.assertEqual(library.catalog()["items"][0]["rules"]["repeatCount"], 1)
            self.assertIsNone(library.catalog()["items"][0]["rules"]["danceBpm"])
            rule = {"name": "Repeat test", "description": ""}
            for count in (1, 20):
                library.update({"id": identifier, **rule, "repeatCount": count})
                store.patch_settings(
                    {"systemAnimationRules": {"bow": {**rule, "repeatCount": count}}}
                )
                reopened = Store(folder)
                self.assertEqual(
                    AnimationLibrary(reopened).catalog()["items"][0]["rules"]["repeatCount"], count
                )
                self.assertEqual(
                    reopened.settings()["values"]["systemAnimationRules"]["bow"]["repeatCount"],
                    count,
                )
            for count in (0, 21, True, 1.5, "2", None):
                with self.subTest(count=count), self.assertRaises(ValueError):
                    store.patch_settings(
                        {"systemAnimationRules": {"bow": {**rule, "repeatCount": count}}}
                    )

    def test_height_correction_validation_and_persistence(self):
        with tempfile.TemporaryDirectory() as folder:
            store = Store(folder)
            library = AnimationLibrary(store)
            identifier = library.upload("height.vrma", glb(document()))
            self.assertIsNone(library.catalog()["items"][0]["rules"]["heightOffsetCm"])
            rule = {"name": "Height test", "description": ""}
            for offset in (-100, -5.5, 0, 10.4, 100, None):
                library.update({"id": identifier, **rule, "heightOffsetCm": offset})
                store.patch_settings(
                    {"systemAnimationRules": {"bow": {**rule, "heightOffsetCm": offset}}}
                )
                reopened = Store(folder)
                self.assertEqual(
                    AnimationLibrary(reopened).catalog()["items"][0]["rules"]["heightOffsetCm"],
                    offset,
                )
                self.assertEqual(
                    reopened.settings()["values"]["systemAnimationRules"]["bow"]["heightOffsetCm"],
                    offset,
                )
            for offset in (-101, 101, True, "10", "", float("nan"), float("inf")):
                with self.subTest(offset=offset), self.assertRaises(ValueError):
                    library.update({"id": identifier, **rule, "heightOffsetCm": offset})
                with self.subTest(offset=offset), self.assertRaises(ValueError):
                    store.patch_settings(
                        {"systemAnimationRules": {"bow": {**rule, "heightOffsetCm": offset}}}
                    )

    def test_http_and_csrf(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(server, "DATA", Store(folder)):
            http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            threading.Thread(target=http.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{http.server_port}"

            def post(route, body, token=True, origin=None):
                headers = {"X-Local-Token": server.APP_TOKEN} if token else {}
                if origin:
                    headers["Origin"] = origin
                return urlopen(Request(base + route, data=body, headers=headers))

            try:
                for token, origin in [(False, None), (True, "https://example.com")]:
                    with self.assertRaises(HTTPError) as error:
                        post("/api/animations/upload?name=bow.vrma", glb(document()), token, origin)
                    self.assertEqual(error.exception.code, 403)
                with post("/api/animations/upload?name=bow.vrma", glb(document())) as response:
                    identifier = json.load(response)["id"]
                with urlopen(base + "/api/animations") as response:
                    self.assertEqual(json.load(response)["items"][0]["id"], identifier)
                with urlopen(base + "/api/animations/file?id=" + identifier) as response:
                    self.assertEqual(response.read(), glb(document()))
                with post(
                    "/api/animations/update",
                    json.dumps({"id": identifier, "name": "Pozdrav", "repeatCount": 2}).encode(),
                ) as response:
                    self.assertEqual(json.load(response)["items"][0]["rules"]["repeatCount"], 2)
                with post(
                    "/api/animations/delete", json.dumps({"id": identifier}).encode()
                ) as response:
                    self.assertEqual(json.load(response)["items"], [])
                with self.assertRaises(HTTPError) as error:
                    urlopen(base + "/api/animations/file?id=" + identifier)
                self.assertEqual(error.exception.code, 404)
            finally:
                http.shutdown()
                http.server_close()
