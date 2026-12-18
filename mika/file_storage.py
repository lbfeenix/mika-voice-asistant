"""Immutable local files, safe relative paths and incremental backup objects."""

from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import uuid
import zipfile


def digest(data):
    return hashlib.sha256(data).hexdigest()


def atomic_bytes(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp-" + uuid.uuid4().hex)
    try:
        with temporary.open("xb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


class DiskFiles:
    def __init__(self, directory):
        self.directory = Path(directory).resolve()
        self.root = (self.directory / "files").resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def path(self, relative):
        if not isinstance(relative, str) or not relative.startswith("files/"):
            raise ValueError("Invalid attachment path.")
        path = (self.directory / relative).resolve()
        if not path.is_relative_to(self.root) or path == self.root:
            raise ValueError("The attachment path is outside the storage directory.")
        return path

    def save(self, name, data):
        stamp = datetime.now(timezone.utc)
        suffix = Path(name).suffix.lower()
        if not re.fullmatch(r"\.[a-z0-9]{1,10}", suffix):
            suffix = ".bin"
        relative = "files/" + stamp.strftime("%Y/%m/%Y%m%dT%H%M%S%fZ_") + uuid.uuid4().hex + suffix
        path = self.path(relative)
        atomic_bytes(path, data)
        checksum = digest(data)
        if digest(path.read_bytes()) != checksum:
            raise OSError("Could not verify the saved attachment.")
        return {"path": relative, "size": len(data), "sha256": checksum}

    def read(self, item):
        data = self.path(item["path"]).read_bytes()
        if len(data) != item["size"] or digest(data) != item["sha256"]:
            raise OSError("The attachment is corrupt or was modified outside the app.")
        return data

    def remove(self, relative):
        # path() resolves and verifies the target before every file deletion.
        self.path(relative).unlink(missing_ok=True)

    def collect(self, referenced):
        owned = re.compile(r"\d{8}T\d{12}Z_[0-9a-f]{32}\.[a-z0-9]{1,10}(?:\.tmp-[0-9a-f]{32})?")
        for path in self.root.glob("*/*/*"):
            if path.is_file() and owned.fullmatch(path.name):
                relative = path.relative_to(self.directory).as_posix()
                if relative not in referenced:
                    self.remove(relative)


def file_manifest(connection):
    query = "SELECT id,path,size,sha256 FROM attachments"
    if connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='avatar_models'"
    ).fetchone():
        query += " UNION ALL SELECT id,path,size,sha256 FROM avatar_models"
    if connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='avatar_animations'"
    ).fetchone():
        query += " UNION ALL SELECT id,path,size,sha256 FROM avatar_animations"
    if connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='display_images'"
    ).fetchone():
        query += " UNION ALL SELECT id,path,size,sha256 FROM display_images"
    if connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='ground_models'"
    ).fetchone():
        query += " UNION ALL SELECT id,path,size,sha256 FROM ground_models"
    return [dict(zip(("id", "path", "size", "sha256"), row)) for row in connection.execute(query)]


def backup_files(directory, connection, config, files, retain_dates=7):
    """Publish an atomic ZIP snapshot referring to immutable, shared SHA-256 objects."""
    if type(retain_dates) is not int or not 1 <= retain_dates <= 365:
        raise ValueError("Invalid backup retention count.")
    directory = Path(directory)
    folder = directory / "backups"
    objects = folder / "objects"
    objects.mkdir(parents=True, exist_ok=True)
    manifest = file_manifest(connection)
    for item in manifest:
        target = objects / item["sha256"]
        if not target.exists():
            atomic_bytes(target, files.read(item))
    name = datetime.now().strftime("%Y-%m-%d") + ".zip"
    database = folder / ("snapshot-" + uuid.uuid4().hex + ".sqlite3.tmp")
    temporary = folder / (name + ".tmp")
    try:
        target = sqlite3.connect(database)
        try:
            connection.backup(target)
        finally:
            target.close()
        with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.write(database, "conversations.sqlite3")
            archive.writestr("config.json", json.dumps(config, ensure_ascii=False, indent=2))
            archive.writestr("files.json", json.dumps({"version": 1, "files": manifest}, indent=2))
        os.replace(temporary, folder / name)
    finally:
        database.unlink(missing_ok=True)
        temporary.unlink(missing_ok=True)
    # Retain the configured number of dates, including old SQLite snapshots.
    dates = sorted(
        {
            p.name[:10]
            for p in folder.iterdir()
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}\.(?:zip|sqlite3)", p.name)
        },
        reverse=True,
    )
    for day in dates[retain_dates:]:
        for suffix in (".zip", ".sqlite3", ".config.json"):
            (folder / (day + suffix)).unlink(missing_ok=True)
    referenced = set()
    # If any retained manifest is unreadable, stop cleanup rather than deleting objects.
    for path in folder.glob("????-??-??.zip"):
        try:
            with zipfile.ZipFile(path) as archive:
                referenced.update(
                    item["sha256"] for item in json.loads(archive.read("files.json"))["files"]
                )
        except (zipfile.BadZipFile, ValueError, KeyError):
            raise OSError(
                "Could not read an older backup; shared-file cleanup was stopped."
            ) from None
    for path in objects.iterdir():
        if re.fullmatch(r"[0-9a-f]{64}", path.name) and path.name not in referenced:
            path.unlink()
    return name


def restore_backup(backup_directory, name, destination):
    """Restore into an empty destination only; never overwrite the running installation."""
    backup_directory, destination = Path(backup_directory).resolve(), Path(destination).resolve()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}\.zip", name):
        raise ValueError("Select a daily ZIP backup.")
    if destination.exists() and any(destination.iterdir()):
        raise ValueError("The destination directory must be empty.")
    destination.mkdir(parents=True, exist_ok=True)
    files = DiskFiles(destination)
    with zipfile.ZipFile(backup_directory / name) as archive:
        manifest = json.loads(archive.read("files.json"))
        for item in manifest["files"]:
            checksum = item["sha256"]
            if not re.fullmatch(r"[0-9a-f]{64}", checksum):
                raise ValueError("Invalid checksum in the backup.")
            data = (backup_directory / "objects" / checksum).read_bytes()
            if len(data) != item["size"] or digest(data) != checksum:
                raise ValueError("Attachment content in the backup does not match its checksum.")
            atomic_bytes(files.path(item["path"]), data)
        # Fixed member names; never extract paths supplied by a ZIP archive.
        atomic_bytes(destination / "conversations.sqlite3", archive.read("conversations.sqlite3"))
        atomic_bytes(destination / "config.json", archive.read("config.json"))
    connection = sqlite3.connect(destination / "conversations.sqlite3")
    try:
        if connection.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError("The backup database failed integrity checks.")
        expected = {
            item["id"]: (item["path"], item["size"], item["sha256"])
            for item in file_manifest(connection)
        }
        actual = {
            item["id"]: (item["path"], item["size"], item["sha256"]) for item in manifest["files"]
        }
        if expected != actual:
            raise ValueError("The file manifest does not match the database.")
    finally:
        connection.close()
