"""Local self-contained VRM library. Geometry is finally checked by three-vrm."""

from datetime import datetime, timezone
import json
from pathlib import Path
import re
import struct
import uuid
import hashlib

from .avatar_repair import ALIASES_PATH, repair_vrm

MAX_AVATAR_BYTES = 100 * 1024 * 1024
MAX_AVATAR_JSON_BYTES = 4 * 1024 * 1024
AVATAR_DIRECTORY = Path(__file__).resolve().parent.parent / "web/assets/avatars"
JARVIS_ID = "builtin-jarvis"


def bundled_avatars():
    """Load bundled models from data while keeping all files inside the asset directory."""
    root = AVATAR_DIRECTORY.resolve()
    catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
    entries = catalog.get("avatars")
    if not isinstance(entries, list) or not 1 <= len(entries) <= 200:
        raise ValueError("The bundled avatar catalog must contain 1 to 200 models.")
    items, identifiers = [], set()
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("Invalid bundled avatar entry.")
        identifier, filename = entry.get("id"), entry.get("file")
        if entry.get("renderer") == "jarvis":
            if (
                identifier != JARVIS_ID
                or identifier in identifiers
                or filename is not None
                or any(
                    not isinstance(entry.get(key), str) or not entry[key].strip()
                    for key in ("name", "author", "version", "license")
                )
            ):
                raise ValueError("Invalid bundled system avatar metadata.")
            identifiers.add(identifier)
            items.append({**entry, "builtin": True, "system": True, "url": ""})
            continue
        if (
            entry.get("renderer") is not None
            or not isinstance(identifier, str)
            or not re.fullmatch(r"builtin(?:-[a-z0-9][a-z0-9_-]{0,63})?", identifier)
            or identifier in identifiers
            or not isinstance(filename, str)
            or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_./-]*\.vrm", filename)
            or any(part in (".", "..") for part in filename.split("/"))
            or not (root / filename).resolve().is_relative_to(root)
            or not (root / filename).is_file()
            or any(
                not isinstance(entry.get(key), str) or not entry[key].strip()
                for key in ("name", "author", "version", "license")
            )
        ):
            raise ValueError("Invalid bundled avatar metadata or model path.")
        identifiers.add(identifier)
        items.append({**entry, "builtin": True, "url": "/assets/avatars/" + filename})
    if "builtin" not in identifiers:
        raise ValueError("The bundled avatar catalog must include the builtin fallback.")
    return items


MOUTH_PRESETS = {"aa", "oh"}
EMOTION_PRESETS = {"happy", "sad", "angry", "surprised", "relaxed"}
EYE_PRESETS = {"lookLeft", "lookRight", "lookUp", "lookDown"}


def vrm_capabilities(document):
    """Return facial features backed by usable VRM expression bindings."""
    extensions = document.get("extensions", {})
    expressions = {}
    vrm1 = extensions.get("VRMC_vrm")
    if vrm1:
        definitions = vrm1.get("expressions", {})
        expressions = definitions.get("preset", {}) or {}
        humanoid = vrm1.get("humanoid", {}).get("humanBones", {})
        eye_bones = all(name in humanoid for name in ("leftEye", "rightEye"))
        look_at = vrm1.get("lookAt") or {}
        look_at_type = look_at.get("type")

        def usable(value):
            return any(
                value.get(key)
                for key in ("morphTargetBinds", "materialColorBinds", "textureTransformBinds")
            )
    else:
        vrm0 = extensions.get("VRM", {})
        groups = vrm0.get("blendShapeMaster", {}).get("blendShapeGroups", [])
        humanoid = {item.get("bone") for item in vrm0.get("humanoid", {}).get("humanBones", [])}
        eye_bones = {"leftEye", "rightEye"} <= humanoid
        look_at = vrm0.get("firstPerson") or {}
        look_at_type = "expression" if look_at.get("lookAtTypeName") == "BlendShape" else "bone"
        aliases = {
            "a": "aa",
            "o": "oh",
            "i": "ih",
            "u": "ou",
            "e": "ee",
            "joy": "happy",
            "sorrow": "sad",
            "fun": "relaxed",
            "blink_l": "blinkLeft",
            "blink_r": "blinkRight",
            "lookup": "lookUp",
            "lookdown": "lookDown",
            "lookleft": "lookLeft",
            "lookright": "lookRight",
        }
        expressions = {
            aliases.get(str(group.get("presetName", "")).lower(), group.get("presetName")): group
            for group in groups
        }

        def usable(value):
            return bool(value.get("binds") or value.get("materialValues"))

    available = {name for name, value in expressions.items() if value and usable(value)}
    eye_expressions = EYE_PRESETS <= available
    eye_tracking = bool(look_at) and (
        eye_expressions if look_at_type == "expression" else eye_bones
    )
    return {
        "mouth": MOUTH_PRESETS <= available,
        "emotions": EMOTION_PRESETS <= available,
        "blinking": "blink" in available or {"blinkLeft", "blinkRight"} <= available,
        "eyeTracking": eye_tracking,
    }


