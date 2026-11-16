"""Conservative VRM expression recovery; source assets remain immutable."""

import copy
import hashlib
import json
from pathlib import Path
import re
import struct


ALIASES_PATH = Path(__file__).resolve().parent.parent / "data/avatar-expression-aliases.json"
LEGACY = dict(
    zip(
        (
            "aa",
            "ih",
            "ou",
            "ee",
            "oh",
            "happy",
            "sad",
            "relaxed",
            "blinkLeft",
            "blinkRight",
            "lookLeft",
            "lookRight",
            "lookUp",
            "lookDown",
        ),
        (
            "a",
            "i",
            "u",
            "e",
            "o",
            "joy",
            "sorrow",
            "fun",
            "blink_l",
            "blink_r",
            "lookleft",
            "lookright",
            "lookup",
            "lookdown",
        ),
    )
)


def unpack(data):
    chunks = []
    offset = 12
    while offset < len(data):
        size, kind = struct.unpack_from("<II", data, offset)
        chunks.append((kind, data[offset + 8 : offset + 8 + size]))
        offset += size + 8
    return json.loads(chunks[0][1]), chunks[1:]


def pack(document, chunks):
    raw = json.dumps(document, ensure_ascii=False, separators=(",", ":")).encode()
    raw += b" " * (-len(raw) % 4)
    parts = [(0x4E4F534A, raw), *chunks]
    body = b"".join(struct.pack("<II", len(value), kind) + value for kind, value in parts)
    return struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body


