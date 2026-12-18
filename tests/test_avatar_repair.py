import copy
import struct
import tempfile
import unittest

from mika.avatar_repair import accessor_bytes, pack, repair_vrm, unpack
from mika.avatar_library import AvatarLibrary, vrm_metadata
from mika.storage import Store


def model(version=0, shapes=("A", "O", "Blink", "Look Left", "Look Right", "Look Up", "Look Down")):
    binary = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)
    document = {
        "asset": {"version": "2.0"},
        "nodes": [{}, {"mesh": 0}],
        "buffers": [{"byteLength": 36 * (len(shapes) + 1)}],
        "bufferViews": [],
        "accessors": [],
        "meshes": [
            {
                "extras": {"targetNames": list(shapes)},
                "weights": [0] * len(shapes),
                "primitives": [
                    {
                        "attributes": {"POSITION": 0},
                        "targets": [{"POSITION": i + 1} for i in range(len(shapes))],
                    }
                ],
            }
        ],
    }
    for i in range(len(shapes) + 1):
        document["bufferViews"].append({"buffer": 0, "byteOffset": i * 36, "byteLength": 36})
        document["accessors"].append(
            {"bufferView": i, "componentType": 5126, "count": 3, "type": "VEC3"}
        )
        if i:
            binary += struct.pack("<9f", *([i * 0.001] * 9))
    if version:
        document["extensions"] = {
            "VRMC_vrm": {
                "meta": {"name": "Fixture", "authors": ["Test"]},
                "humanoid": {"humanBones": {"hips": {"node": 0}, "head": {"node": 1}}},
            }
        }
    else:
        document["extensions"] = {
            "VRM": {
                "meta": {"title": "Fixture", "author": "Test"},
                "humanoid": {
                    "humanBones": [{"bone": "hips", "node": 0}, {"bone": "head", "node": 1}]
                },
                "firstPerson": {
                    "lookAtTypeName": "Bone",
                    "lookAtHorizontalOuter": {"xRange": 90, "yRange": 10},
                },
            }
        }
    return pack(document, [(0x004E4942, binary)])


class AvatarRepair(unittest.TestCase):
    def test_named_shapes_and_eye_tracking_both_versions(self):
        for version in (0, 1):
            with self.subTest(version=version):
                original = model(version)
                prepared, changes = repair_vrm(original)
                self.assertTrue(changes)
                capabilities = vrm_metadata(prepared)["capabilities"]
                self.assertTrue(capabilities["mouth"])
                self.assertTrue(capabilities["blinking"])
                self.assertTrue(capabilities["eyeTracking"])
                self.assertEqual(repair_vrm(prepared), (prepared, []), "Repairs must be idempotent")
                if not version:
                    doc, _ = unpack(prepared)
                    self.assertEqual(
                        doc["extensions"]["VRM"]["firstPerson"]["lookAtHorizontalOuter"]["yRange"],
                        1,
                    )

    def test_donor_shapes_only_on_identical_geometry(self):
        original = model(shapes=("Blink",))
        donor = model()
        prepared, changes = repair_vrm(original, [donor])
        self.assertTrue(vrm_metadata(prepared)["capabilities"]["mouth"])
        self.assertIn("Recovered shape: A", changes)
        doc, chunks = unpack(prepared)
        source, source_chunks = unpack(donor)
        mesh = doc["meshes"][0]
        target = mesh["primitives"][0]["targets"][mesh["extras"]["targetNames"].index("A")][
            "POSITION"
        ]
        self.assertEqual(
            accessor_bytes(doc, chunks[0][1], target),
            accessor_bytes(source, source_chunks[0][1], 1),
        )
        self.assertEqual(len(mesh["weights"]), len(mesh["extras"]["targetNames"]))
        self.assertEqual(repair_vrm(prepared, [donor]), (prepared, []))
        changed_binary = bytearray(source_chunks[0][1])
        struct.pack_into("<f", changed_binary, 0, 0.01)
        mismatch = pack(source, [(0x004E4942, bytes(changed_binary))])
        untouched, _ = repair_vrm(original, [mismatch])
        self.assertFalse(vrm_metadata(untouched)["capabilities"]["mouth"])

    def test_authored_bindings_and_eye_bones_preserved(self):
        original = model(1)
        doc, chunks = unpack(original)
        vrm = doc["extensions"]["VRMC_vrm"]
        authored = {"morphTargetBinds": [{"node": 1, "index": 1, "weight": 0.4}], "isBinary": True}
        vrm["expressions"] = {"preset": {"aa": copy.deepcopy(authored)}}
        vrm["humanoid"]["humanBones"].update({"leftEye": {"node": 0}, "rightEye": {"node": 1}})
        vrm["lookAt"] = {"type": "bone"}
        repaired, _ = repair_vrm(pack(doc, chunks))
        vrm = unpack(repaired)[0]["extensions"]["VRMC_vrm"]
        self.assertEqual(vrm["expressions"]["preset"]["aa"], authored)
        self.assertEqual(vrm["lookAt"]["type"], "bone")

    def test_library_import_existing_models_cache_and_originals(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            library = AvatarLibrary(store)
            original = model(shapes=("Blink",))
            identifier = library.upload("Original.vrm", original)
            self.assertFalse(vrm_metadata(library.read(identifier))["capabilities"]["mouth"])
            donor = library.upload("Repaired.vrm", model())
            prepared = library.read(identifier)
            self.assertTrue(vrm_metadata(prepared)["capabilities"]["mouth"])
            item = next(item for item in library.catalog()["items"] if item["id"] == identifier)
            self.assertTrue(item["capabilities"]["mouth"])
            self.assertTrue(item["repairs"])
            with store.connection() as db:
                row = dict(
                    db.execute(
                        "SELECT path,size,sha256 FROM avatar_models WHERE id=?", (identifier,)
                    ).fetchone()
                )
            self.assertEqual(store.files.read(row), original)
            self.assertEqual(AvatarLibrary(Store(directory)).read(identifier), prepared)
            library.delete(donor)
            self.assertFalse(vrm_metadata(library.read(identifier))["capabilities"]["mouth"])

    def test_unknown_shapes_are_not_guessed(self):
        data = model(shapes=("CustomSmile",))
        prepared, changes = repair_vrm(data)
        self.assertEqual(prepared, data)
        self.assertEqual(changes, [])

    def test_split_eyelids_drive_combined_blink(self):
        for version in (0, 1):
            prepared, changes = repair_vrm(model(version, ("Left Blink", "Right Blink")))
            self.assertIn("Combined left and right blink expressions", changes)
            doc, _ = unpack(prepared)
            if version:
                binds = doc["extensions"]["VRMC_vrm"]["expressions"]["preset"]["blink"][
                    "morphTargetBinds"
                ]
            else:
                groups = doc["extensions"]["VRM"]["blendShapeMaster"]["blendShapeGroups"]
                binds = next(g["binds"] for g in groups if g["presetName"] == "blink")
            self.assertEqual({bind["index"] for bind in binds}, {0, 1})
            self.assertEqual(repair_vrm(prepared), (prepared, []))


if __name__ == "__main__":
    unittest.main()
