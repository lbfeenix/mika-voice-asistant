"""Verified XTTS model resources, independent of PyTorch and the hub SDK."""

import hashlib
import json
import os
from pathlib import Path
import re
import uuid
from urllib.parse import quote
from urllib.request import urlopen

REQUIRED_FILES = {"config.json", "vocab.json", "model.pth", "speakers_xtts.pth", "LICENSE.txt"}


def manifest(root):
    document = json.loads((Path(root) / "data/xtts-model.json").read_text(encoding="utf-8"))
    if (
        not isinstance(document.get("repository"), str)
        or not re.fullmatch(
            r"[A-Za-z0-9][A-Za-z0-9_.-]*/[A-Za-z0-9][A-Za-z0-9_.-]*", document["repository"]
        )
        or not isinstance(document.get("revision"), str)
        or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", document["revision"])
    ):
        raise ValueError("Invalid XTTS model source.")
    files = document.get("files")
    if not isinstance(files, dict) or not REQUIRED_FILES <= files.keys() or len(files) > 30:
        raise ValueError("Invalid XTTS model resources.")
    for name, item in files.items():
        if (
            not isinstance(name, str)
            or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,120}", name)
            or not isinstance(item, dict)
            or type(item.get("size_bytes")) is not int
            or not 0 < item["size_bytes"] <= 5 * 1024**3
            or not re.fullmatch(r"[a-f0-9]{64}", str(item.get("sha256", "")))
        ):
            raise ValueError("Invalid XTTS model resource metadata.")
    return document


def download(root, directory, progress):
    document = manifest(root)
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    incomplete = directory / ".voice-download-incomplete"
    incomplete.write_text("Pending verified voice installation.\n", encoding="utf-8")
    total = sum(item["size_bytes"] for item in document["files"].values())
    received = 0
    staged = []
    try:
        for name, item in sorted(
            document["files"].items(), key=lambda pair: pair[0] == "model.pth"
        ):
            destination = directory / name
            if destination.is_file() and destination.stat().st_size == item["size_bytes"]:
                with destination.open("rb") as source:
                    digest = hashlib.file_digest(source, "sha256").hexdigest()
                if digest == item["sha256"]:
                    received += item["size_bytes"]
                    progress(received, total, "Verifying cached voice model…")
                    continue
            temporary = directory / (".download-" + uuid.uuid4().hex + ".part")
            staged.append((temporary, destination))
            url = (
                "https://huggingface.co/"
                + document["repository"]
                + "/resolve/"
                + quote(document["revision"], safe="")
                + "/"
                + quote(name, safe="")
            )
            size, digest = 0, hashlib.sha256()
            with urlopen(url, timeout=30) as response, temporary.open("wb") as target:
                while True:
                    block = response.read(256 * 1024)
                    if not block:
                        break
                    size += len(block)
                    if size > item["size_bytes"]:
                        raise ValueError("Voice model download failed size verification.")
                    digest.update(block)
                    target.write(block)
                    received += len(block)
                    progress(received, total, "Downloading voice model…")
            if size != item["size_bytes"] or digest.hexdigest() != item["sha256"]:
                raise ValueError(
                    "Voice model download failed checksum verification. Please try again."
                )
        # Publish weights last. No partially downloaded model becomes selectable.
        for temporary, destination in staged:
            os.replace(temporary, destination)
        incomplete.unlink()
    finally:
        for temporary, _ in staged:
            temporary.unlink(missing_ok=True)


def removal_targets(root, directory):
    directory = Path(directory).resolve()
    managed = (Path(root) / "models").resolve()
    if not directory.is_relative_to(managed) or directory == managed:
        raise ValueError(
            "Automatic cleanup only removes XTTS models inside the project models folder."
        )
    targets = [directory / name for name in manifest(root)["files"]] + [
        directory / ".voice-download-incomplete"
    ]
    if any(path.resolve().parent != directory for path in targets):
        raise ValueError("Voice model cleanup cannot follow links outside its model directory.")
    return targets


def remove(root, directory):
    for path in removal_targets(root, directory):
        path.unlink(missing_ok=True)
