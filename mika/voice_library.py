"""Offline Piper catalog and bounded, verified model-file management."""

import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import threading
import uuid
from urllib.parse import quote
from urllib.request import urlopen

from mika.name_order import name_sort_key

CATALOG_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/voices.json"
MODEL_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
BUNDLED_CATALOG = Path(__file__).resolve().parents[1] / "data" / "piper-voices.json"
MAX_CATALOG_BYTES = 2_000_000
ID_PATTERN = re.compile(r"(cs_CZ|en_[A-Z]{2})-[a-z0-9_]{1,80}-(?:x_low|low|medium|high)")
MODEL_SUFFIXES = (".MODEL_CARD", ".onnx", ".onnx.json")


def managed_voice_files(directory):
    for path in directory.glob("*"):
        for suffix in MODEL_SUFFIXES:
            if path.name.endswith(suffix) and ID_PATTERN.fullmatch(path.name.removesuffix(suffix)):
                yield path
                break


class VoiceLibraryBusy(ValueError):
    pass


def validated_catalog(raw):
    if not isinstance(raw, dict) or len(raw) > 5000:
        raise ValueError("Invalid voice catalog.")
    result = {}
    for key, voice in raw.items():
        if not isinstance(voice, dict):
            raise ValueError("Invalid voice catalog.")
        if not isinstance(voice.get("language"), dict):
            raise ValueError("Invalid voice catalog.")
        if voice["language"].get("family") not in ("cs", "en"):
            continue
        if not isinstance(key, str) or not ID_PATTERN.fullmatch(key) or voice.get("key") != key:
            raise ValueError("Invalid voice catalog.")
        language = voice["language"]
        if not isinstance(language.get("code"), str) or not key.startswith(language["code"] + "-"):
            raise ValueError("Invalid voice catalog.")
        name, quality = voice.get("name"), voice.get("quality")
        if (
            not isinstance(name, str)
            or not re.fullmatch("[a-z0-9_]{1,80}", name)
            or quality not in ("x_low", "low", "medium", "high")
        ):
            raise ValueError("Invalid voice catalog.")
        if (
            key != language["code"] + "-" + name + "-" + quality
            or type(voice.get("num_speakers")) is not int
            or not 1 <= voice["num_speakers"] <= 10000
        ):
            raise ValueError("Invalid voice catalog.")
        expected = {
            key + ".onnx": 512 * 1024 * 1024,
            key + ".onnx.json": 2 * 1024 * 1024,
            "MODEL_CARD": 256 * 1024,
        }
        files = voice.get("files")
        if not isinstance(files, dict) or len(files) != 3:
            raise ValueError("Invalid voice catalog.")
        validated_files = {}
        prefix = f"{language['family']}/{language['code']}/{name}/{quality}/"
        for filename, limit in expected.items():
            path = prefix + filename
            item = files.get(path)
            if (
                not isinstance(item, dict)
                or type(item.get("size_bytes")) is not int
                or not 0 < item["size_bytes"] <= limit
                or not re.fullmatch("[0-9a-f]{32}", str(item.get("md5_digest", "")))
            ):
                raise ValueError("Invalid voice catalog.")
            validated_files[path] = {
                "size_bytes": item["size_bytes"],
                "md5_digest": item["md5_digest"],
            }
        result[key] = {
            "key": key,
            "name": name,
            "quality": quality,
            "num_speakers": voice["num_speakers"],
            "language": {"code": language["code"], "family": language["family"]},
            "files": validated_files,
        }
    if not result:
        raise ValueError("The voice catalog is empty.")
    return result