def accessor_bytes(document, binary, index):
    """Read only bounded, embedded, dense accessors used for exact matching."""
    accessor = document["accessors"][index]
    view = document["bufferViews"][accessor["bufferView"]]
    if "sparse" in accessor or view.get("buffer", 0) != 0:
        raise ValueError("Unsupported repair accessor.")
    width = {5121: 1, 5123: 2, 5125: 4, 5126: 4}[accessor["componentType"]]
    width *= {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[accessor["type"]]
    count = accessor["count"]
    stride = view.get("byteStride", width)
    start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    end = start + (count - 1) * stride + width
    if (
        count < 1
        or stride < width
        or start < 0
        or end > len(binary)
        or end > view.get("byteOffset", 0) + view["byteLength"]
    ):
        raise ValueError("Invalid repair accessor bounds.")
    if stride == width:
        return binary[start:end]
    return b"".join(
        binary[pos : pos + width] for pos in range(start, start + count * stride, stride)
    )


def fingerprint(document, binary, mesh):
    digest = hashlib.sha256()
    for primitive in mesh["primitives"]:
        digest.update(str(primitive.get("mode", 4)).encode())
        for name, index in sorted(primitive["attributes"].items()):
            digest.update(name.encode())
            digest.update(accessor_bytes(document, binary, index))
        if "indices" in primitive:
            digest.update(accessor_bytes(document, binary, primitive["indices"]))
    return digest.digest()


def repair_vrm(data, donors=()):
    """Recover named shapes and compatible donor shapes without guessing geometry."""
    document, chunks = unpack(data)
    vrm1 = document["extensions"].get("VRMC_vrm")
    vrm = vrm1 or document["extensions"]["VRM"]
    aliases = json.loads(ALIASES_PATH.read_text(encoding="utf-8"))
    normalize = lambda name: re.sub(r"[^a-z0-9]", "", str(name).lower())
    names = {normalize(alias): preset for preset, values in aliases.items() for alias in values}
    changes = []
    binary = next((value for kind, value in chunks if kind == 0x004E4942), b"")
    meshes = document.get("meshes", [])

    # Donors supply only named deltas on byte-identical geometry, vertex order,
    # topology, UVs and skin weights. Names alone never authorize a transfer.
    for donor in donors:
        source, source_chunks = unpack(donor)
        source_binary = next((value for kind, value in source_chunks if kind == 0x004E4942), b"")
        for mesh in meshes:
            target_names = mesh.get("extras", {}).get("targetNames", [])
            if not mesh.get("primitives") or not binary:
                continue
            if any(len(p.get("targets", [])) != len(target_names) for p in mesh["primitives"]):
                continue
            for source_mesh in source.get("meshes", []):
                source_names = source_mesh.get("extras", {}).get("targetNames", [])
                missing = [
                    (i, name)
                    for i, name in enumerate(source_names)
                    if normalize(name) in names
                    and names[normalize(name)]
                    not in {names.get(normalize(value)) for value in target_names}
                ]
                if not missing:
                    continue
                try:
                    if fingerprint(document, binary, mesh) != fingerprint(
                        source, source_binary, source_mesh
                    ):
                        continue
                    # Validate and collect every primitive before changing the model.
                    additions = []
                    for index, name in missing:
                        targets = []
                        for primitive in source_mesh["primitives"]:
                            attributes = {}
                            for semantic, accessor_index in primitive["targets"][index].items():
                                accessor = source["accessors"][accessor_index]
                                if accessor["componentType"] != 5126 or accessor["type"] != "VEC3":
                                    raise ValueError("Unsupported donor morph.")
                                if (
                                    accessor["count"]
                                    != source["accessors"][primitive["attributes"]["POSITION"]][
                                        "count"
                                    ]
                                ):
                                    raise ValueError(
                                        "Donor morph vertex count does not match geometry."
                                    )
                                attributes[semantic] = (
                                    accessor,
                                    accessor_bytes(source, source_binary, accessor_index),
                                )
                            targets.append(attributes)
                        additions.append((name, targets))
                except (KeyError, IndexError, TypeError, ValueError):
                    continue
                copied = {}
                for name, targets in additions:
                    for primitive, attributes in zip(mesh["primitives"], targets):
                        target = {}
                        for semantic, (accessor, raw) in attributes.items():
                            key = (semantic, raw)
                            if key not in copied:
                                binary += b"\0" * (-len(binary) % 4)
                                view_index = len(document.setdefault("bufferViews", []))
                                document["bufferViews"].append(
                                    {"buffer": 0, "byteOffset": len(binary), "byteLength": len(raw)}
                                )
                                binary += raw
                                copied[key] = len(document.setdefault("accessors", []))
                                document["accessors"].append(
                                    {
                                        key: copy.deepcopy(value)
                                        for key, value in accessor.items()
                                        if key in ("componentType", "count", "type", "min", "max")
                                    }
                                )
                                document["accessors"][-1]["bufferView"] = view_index
                                if semantic == "POSITION" and not all(
                                    key in accessor for key in ("min", "max")
                                ):
                                    values = list(struct.iter_unpack("<3f", raw))
                                    document["accessors"][-1]["min"] = [
                                        min(value[i] for value in values) for i in range(3)
                                    ]
                                    document["accessors"][-1]["max"] = [
                                        max(value[i] for value in values) for i in range(3)
                                    ]
                            target[semantic] = copied[key]
                        primitive.setdefault("targets", []).append(target)
                    target_names.append(name)
                    changes.append("Recovered shape: " + name)
                mesh.setdefault("extras", {})["targetNames"] = target_names
                if additions:
                    count = len(target_names)
                    if "weights" in mesh:
                        mesh["weights"].extend([0] * (count - len(mesh["weights"])))
                    for node in document["nodes"]:
                        if node.get("mesh") == meshes.index(mesh) and "weights" in node:
                            node["weights"].extend([0] * (count - len(node["weights"])))

    def binding(preset):
        if vrm1:
            return vrm.setdefault("expressions", {}).setdefault("preset", {}).setdefault(preset, {})
        groups = vrm.setdefault("blendShapeMaster", {}).setdefault("blendShapeGroups", [])
        legacy = LEGACY.get(preset, preset).lower()
        group = next(
            (group for group in groups if str(group.get("presetName", "")).lower() == legacy), None
        )
        if group is None:
            group = {
                "name": preset,
                "presetName": legacy,
                "binds": [],
                "materialValues": [],
                "isBinary": False,
            }
            groups.append(group)
        return group

    for preset in aliases:
        candidates = []
        for mesh_index, mesh in enumerate(meshes):
            target_names = mesh.get("extras", {}).get("targetNames", [])
            indices = [
                i for i, name in enumerate(target_names) if names.get(normalize(name)) == preset
            ]
            if not indices:
                continue
            index = indices[0]
            if not all(index < len(p.get("targets", [])) for p in mesh["primitives"]):
                continue
            if vrm1:
                candidates.extend(
                    {"node": i, "index": index, "weight": 1.0}
                    for i, node in enumerate(document["nodes"])
                    if node.get("mesh") == mesh_index
                )
            else:
                candidates.append({"mesh": mesh_index, "index": index, "weight": 100.0})
        if candidates:
            expression = binding(preset)
            keys = (
                ("morphTargetBinds", "materialColorBinds", "textureTransformBinds")
                if vrm1
                else ("binds", "materialValues")
            )
            if not any(expression.get(key) for key in keys):
                expression[keys[0]] = candidates
                changes.append("Mapped expression: " + preset)

    # A renderer-level blink should also work on models with only split lids.
    if vrm1:
        expressions = vrm.get("expressions", {}).get("preset", {})
        left, right = expressions.get("blinkLeft", {}), expressions.get("blinkRight", {})
        blink = expressions.get("blink", {})
        key = "morphTargetBinds"
    else:
        expressions = {
            g.get("presetName", "").lower(): g
            for g in vrm.get("blendShapeMaster", {}).get("blendShapeGroups", [])
        }
        left, right = expressions.get("blink_l", {}), expressions.get("blink_r", {})
        blink = expressions.get("blink", {})
        key = "binds"
    if not blink.get(key) and left.get(key) and right.get(key):
        combined = {json.dumps(item, sort_keys=True): item for item in left[key] + right[key]}
        binding("blink")[key] = list(combined.values())
        changes.append("Combined left and right blink expressions")

    # Bone look-at cannot work without eye bones; expression look-at can.
    if vrm1:
        available = vrm.get("expressions", {}).get("preset", {})
        eye_shapes = all(
            available.get(key, {}).get("morphTargetBinds")
            for key in ("lookLeft", "lookRight", "lookUp", "lookDown")
        )
        bones = vrm["humanoid"]["humanBones"]
        look = vrm.get("lookAt", {})
        eye_bones = all(key in bones for key in ("leftEye", "rightEye"))
        if eye_shapes and not eye_bones and look.get("type") != "expression":
            look["type"] = "expression"
            vrm["lookAt"] = look
            for key in (
                "rangeMapHorizontalInner",
                "rangeMapHorizontalOuter",
                "rangeMapVerticalUp",
                "rangeMapVerticalDown",
            ):
                look[key] = {"inputMaxValue": 90, "outputScale": 1}
            changes.append("Enabled expression eye tracking")
    else:
        groups = vrm.get("blendShapeMaster", {}).get("blendShapeGroups", [])
        eye_shapes = all(
            any(g.get("presetName", "").lower() == key and g.get("binds") for g in groups)
            for key in ("lookleft", "lookright", "lookup", "lookdown")
        )
        bones = {bone.get("bone") for bone in vrm["humanoid"]["humanBones"]}
        look = vrm.get("firstPerson", {})
        if (
            eye_shapes
            and not {"leftEye", "rightEye"} <= bones
            and look.get("lookAtTypeName") != "BlendShape"
        ):
            look["lookAtTypeName"] = "BlendShape"
            vrm["firstPerson"] = look
            changes.append("Enabled expression eye tracking")
        if eye_shapes and look.get("lookAtTypeName") == "BlendShape":
            for key in (
                "lookAtHorizontalInner",
                "lookAtHorizontalOuter",
                "lookAtVerticalUp",
                "lookAtVerticalDown",
            ):
                value = look.setdefault(
                    key, {"xRange": 90, "yRange": 1, "curve": [0, 0, 0, 1, 1, 1, 1, 0]}
                )
                if value.get("yRange", 1) > 1:
                    value["yRange"] = 1
                    changes.append("Normalized eye expression range: " + key)
    if not changes:
        return data, []
    if binary:
        document["buffers"][0]["byteLength"] = len(binary)
        binary += b"\0" * (-len(binary) % 4)
        chunks = [(kind, binary if kind == 0x004E4942 else value) for kind, value in chunks]
    return pack(document, chunks), changes
