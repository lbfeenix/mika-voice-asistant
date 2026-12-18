"""On-demand model downloads and explicit cleanup of unused speech models."""

import os
import subprocess
import sys
import threading
import time

from mika.voice_library import VoiceLibraryBusy
from mika.xtts_resources import (
    download as download_xtts,
    remove as remove_xtts,
    manifest,
    removal_targets,
)


class VoiceCache:
    def __init__(self, speech):
        self.speech = speech
        self.lock = threading.Lock()
        self.state_lock = threading.Lock()
        self.operation = {
            "phase": "idle",
            "voice_id": None,
            "cache_key": None,
            "received": 0,
            "total": 0,
            "message": "",
        }

    def catalog(self):
        with self.state_lock:
            operation = dict(self.operation)
        voices = self.speech.voices()
        if operation["phase"] in ("downloading", "error"):
            for voice in voices:
                if (
                    operation["cache_key"] == "xtts"
                    and voice.get("engine") == "xtts"
                    or operation["cache_key"] == voice["id"]
                ):
                    voice["installed"] = False
        return {"voices": voices, "operation": operation}

    def _update(self, **values):
        with self.state_lock:
            self.operation.update(values)

    def ensure(self, identifier):
        item = self.speech._item(identifier)
        voice = next(voice for voice in self.catalog()["voices"] if voice["id"] == identifier)
        if voice.get("selectable") is False:
            raise ValueError("This voice engine is disabled.")
        if voice["installed"]:
            return self.catalog()
        key = "xtts" if item["engine"] == "xtts" else identifier
        if not self.lock.acquire(blocking=False):
            with self.state_lock:
                same = (
                    self.operation["phase"] == "downloading" and self.operation["cache_key"] == key
                )
            if same:
                return self.catalog()
            raise VoiceLibraryBusy(
                "Another voice model is being prepared. Waiting for it to finish."
            )
        try:
            self._update(
                phase="downloading",
                voice_id=identifier,
                cache_key=key,
                received=0,
                total=voice.get("size_bytes", 0),
                message="Preparing selected voice…",
            )
            threading.Thread(
                target=self._download, args=(identifier, item["engine"]), daemon=True
            ).start()
        except Exception:
            self._update(
                phase="error", message="Could not start the voice download. Please try again."
            )
            self.lock.release()
            raise
        return self.catalog()

    def _download(self, identifier, engine):
        try:
            if engine == "piper":
                self.speech.library.start_download(identifier)
                while True:
                    operation = self.speech.library.catalog()["operation"]
                    self._update(
                        received=operation["received"],
                        total=operation["total"],
                        message=operation["message"],
                    )
                    if operation["phase"] == "error":
                        raise ValueError(operation["message"])
                    if operation["phase"] != "downloading":
                        break
                    time.sleep(0.2)
            else:
                backend = self.speech.xtts
                options = backend.options()
                python = backend.root / options["pythonPath"]
                if not backend.runtime_available(options):
                    self._update(total=0, message="Preparing the local voice engine…")
                    subprocess.run(
                        [
                            sys.executable,
                            str(backend.root / "scripts/install_xtts_runtime.py"),
                            "--python-path",
                            str(python),
                        ],
                        check=True,
                        cwd=backend.root,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
                    )
                download_xtts(
                    backend.root,
                    backend.root / options["modelDirectory"],
                    lambda received, total, message: self._update(
                        received=received, total=total, message=message
                    ),
                )
            self._update(phase="done", message="Voice model is ready.")
        except Exception as error:
            self._update(
                phase="error",
                message=str(error)
                if isinstance(error, ValueError)
                else "Could not prepare the voice model. Check your internet connection and free disk space, then try again.",
            )
        finally:
            self.lock.release()

    def clean(self, protected):
        if not self.lock.acquire(blocking=False):
            raise VoiceLibraryBusy(
                "Wait for the voice download to finish before cleaning the cache."
            )
        if not self.speech.lock.acquire(blocking=False):
            self.lock.release()
            raise VoiceLibraryBusy(
                "Wait for the voice to finish preparing before cleaning the cache."
            )
        removed = []
        try:
            self._update(
                phase="cleaning",
                voice_id=None,
                cache_key=None,
                received=0,
                total=0,
                message="Removing unused voice models…",
            )
            protected = set(protected)
            if self.speech.voice_id:
                protected.add(self.speech.voice_id)
            if self.speech.library.operation_lock.locked():
                raise VoiceLibraryBusy(
                    "Wait for the voice download to finish before cleaning the cache."
                )
            backend = self.speech.xtts
            remove_directory = None
            if backend is not None and not any(
                identifier.startswith("xtts:") for identifier in protected
            ):
                options = backend.options()
                directory = backend.root / options["modelDirectory"]
                if (
                    any((directory / name).is_file() for name in manifest(backend.root)["files"])
                    or (directory / ".voice-download-incomplete").is_file()
                ):
                    removal_targets(backend.root, directory)
                    remove_directory = directory
            for voice in self.speech.library.voices():
                if voice["installed"] and voice["id"] not in protected:
                    if self.speech.voice_id == voice["id"]:
                        self.speech.voice = None
                        self.speech.voice_id = None
                    self.speech.library.delete(voice["id"])
                    removed.append(voice["id"])
            if remove_directory is not None:
                backend.close()
                remove_xtts(backend.root, remove_directory)
                removed.append("xtts")
            self._update(phase="done", message="Unused voice models removed.")
        except Exception:
            self._update(
                phase="error",
                message="Could not finish cleaning the voice cache. Please try again.",
            )
            raise
        finally:
            self.speech.lock.release()
            self.lock.release()
        return {**self.catalog(), "removed": removed}