def vrm_thumbnail(stream):
    """Read the embedded preview without loading the mesh or other textures."""
    header = stream.read(20)
    if len(header) != 20:
        return None
    magic, version, length, size, kind = struct.unpack("<4sIII4s", header)
    if magic != b"glTF" or version != 2 or kind != b"JSON" or size > MAX_AVATAR_JSON_BYTES:
        return None

    def entry(collection, index):
        if type(index) is not int or index < 0:
            raise ValueError("Invalid thumbnail index.")
        return document[collection][index]

    try:
        document = json.loads(stream.read(size))
        extensions = document["extensions"]
        if "VRMC_vrm" in extensions:
            index = extensions["VRMC_vrm"]["meta"]["thumbnailImage"]
        else:
            texture = extensions["VRM"]["meta"]["texture"]
            index = entry("textures", texture)["source"]
        image = entry("images", index)
        view = entry("bufferViews", image["bufferView"])
        offset, count = view.get("byteOffset", 0), view["byteLength"]
        if view["buffer"] != 0 or type(offset) is not int or type(count) is not int:
            return None
        binary_size, kind = struct.unpack("<I4s", stream.read(8))
        if (
            kind != b"BIN\0"
            or offset < 0
            or not 0 < count <= 8 * 1024 * 1024
            or offset + count > binary_size
            or stream.tell() + binary_size > length
        ):
            return None
        stream.seek(offset, 1)
        data = stream.read(count)
        if len(data) == count:
            if data.startswith(b"\x89PNG\r\n\x1a\n"):
                return data, "image/png"
            if data.startswith(b"\xff\xd8\xff"):
                return data, "image/jpeg"
    except (KeyError, IndexError, TypeError, ValueError, RecursionError, struct.error):
        return None
    return None


def vrm_metadata(data):
    if not 20 <= len(data) <= MAX_AVATAR_BYTES:
        raise ValueError("VRM must not exceed 100 MiB.")
    magic, version, length = struct.unpack_from("<4sII", data)
    if magic != b"glTF" or version != 2 or length != len(data):
        raise ValueError("The file is not valid binary VRM/glTF 2.0.")
    offset = 12
    document = None
    while offset < length:
        if offset + 8 > length:
            raise ValueError("Incomplete VRM file chunk.")
        size, kind = struct.unpack_from("<II", data, offset)
        offset += 8
        if size % 4 or offset + size > length:
            raise ValueError("Invalid VRM chunk length.")
        if document is None:
            if kind != 0x4E4F534A or size > MAX_AVATAR_JSON_BYTES:
                raise ValueError("The VRM JSON chunk is missing or too large.")
            try:
                document = json.loads(data[offset : offset + size])
            except (ValueError, UnicodeError, RecursionError):
                raise ValueError("Invalid VRM JSON chunk.") from None
        elif kind == 0x4E4F534A:
            raise ValueError("VRM contains multiple JSON chunks.")
        offset += size
    try:
        if document["asset"]["version"] != "2.0":
            raise ValueError("The model requires glTF 2.0.")
        extensions = document["extensions"]
        if "VRMC_vrm" in extensions:
            vrm = extensions["VRMC_vrm"]
            meta = vrm["meta"]
            version = "1.0"
            bones = vrm["humanoid"]["humanBones"]
            authors = meta.get("authors", [])
            if not isinstance(authors, list) or not all(
                isinstance(author, str) for author in authors
            ):
                raise ValueError("Invalid authors in VRM metadata.")
            title, author, license_text = (
                meta.get("name", ""),
                ", ".join(authors),
                meta.get("licenseUrl", ""),
            )
        else:
            vrm = extensions["VRM"]
            meta = vrm["meta"]
            version = "0.x"
            bones = {item["bone"]: item for item in vrm["humanoid"]["humanBones"]}
            title, author = meta.get("title", ""), meta.get("author", "")
            license_text = meta.get("otherLicenseUrl") or meta.get("licenseName", "")
        nodes = document["nodes"]
        for bone in ("hips", "head"):
            index = bones[bone]["node"]
            if type(index) is not int or not 0 <= index < len(nodes):
                raise ValueError("Invalid VRM humanoid rig.")
        # Model loading must never fetch a URL supplied by an uploaded file.
        stack = [(document, 0)]
        while stack:
            value, depth = stack.pop()
            if depth > 64:
                raise ValueError("VRM structure is too deeply nested.")
            if isinstance(value, dict):
                for key, item in value.items():
                    if key == "uri" and (
                        not isinstance(item, str)
                        or not re.match(
                            r"^data:(?:image/(?:png|jpeg|webp)|application/(?:octet-stream|gltf-buffer));base64,",
                            item,
                            re.I,
                        )
                    ):
                        raise ValueError(
                            "VRM must embed all textures and data; external references are not allowed."
                        )
                    stack.append((item, depth + 1))
            elif isinstance(value, list):
                stack.extend((item, depth + 1) for item in value)

        def text(value):
            if not isinstance(value, str):
                raise ValueError()
            return "".join(c for c in value if ord(c) >= 32)[:300]

        return {
            "title": text(title),
            "author": text(author),
            "version": version,
            "license": text(license_text),
            "capabilities": vrm_capabilities(document),
        }
    except (KeyError, TypeError, AttributeError):
        raise ValueError(
            "The file does not contain a supported humanoid VRM 0.x or 1.0 model."
        ) from None


