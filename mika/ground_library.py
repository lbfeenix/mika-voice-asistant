"""Self-contained GLB supports stored with the user's backed-up assets."""

from datetime import datetime, timezone
import json
from pathlib import PurePosixPath
import re
import struct
import uuid

from mika.bundled_assets import asset_catalog, asset_path, require_custom

MAX_GROUND_BYTES = 50 * 1024 * 1024


def validate_ground(data):
    if not 20 <= len(data) <= MAX_GROUND_BYTES:
        raise ValueError("Select a self-contained GLB model up to 50 MiB.")
    magic, version, length = struct.unpack_from("<4sII", data)
    if magic != b"glTF" or version != 2 or length != len(data):
        raise ValueError("The file is not valid binary glTF 2.0.")
    offset, document = 12, None
    while offset < length:
        if offset + 8 > length:
            raise ValueError("Incomplete GLB chunk.")
        size, kind = struct.unpack_from("<II", data, offset)
        offset += 8
        if size % 4 or offset + size > length:
            raise ValueError("Invalid GLB chunk length.")
        if document is None:
            if kind != 0x4E4F534A or size > 4 * 1024 * 1024:
                raise ValueError("The GLB JSON chunk is missing or too large.")
            try:
                document = json.loads(data[offset : offset + size])
            except (ValueError, UnicodeError, RecursionError):
                raise ValueError("Invalid GLB JSON chunk.") from None
        elif kind == 0x4E4F534A:
            raise ValueError("GLB contains multiple JSON chunks.")
        offset += size
    if (
        not isinstance(document, dict)
        or not isinstance(document.get("asset"), dict)
        or document["asset"].get("version") != "2.0"
        or not document.get("meshes")
    ):
        raise ValueError("The GLB model must contain glTF 2.0 mesh geometry.")
    stack = [(document, 0)]
    while stack:
        value, depth = stack.pop()
        if depth > 64:
            raise ValueError("The GLB structure is too deeply nested.")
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
                    raise ValueError("Embed all textures and buffers in the GLB file.")
                stack.append((item, depth + 1))
        elif isinstance(value, list):
            stack.extend((item, depth + 1) for item in value)


class GroundLibrary:
    def __init__(self, store):
        self.store = store

    def catalog(self):
        items = asset_catalog("grounds")
        for item in items:
            validate_ground(asset_path("grounds", item["file"]).read_bytes())
        with self.store.connection() as db:
            return {
                "items": items
                + [
                    dict(row)
                    for row in db.execute(
                        "SELECT id,name FROM ground_models ORDER BY created_at,id"
                    )
                ]
            }

    def upload(self, name, data):
        if (
            not isinstance(name, str)
            or not re.fullmatch(r"[^/\\\x00-\x1f]{1,180}", name)
            or PurePosixPath(name).suffix.lower() != ".glb"
        ):
            raise ValueError("Select a GLB model filename.")
        validate_ground(data)
        with self.store.lock:
            with self.store.connection() as db:
                if db.execute("SELECT COUNT(*) FROM ground_models").fetchone()[0] >= 50:
                    raise ValueError("The library already contains 50 custom pedestals.")
                item = self.store.files.save(name, data)
                identifier = uuid.uuid4().hex
                try:
                    db.execute(
                        "INSERT INTO ground_models VALUES (?,?,?,?,?,?)",
                        (
                            identifier,
                            name,
                            item["path"],
                            item["size"],
                            item["sha256"],
                            datetime.now(timezone.utc).isoformat(),
                        ),
                    )
                except Exception:
                    self.store.files.remove(item["path"])
                    raise
            self.store.backup_safe()
        return identifier

    def read(self, identifier):
        if isinstance(identifier, str) and identifier.startswith("builtin-"):
            item = next(
                (item for item in asset_catalog("grounds") if item["id"] == identifier), None
            )
            if item is None:
                raise ValueError("Unknown bundled pedestal.")
            data = asset_path("grounds", item["file"]).read_bytes()
            validate_ground(data)
            return data
        if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
            raise ValueError("Unknown custom pedestal.")
        with self.store.connection() as db:
            row = db.execute("SELECT * FROM ground_models WHERE id=?", (identifier,)).fetchone()
            if row is None:
                raise ValueError("Unknown custom pedestal.")
            return self.store.files.read(dict(row))

    def delete(self, identifier):
        require_custom(identifier)
        with self.store.lock:
            self.read(identifier)
            if self.store.effective_settings()["avatarGroundModel"] == identifier:
                self.store.patch_settings({"avatarGroundModel": "", "avatarGround": "none"})
            with self.store.connection() as db:
                db.execute("DELETE FROM ground_models WHERE id=?", (identifier,))
            self.store.backup_safe()
