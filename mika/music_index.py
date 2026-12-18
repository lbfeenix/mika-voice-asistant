"""Persist a searchable snapshot of the configured music library."""

from contextlib import closing
import json
import logging
from pathlib import Path
import random
import re
import sqlite3
import threading
import time

from mika.music_library import (
    MusicLibraryError,
    directory_entries,
    read_track_tags,
    searchable_name,
    selected_directory,
    track_path,
    track_signature,
)
from mika.name_order import name_sort_key


REFRESH_SECONDS = 30 * 60
RETRY_SECONDS = 60
logger = logging.getLogger(__name__)


def artist_words(value):
    return tuple(re.findall(r"[^\W_]+", searchable_name(value)))


def artist_match(query, words, *, exact=False):
    if len(words) < len(query) or (exact and len(query) != len(words)):
        return None
    inflected = None
    for offset in range(len(words) - len(query) + 1):
        candidate = words[offset : offset + len(query)]
        if query == candidate:
            return 0, " ".join(candidate)
        # Czech inflection of names such as Dvořák -> Dvořáka and Mike -> Mikea or Mika.
        if all(
            spoken == name
            or (
                len(name) >= 4
                and (
                    spoken in {name + "a", name + "e", name + "ovi"}
                    or (len(query) > 1 and name.endswith("e") and spoken == name[:-1] + "a")
                )
            )
            for spoken, name in zip(query, candidate)
        ):
            inflected = (1, " ".join(candidate))
    return inflected


