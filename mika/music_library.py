"""Browse and stream MP3 files within the configured music directory."""

import hmac
import os
from pathlib import Path
import re
import stat
import unicodedata


class MusicLibraryError(ValueError):
    pass


def music_root(directory):
    if not isinstance(directory, str) or not directory:
        raise MusicLibraryError("Set an absolute music directory in Music playback settings.")
    path = Path(directory)
    if not path.is_absolute():
        raise MusicLibraryError("Set an absolute music directory in Music playback settings.")
    root = path.resolve(strict=True)
    if not root.is_dir():
        raise MusicLibraryError("The music directory is unavailable.")
    return root


def library_path(root, relative):
    parts = relative.split("/") if relative else []
    if any(part in {"", ".", ".."} or any(char in part for char in "\\:\x00") for part in parts):
        raise MusicLibraryError("The requested music path is unavailable.")
    candidate = root.joinpath(*parts)
    if candidate.resolve(strict=True) != candidate:
        raise MusicLibraryError("The requested music path is unavailable.")
    return candidate


def selected_directory(root, directory):
    selected = library_path(root, directory)
    if not selected.is_dir():
        raise MusicLibraryError("The selected music directory is unavailable.")
    return selected


def directory_entries(directory, matches):
    with os.scandir(directory) as entries:
        for entry in entries:
            try:
                if not matches(entry):
                    continue
                mode = entry.stat(follow_symlinks=False)
            except FileNotFoundError:
                continue
            if not getattr(mode, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                yield entry


def folder_entry(root, entry):
    return {"id": Path(entry.path).relative_to(root).as_posix(), "name": entry.name}


def folders(root, directory):
    return [
        folder_entry(root, entry)
        for entry in directory_entries(
            selected_directory(root, directory), lambda entry: entry.is_dir(follow_symlinks=False)
        )
    ]


def searchable_name(name):
    return "".join(
        char
        for char in unicodedata.normalize("NFD", name.casefold())
        if not unicodedata.combining(char)
    )


def track_signature(secret, root, identifier):
    return hmac.digest(secret.encode(), f"music\0{root}\0{identifier}".encode(), "sha256").hex()


def tracks(root, directory, secret):
    selected = selected_directory(root, directory)
    items = []
    for entry in directory_entries(
        selected,
        lambda entry: (
            Path(entry.name).suffix.lower() == ".mp3" and entry.is_file(follow_symlinks=False)
        ),
    ):
        identifier = Path(entry.path).relative_to(root).as_posix()
        items.append(
            {
                "id": identifier,
                "file": entry.name,
                "signature": track_signature(secret, root, identifier),
            }
        )
    return items


def metadata_request(root, request):
    if (
        set(request) != {"folder", "files"}
        or not isinstance(request["folder"], str)
        or not isinstance(request["files"], list)
        or not 1 <= len(request["files"]) <= 32
        or not all(
            isinstance(name, str)
            and not any(char in name for char in "/\\:\x00")
            and Path(name).suffix.lower() == ".mp3"
            for name in request["files"]
        )
    ):
        raise MusicLibraryError("Invalid music metadata request.")
    selected_directory(root, request["folder"])
    return request["folder"], request["files"]


def read_track_tags(root, identifier):
    try:
        from tinytag import TinyTag, TinyTagException
    except ImportError as error:
        raise MusicLibraryError("Install the updated requirements to read MP3 files.") from error
    try:
        tags = TinyTag.get(library_path(root, identifier), duration=False)
    except (OSError, MusicLibraryError, TinyTagException):
        return {}
    item = {}
    for key in ("album", "artist", "title"):
        value = getattr(tags, key)
        if value:
            item[key] = value.strip()[:1024]
    year = re.match(r"[0-9]{4}(?![0-9])", (tags.year or "").strip())
    if year:
        item["year"] = year[0]
    return item


def track_path(root, identifier, signature, secret):
    if not hmac.compare_digest(
        signature.encode(), track_signature(secret, root, identifier).encode()
    ):
        raise MusicLibraryError("The requested music file is unavailable.")
    path = library_path(root, identifier)
    if path.suffix.lower() != ".mp3" or not path.is_file():
        raise MusicLibraryError("The requested music file is unavailable.")
    return path


def byte_range(header, size):
    if not header:
        return 0, size
    match = re.fullmatch(r"bytes=([0-9]{0,20})-([0-9]{0,20})", header.strip())
    if not match or not size:
        raise ValueError("Invalid byte range.")
    first, last = match.groups()
    if not first:
        if not last or not int(last):
            raise ValueError("Invalid byte range.")
        return max(0, size - int(last)), size
    start = int(first)
    end = min(size, int(last) + 1) if last else size
    if start >= end:
        raise ValueError("Invalid byte range.")
    return start, end