class AvatarLibrary:
    def __init__(self, store):
        self.store = store

    def prepared(self, row, rows, metadata_only=False):
        """Cache derived files separately; originals and backup checksums stay intact."""
        signature = hashlib.sha256(
            ALIASES_PATH.read_bytes()
            + b"repair-v2"
            + "".join(sorted(item["sha256"] for item in rows)).encode()
        ).hexdigest()
        cache = self.store.files.directory / "avatar-cache"
        target = cache / (row["sha256"] + ".vrm")
        report = target.with_suffix(".json")
        if report.exists():
            cached = json.loads(report.read_text(encoding="utf-8"))
            if cached.get("signature") == signature and (
                not cached.get("derived", True) or target.exists()
            ):
                raw = (
                    None
                    if metadata_only
                    else target.read_bytes()
                    if cached.get("derived", True)
                    else self.store.files.read(dict(row))
                )
                return raw, cached["meta"]
        raw = self.store.files.read(dict(row))
        initial, initial_changes = repair_vrm(raw)
        capabilities = vrm_metadata(initial)["capabilities"]

        def donors():
            for item in rows:
                if item["id"] != row["id"]:
                    candidate = self.store.files.read(dict(item))
                    candidate, _ = repair_vrm(candidate)
                    if any(vrm_metadata(candidate)["capabilities"].values()):
                        yield candidate

        prepared, changes = repair_vrm(raw, donors() if not all(capabilities.values()) else ())
        if len(prepared) > MAX_AVATAR_BYTES:
            prepared, changes = initial, initial_changes
        meta = vrm_metadata(prepared)
        meta["repairs"] = changes
        from .file_storage import atomic_bytes

        if changes:
            atomic_bytes(target, prepared)
        atomic_bytes(
            report,
            json.dumps(
                {"signature": signature, "meta": meta, "derived": bool(changes)}, ensure_ascii=False
            ).encode("utf-8"),
        )
        return prepared, meta

    def selection(self):
        """Return the active VRM without reading model files or calculating capabilities."""
        with self.store.lock, self.store.connection() as db:
            identifiers = {item["id"] for item in bundled_avatars()}
            identifiers.update(row["id"] for row in db.execute("SELECT id FROM avatar_models"))
            return self._selection(self.store.effective_settings(), identifiers)

    @staticmethod
    def _selection(values, identifiers):
        selected = values.get("avatarModel", "builtin")
        if selected not in identifiers:
            selected = "builtin"
        selected_avatar = (
            values.get("avatarLastVrm", "builtin") if selected == JARVIS_ID else selected
        )
        if selected_avatar == JARVIS_ID or selected_avatar not in identifiers:
            selected_avatar = "builtin"
        return {"selected": selected, "selectedAvatar": selected_avatar}

    def catalog(self):
        with self.store.lock, self.store.connection() as db:
            items = bundled_avatars()
            for item in items:
                if item.get("system"):
                    continue
                try:
                    raw = (AVATAR_DIRECTORY / item["file"]).read_bytes()
                    length = struct.unpack_from("<I", raw, 12)[0]
                    item["capabilities"] = vrm_capabilities(json.loads(raw[20 : 20 + length]))
                except (OSError, ValueError, struct.error, json.JSONDecodeError):
                    item["capabilities"] = None
            rows = list(
                db.execute(
                    "SELECT id,name,path,size,sha256,meta FROM avatar_models ORDER BY created_at,id"
                )
            )
            for row in rows:
                _, meta = self.prepared(row, rows, metadata_only=True)
                items.append(
                    {
                        "id": row["id"],
                        "name": row["name"],
                        "size": row["size"],
                        **meta,
                        "builtin": False,
                        "url": "/api/avatars/model?id=" + row["id"],
                    }
                )
            values = self.store.effective_settings()
            for item in items:
                item["camera"] = values.get("avatarCamera")
            identifiers = {item["id"] for item in items}
            return {"items": items, **self._selection(values, identifiers)}

    def upload(self, name, data):
        if not isinstance(name, str) or not re.fullmatch(
            r"[^/\\\x00-\x1f]{1,160}\.vrm", name, re.I
        ):
            raise ValueError("Select a .vrm file with a filename without a directory.")
        meta = vrm_metadata(data)
        with self.store.lock:
            with self.store.connection() as db:
                if db.execute("SELECT COUNT(*) FROM avatar_models").fetchone()[0] >= 50:
                    raise ValueError("The library already contains 50 custom avatars.")
                item = self.store.files.save(name, data)
                identifier = uuid.uuid4().hex
                try:
                    db.execute(
                        "INSERT INTO avatar_models VALUES (?,?,?,?,?,?,?)",
                        (
                            identifier,
                            Path(name).stem,
                            item["path"],
                            item["size"],
                            item["sha256"],
                            json.dumps(meta, ensure_ascii=False),
                            datetime.now(timezone.utc).isoformat(),
                        ),
                    )
                except Exception:
                    self.store.files.remove(item["path"])
                    raise
            self.store.backup_safe()
            return identifier

    def select(self, identifier, *, keep_visualization=False):
        with self.store.lock:
            catalog = self.catalog()
            if identifier not in {item["id"] for item in catalog["items"]}:
                raise ValueError("Avatar not found.")
            if keep_visualization:
                if catalog["selected"] != JARVIS_ID or identifier == JARVIS_ID:
                    raise ValueError("Reload the avatar library before changing the VRM model.")
                self.store.patch_settings({"avatarLastVrm": identifier})
                return
            changes = {"avatarModel": identifier}
            if identifier == JARVIS_ID:
                changes["avatarLastVrm"] = catalog["selectedAvatar"]
            self.store.patch_settings(changes)

    def delete(self, identifier):
        if identifier in {item["id"] for item in bundled_avatars()}:
            raise ValueError("Bundled avatars cannot be deleted.")
        with self.store.lock:
            with self.store.connection() as db:
                row = db.execute(
                    "SELECT path FROM avatar_models WHERE id=?", (identifier,)
                ).fetchone()
                if not row:
                    raise ValueError("Avatar not found.")
                path = row["path"]
            changes = {}
            catalog = self.catalog()
            if catalog["selected"] == identifier:
                changes["avatarModel"] = "builtin"
            if catalog["selectedAvatar"] == identifier:
                changes["avatarLastVrm"] = "builtin"
            if changes:
                self.store.patch_settings(changes)
            with self.store.connection() as db:
                db.execute("DELETE FROM avatar_models WHERE id=?", (identifier,))
            self.store.files.remove(path)
            self.store.backup_safe()

    def thumbnail(self, identifier):
        if identifier.startswith("builtin"):
            item = next((item for item in bundled_avatars() if item["id"] == identifier), None)
            if not item or item.get("system"):
                raise ValueError("Avatar not found.")
            path = AVATAR_DIRECTORY / item["file"]
        else:
            with self.store.connection() as db:
                row = db.execute(
                    "SELECT path FROM avatar_models WHERE id = ?", (identifier,)
                ).fetchone()
            if row is None:
                raise ValueError("Avatar not found.")
            path = self.store.files.path(row["path"])
        with path.open("rb") as stream:
            return vrm_thumbnail(stream)

    def read(self, identifier):
        with self.store.lock, self.store.connection() as db:
            rows = list(db.execute("SELECT id,path,size,sha256 FROM avatar_models"))
            row = next((row for row in rows if row["id"] == identifier), None)
            if row is None:
                raise ValueError("Avatar not found.")
            return self.prepared(row, rows)[0]

    def save_camera(self, camera):
        with self.store.lock:
            self.store.patch_settings({"avatarCamera": camera})