class VoiceLibrary:
    def __init__(self, directory, catalog_path=BUNDLED_CATALOG):
        self.directory = Path(directory)
        self.cache_path = self.directory / "voice-catalog.json"
        self.state_lock = threading.RLock()
        self.operation_lock = threading.Lock()
        self.operation = {
            "phase": "idle",
            "voice_id": None,
            "received": 0,
            "total": 0,
            "message": "",
        }
        self.items = validated_catalog(json.loads(Path(catalog_path).read_text(encoding="utf-8")))
        if self.cache_path.is_file():
            try:
                if self.cache_path.stat().st_size <= MAX_CATALOG_BYTES:
                    self.items = validated_catalog(
                        json.loads(self.cache_path.read_text(encoding="utf-8"))
                    )
            except (OSError, ValueError, TypeError):
                pass  # A damaged cache must not prevent offline startup.

    def item(self, identifier):
        if not isinstance(identifier, str) or not ID_PATTERN.fullmatch(identifier):
            raise ValueError("Choose an available voice.")
        with self.state_lock:
            item = self.items.get(identifier)
            if item is None:
                raise ValueError("Choose an available voice.")
            return item

    def installed(self, identifier):
        return all(
            (self.directory / (identifier + suffix)).is_file() for suffix in (".onnx", ".onnx.json")
        )

    def voices(self):
        with self.state_lock:
            items = list(self.items.values())
        result = []
        for item in items:
            identifier = item["key"]
            code = item["language"]["code"]
            quality = {"x_low": "Extra low", "low": "Low", "medium": "Medium", "high": "High"}[
                item["quality"]
            ]
            name = item["name"].replace("_", " ").title() + " · " + code + " · " + quality
            card = next(path for path in item["files"] if path.endswith("/MODEL_CARD"))
            result.append(
                {
                    "id": identifier,
                    "name": name,
                    "language": item["language"]["family"],
                    "language_code": code,
                    "quality": item["quality"],
                    "num_speakers": item["num_speakers"],
                    "size_bytes": sum(file["size_bytes"] for file in item["files"].values()),
                    "installed": self.installed(identifier),
                    "model_card_url": MODEL_BASE + quote(card, safe="/"),
                }
            )
        return sorted(
            result,
            key=lambda item: (item["language_code"], name_sort_key(item["name"]), item["id"]),
        )

    def catalog(self):
        with self.state_lock:
            operation = dict(self.operation)
        return {"voices": self.voices(), "operation": operation}

    def refresh(self):
        if not self.operation_lock.acquire(blocking=False):
            raise VoiceLibraryBusy("Another voice library operation is in progress.")
        temporary = None
        try:
            with urlopen(CATALOG_URL, timeout=30) as response:
                data = response.read(MAX_CATALOG_BYTES + 1)
            if len(data) > MAX_CATALOG_BYTES:
                raise ValueError("The voice catalog is too large.")
            items = validated_catalog(json.loads(data))
            with self.state_lock:
                items = {
                    **{key: item for key, item in self.items.items() if self.installed(key)},
                    **items,
                }
            self.directory.mkdir(parents=True, exist_ok=True)
            temporary = self.directory / (".voice-catalog-" + uuid.uuid4().hex + ".part")
            temporary.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
            os.replace(temporary, self.cache_path)
            with self.state_lock:
                self.items = items
            return self.catalog()
        finally:
            if temporary:
                temporary.unlink(missing_ok=True)
            self.operation_lock.release()

    def start_download(self, identifier):
        item = self.item(identifier)
        if not self.operation_lock.acquire(blocking=False):
            raise VoiceLibraryBusy("Another voice library operation is in progress.")
        try:
            if self.installed(identifier):
                raise ValueError("This voice is already installed.")
            with self.state_lock:
                self.operation = {
                    "phase": "downloading",
                    "voice_id": identifier,
                    "received": 0,
                    "total": sum(file["size_bytes"] for file in item["files"].values()),
                    "message": "Downloading voice data…",
                }
            worker = threading.Thread(target=self._download, args=(item,), daemon=True)
            worker.start()
        except Exception:
            with self.state_lock:
                self.operation.update(
                    phase="error", message="Could not start the voice download. Try again."
                )
            self.operation_lock.release()
            raise
        return self.catalog()

    def _download(self, item):
        staged = []
        published = []
        identifier = item["key"]
        received = 0
        try:
            self.directory.mkdir(parents=True, exist_ok=True)
            token = uuid.uuid4().hex
            # Publish the model last: a partial download is never selectable.
            paths = sorted(item["files"], key=lambda path: path.endswith(".onnx"))
            for path in paths:
                metadata = item["files"][path]
                filename = PurePosixPath(path).name
                if filename == "MODEL_CARD":
                    filename = identifier + ".MODEL_CARD"
                destination = self.directory / filename
                temporary = self.directory / (".voice-" + token + "-" + filename + ".part")
                staged.append((temporary, destination))
                digest = hashlib.md5()
                size = 0
                with (
                    urlopen(MODEL_BASE + quote(path, safe="/"), timeout=30) as response,
                    temporary.open("wb") as output,
                ):
                    while True:
                        block = response.read(256 * 1024)
                        if not block:
                            break
                        size += len(block)
                        if size > metadata["size_bytes"]:
                            raise ValueError(
                                "Voice download failed size or checksum verification. Refresh the catalog and try again."
                            )
                        output.write(block)
                        digest.update(block)
                        received += len(block)
                        with self.state_lock:
                            self.operation["received"] = received
                if size != metadata["size_bytes"] or digest.hexdigest() != metadata["md5_digest"]:
                    raise ValueError(
                        "Voice download failed size or checksum verification. Refresh the catalog and try again."
                    )
                if filename.endswith(".onnx.json") and not isinstance(
                    json.loads(temporary.read_text(encoding="utf-8")), dict
                ):
                    raise ValueError("Invalid voice configuration.")
            for temporary, destination in staged:
                os.replace(temporary, destination)
                published.append(destination)
            with self.state_lock:
                self.operation.update(phase="done", message="Voice data downloaded.")
        except Exception as error:
            for destination in published:
                try:
                    destination.unlink(missing_ok=True)
                except OSError:
                    pass
            message = (
                str(error)
                if isinstance(error, ValueError)
                else "Voice download failed. Check your connection and free disk space, then try again."
            )
            with self.state_lock:
                self.operation.update(phase="error", message=message)
        finally:
            for temporary, _ in staged:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    pass
            self.operation_lock.release()

    def delete(self, identifier, release=None):
        self.item(identifier)
        if not self.operation_lock.acquire(blocking=False):
            raise VoiceLibraryBusy("Another voice library operation is in progress.")
        try:
            if release:
                release()
            for suffix in MODEL_SUFFIXES:
                (self.directory / (identifier + suffix)).unlink(missing_ok=True)
            with self.state_lock:
                self.operation = {
                    "phase": "idle",
                    "voice_id": None,
                    "received": 0,
                    "total": 0,
                    "message": "Voice data deleted.",
                }
            return self.catalog()
        finally:
            self.operation_lock.release()
