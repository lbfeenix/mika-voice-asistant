"""Local background image library backed by immutable, included-in-backup files."""

from datetime import datetime, timezone
from pathlib import PurePosixPath
import re
import uuid

from mika.bundled_assets import asset_catalog, asset_path, require_custom

MAX_IMAGE_BYTES = 20 * 1024 * 1024


class DisplayImages:
    def __init__(self, store):
        self.store = store

    def catalog(self):
        with self.store.connection() as db:
            return {
                "items": asset_catalog("backgrounds")
                + [
                    dict(row)
                    for row in db.execute(
                        "SELECT id,name FROM display_images ORDER BY created_at,id"
                    )
                ]
            }

    def upload(self, name, data):
        if not isinstance(name, str) or not re.fullmatch(r"[^/\\\x00-\x1f]{1,180}", name):
            raise ValueError("Invalid image filename.")
        suffix = PurePosixPath(name).suffix.lower()
        mime = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
        }.get(suffix)
        valid = (
            data.startswith(b"\x89PNG\r\n\x1a\n")
            if suffix == ".png"
            else data.startswith(b"\xff\xd8\xff")
            if suffix in (".jpg", ".jpeg")
            else data[:4] == b"RIFF" and data[8:12] == b"WEBP"
            if suffix == ".webp"
            else False
        )
        if not mime or not valid or not 0 < len(data) <= MAX_IMAGE_BYTES:
            raise ValueError("Select a PNG, JPG or WebP image up to 20 MiB.")
        with self.store.lock:
            with self.store.connection() as db:
                if db.execute("SELECT COUNT(*) FROM display_images").fetchone()[0] >= 50:
                    raise ValueError("The library already contains 50 background images.")
                item = self.store.files.save(name, data)
                identifier = uuid.uuid4().hex
                try:
                    db.execute(
                        "INSERT INTO display_images VALUES (?,?,?,?,?,?,?)",
                        (
                            identifier,
                            name,
                            item["path"],
                            item["size"],
                            item["sha256"],
                            mime,
                            datetime.now(timezone.utc).isoformat(),
                        ),
                    )
                except Exception:
                    self.store.files.remove(item["path"])
                    raise
            self.store.backup_safe()
        return identifier

    def read(self, identifier):
        item = next(
            (item for item in asset_catalog("backgrounds") if item["id"] == identifier), None
        )
        if item:
            path = asset_path("backgrounds", item["file"])
            mime = {
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".webp": "image/webp",
            }[path.suffix.lower()]
            return path.read_bytes(), mime
        if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
            raise ValueError("Unknown background image.")
        with self.store.connection() as db:
            row = db.execute("SELECT * FROM display_images WHERE id=?", (identifier,)).fetchone()
            if row is None:
                raise ValueError("Unknown background image.")
            return self.store.files.read(dict(row)), row["mime"]

    def delete(self, identifier):
        require_custom(identifier)
        with self.store.lock:
            self.read(identifier)
            if self.store.effective_settings()["avatarBackgroundImage"] == identifier:
                self.store.patch_settings({"avatarBackgroundImage": ""})
            with self.store.connection() as db:
                db.execute("DELETE FROM display_images WHERE id=?", (identifier,))
            # Unreferenced immutable files are collected on the next startup.
            self.store.backup_safe()
