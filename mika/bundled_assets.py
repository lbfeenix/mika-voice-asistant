"""Read-only distribution catalogs, separate from writable user libraries."""

import json
from pathlib import Path
import re

PROJECT_ROOT = Path(__file__).resolve().parent.parent
KINDS = {
    "backgrounds": {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
    },
    "animations": {".vrma": "model/gltf-binary"},
    "sounds": {".wav": "audio/wav"},
    "grounds": {".glb": "model/gltf-binary"},
}
LIMITS = {
    "backgrounds": 20 * 1024 * 1024,
    "animations": 10 * 1024 * 1024,
    "sounds": 4 * 1024 * 1024,
    "grounds": 50 * 1024 * 1024,
}
BUNDLED_ID = r"builtin-[a-z0-9][a-z0-9_-]{0,55}"


def asset_path(kind, filename, project_root=None):
    root = ((project_root or PROJECT_ROOT) / "web/assets" / kind).resolve()
    if (
        kind not in KINDS
        or not isinstance(filename, str)
        or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_./-]*", filename)
        or any(part in ("", ".", "..") for part in filename.split("/"))
    ):
        raise ValueError("Invalid bundled asset path.")
    path = (root / filename).resolve()
    if not path.is_relative_to(root) or path.suffix.lower() not in KINDS[kind]:
        raise ValueError("Invalid bundled asset path.")
    return path


def asset_catalog(kind, project_root=None):
    if kind not in KINDS:
        raise ValueError("Unknown bundled asset catalog.")
    root = project_root or PROJECT_ROOT
    path = root / "web/assets" / kind / "catalog.json"
    if not path.exists():
        return []
    if path.stat().st_size > 1024 * 1024:
        raise ValueError("Bundled asset catalog is too large.")
    document = json.loads(path.read_text(encoding="utf-8"))
    entries = document.get(kind) if isinstance(document, dict) else None
    if not isinstance(entries, list) or len(entries) > 200:
        raise ValueError("Invalid bundled asset catalog.")
    items, identifiers = [], set()
    for entry in entries:
        if (
            not isinstance(entry, dict)
            or any(
                not isinstance(entry.get(key), str) or not entry[key].strip()
                for key in ("id", "name", "file", "author", "license", "source")
            )
            or not re.fullmatch(BUNDLED_ID, entry["id"])
            or entry["id"] in identifiers
        ):
            raise ValueError("Invalid bundled asset metadata.")
        file = asset_path(kind, entry["file"], root)
        if not file.is_file() or not 0 < file.stat().st_size <= LIMITS[kind]:
            raise ValueError("Bundled asset is missing or too large.")
        identifiers.add(entry["id"])
        items.append({**entry, "builtin": True, "url": "/assets/" + kind + "/" + entry["file"]})
    return items


def require_custom(identifier):
    if isinstance(identifier, str) and identifier.startswith("builtin-"):
        raise ValueError("Bundled assets cannot be modified.")