class MusicIndex:
    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.jobs = {}
        self.failures = {}
        with closing(self.connect()) as db, db:
            db.executescript(
                """
                PRAGMA journal_mode = WAL;
                CREATE TABLE IF NOT EXISTS library (
                    root TEXT PRIMARY KEY, updated REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS folder (
                    root TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
                    search_name TEXT NOT NULL, PRIMARY KEY (root, id)
                );
                CREATE TABLE IF NOT EXISTS file (
                    root TEXT NOT NULL, id TEXT NOT NULL, folder TEXT NOT NULL,
                    name TEXT NOT NULL, search_name TEXT NOT NULL, mp3 INTEGER NOT NULL,
                    modified INTEGER NOT NULL, size INTEGER NOT NULL, tags TEXT,
                    PRIMARY KEY (root, id)
                );
                CREATE INDEX IF NOT EXISTS file_parent ON file (root, folder);
                """
            )

    def connect(self):
        return sqlite3.connect(self.path, timeout=15)

    def status(self, root, *, refresh=False):
        key = str(root)
        with self.lock:
            with closing(self.connect()) as db:
                row = db.execute("SELECT updated FROM library WHERE root = ?", (key,)).fetchone()
            updated = row[0] if row else 0
            failed_at, error = self.failures.get(key, (0, ""))
            now = time.time()
            if key not in self.jobs and (
                refresh or (now - updated >= REFRESH_SECONDS and now - failed_at >= RETRY_SECONDS)
            ):
                self.failures.pop(key, None)
                self.jobs[key] = {"phase": "names", "processed": 0, "total": 0}
                threading.Thread(target=self.build, args=(root, row is None), daemon=True).start()
                error = ""
            return {
                "ready": bool(updated),
                "updated": updated or None,
                "running": key in self.jobs,
                "error": error,
                **self.jobs.get(key, {}),
            }

    def snapshot(self, root):
        with closing(self.connect()) as db:
            cached = {
                identifier: (modified, size, tags)
                for identifier, modified, size, tags in db.execute(
                    "SELECT id, modified, size, tags FROM file WHERE root = ? AND mp3 = 1",
                    (str(root),),
                )
            }
        folders, files = [], []
        pending = [root]
        while pending:
            folder = pending.pop()
            identifier = "" if folder == root else folder.relative_to(root).as_posix()
            name = folder.name or folder.anchor
            try:
                selected_directory(root, identifier)
                entries = list(
                    directory_entries(
                        folder,
                        lambda entry: (
                            entry.is_dir(follow_symlinks=False)
                            or entry.is_file(follow_symlinks=False)
                        ),
                    )
                )
            except (FileNotFoundError, NotADirectoryError, MusicLibraryError):
                if folder == root:
                    raise
                continue
            folders.append((identifier, name, searchable_name(name)))
            for entry in entries:
                path = Path(entry.path)
                if entry.is_dir(follow_symlinks=False):
                    pending.append(path)
                    continue
                try:
                    info = entry.stat(follow_symlinks=False)
                except FileNotFoundError:
                    continue
                file_id = path.relative_to(root).as_posix()
                mp3 = path.suffix.lower() == ".mp3"
                modified, size, tags = cached.get(file_id, (None, None, None))
                if (modified, size) != (info.st_mtime_ns, info.st_size):
                    tags = None
                files.append(
                    (
                        file_id,
                        identifier,
                        entry.name,
                        searchable_name(entry.name),
                        mp3,
                        info.st_mtime_ns,
                        info.st_size,
                        tags,
                    )
                )
        return folders, files

    def publish(self, root, folders, files, updated):
        with closing(self.connect()) as db, db:
            db.execute("DELETE FROM folder WHERE root = ?", (root,))
            db.execute("DELETE FROM file WHERE root = ?", (root,))
            db.executemany(
                "INSERT INTO folder VALUES (?, ?, ?, ?)", ((root, *row) for row in folders)
            )
            db.executemany(
                "INSERT INTO file VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                ((root, *row) for row in files),
            )
            db.execute("INSERT OR REPLACE INTO library VALUES (?, ?)", (root, updated))

    def build(self, root, initial):
        key = str(root)
        try:
            folders, files = self.snapshot(root)
            if initial:
                self.publish(key, folders, files, 0)
            pending = [index for index, row in enumerate(files) if row[4] and row[-1] is None]
            with self.lock:
                self.jobs[key].update(phase="metadata", processed=0, total=len(pending))
            for processed, index in enumerate(pending, 1):
                row = files[index]
                files[index] = (*row[:-1], json.dumps(read_track_tags(root, row[0])))
                if processed % 24 == 0:
                    with self.lock:
                        self.jobs[key]["processed"] = processed
            self.publish(key, folders, files, time.time())
        except (OSError, sqlite3.Error, ValueError, RuntimeError) as error:
            logger.warning("Could not index the music directory.", exc_info=True)
            with self.lock:
                message = (
                    str(error)
                    if isinstance(error, MusicLibraryError)
                    else ("The music index could not be refreshed.")
                )
                self.failures[key] = (time.time(), message)
        finally:
            with self.lock:
                self.jobs.pop(key, None)

    def search(self, root, query):
        term = searchable_name(query.strip())
        if not term:
            return []
        key = str(root)
        with closing(self.connect()) as db:
            return [
                {"id": identifier, "name": name}
                for identifier, name in db.execute(
                    """
                    SELECT id, name FROM folder WHERE root = ? AND instr(search_name, ?) > 0
                    UNION
                    SELECT folder.id, folder.name FROM folder
                    JOIN file ON file.root = folder.root AND file.folder = folder.id
                    WHERE folder.root = ? AND instr(file.search_name, ?) > 0
                    """,
                    (key, term, key, term),
                )
            ]

    def metadata(self, root, folder, files):
        placeholders = ",".join("?" for _ in files)
        with closing(self.connect()) as db:
            found = dict(
                db.execute(
                    f"SELECT name, tags FROM file WHERE root = ? AND folder = ? AND name IN ({placeholders})",
                    (str(root), folder, *files),
                )
            )
        return {name: json.loads(found.get(name) or "{}") for name in files}

    def pick_artist(self, root, name, secret):
        query = artist_words(name)
        if not query:
            return {}
        key = str(root)
        # A rough prefilter keeps punctuation and Czech endings out of the SQL matching rules.
        anchor = query[-1][: max(1, len(query[-1]) - 3)]

        def available_file(identifiers):
            # The index can be older than the filesystem.
            for identifier in random.sample(list(identifiers), min(12, len(identifiers))):
                signature = track_signature(secret, root, identifier)
                try:
                    track_path(root, identifier, signature, secret)
                except (OSError, ValueError, RuntimeError):
                    continue
                return identifier
            return None

        def pick_file(files):
            if identifier := available_file(files):
                return {"track": identifier, "folder": files[identifier]}
            return {}

        direct_folders = set()

        def pick_folder(files):
            by_folder = {}
            for identifier, folder in files.items():
                by_folder.setdefault(folder, []).append(identifier)
            for folder in sorted(
                by_folder,
                key=lambda path: (
                    path not in direct_folders,
                    tuple(map(name_sort_key, path.split("/"))),
                    path,
                ),
            ):
                if available_file(by_folder[folder]):
                    return {"folder": folder}
            return {}

        def choose(candidates, pick=pick_file):
            for rank in (0, 1):
                matches = {}
                for (score, artist), (label, files) in candidates.items():
                    if score != rank:
                        continue
                    if selection := pick(files):
                        matches[artist] = (label, selection)
                if len(matches) > 1:
                    return {"matches": sorted(label for label, _ in matches.values())[:5]}
                if matches:
                    return next(iter(matches.values()))[1]
            return {}

        with closing(self.connect()) as db:
            db.execute("BEGIN")
            candidates = {}
            for folder, label in db.execute(
                "SELECT id, name FROM folder WHERE root = ? AND instr(search_name, ?) > 0",
                (key, anchor),
            ):
                match = artist_match(query, artist_words(label), exact=True)
                if match is not None:
                    direct_folders.add(folder)
                    rows = db.execute(
                        """
                        SELECT id, folder FROM file WHERE root = ? AND mp3 = 1
                        AND (? = '' OR folder = ? OR instr(folder, ? || '/') = 1)
                        """,
                        (key, folder, folder, folder),
                    )
                    candidates.setdefault(match, (label, {}))[1].update(rows)
            if result := choose(candidates, pick_folder):
                return result

            candidates.clear()
            for identifier, folder, filename in db.execute(
                "SELECT id, folder, name FROM file WHERE root = ? AND mp3 = 1 AND instr(search_name, ?) > 0",
                (key, anchor),
            ):
                match = artist_match(query, artist_words(Path(filename).stem))
                if match is not None:
                    candidates.setdefault(match, (match[1], {}))[1][identifier] = folder
            if result := choose(candidates):
                return result

            candidates.clear()
            for identifier, folder, tags in db.execute(
                "SELECT id, folder, tags FROM file WHERE root = ? AND mp3 = 1 AND tags IS NOT NULL",
                (key,),
            ):
                artist = json.loads(tags).get("artist", "")
                match = artist_match(query, artist_words(artist), exact=True)
                if match is not None:
                    candidates.setdefault(match, (artist, {}))[1][identifier] = folder
            return choose(candidates)
