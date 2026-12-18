"""Persistent offline XTTS subprocess, isolated from the STT/Piper environment."""

import atexit
import base64
import binascii
import json
import math
import os
from pathlib import Path
import queue
import re
import subprocess
import threading
from mika.xtts_resources import manifest
from mika.component_config import component_enabled
from mika.name_order import name_sort_key
from mika.process_tree import close_owned_process_tree, start_owned_process

MODEL_FILES = ("config.json", "vocab.json", "model.pth", "speakers_xtts.pth", "LICENSE.txt")
MAX_REPLY_BYTES = 64 * 1024 * 1024


class XttsBackend:
    def __init__(self, root):
        self.root = Path(root)
        self.process = None
        self.responses = None
        self.worker_key = None
        self.lock = threading.RLock()
        self.suspended = False
        document = json.loads((self.root / "data/xtts-voices.json").read_text(encoding="utf-8"))
        self.items = {}
        for language in document["languages"]:
            if language not in ("cs", "en"):
                raise ValueError("Unsupported XTTS catalog language.")
            for voice in document["voices"]:
                if (
                    not isinstance(voice["id"], str)
                    or not re.fullmatch("[a-z0-9-]{1,100}", voice["id"])
                    or not isinstance(voice["name"], str)
                    or not voice["name"].strip()
                ):
                    raise ValueError("Invalid XTTS voice catalog.")
                identifier = "xtts:" + language + ":" + voice["id"]
                if identifier in self.items:
                    raise ValueError("Duplicate XTTS voice ID.")
                self.items[identifier] = {
                    "id": identifier,
                    "name": voice["name"],
                    "speaker": voice["name"],
                    "language": language,
                    "engine": "xtts",
                }
        atexit.register(self.shutdown)

    def options(self):
        values = json.loads((self.root / "config.defaults.json").read_text(encoding="utf-8"))[
            "xtts"
        ]
        user = self.root / ".local/config.json"
        if user.is_file():
            overrides = json.loads(user.read_text(encoding="utf-8")).get("xtts", {})
            if not isinstance(overrides, dict) or not overrides.keys() <= values.keys():
                raise ValueError("Invalid xtts configuration overrides.")
            values.update(overrides)
        for key in ("pythonPath", "modelDirectory"):
            if not isinstance(values[key], str) or not values[key]:
                raise ValueError("Invalid XTTS path: " + key)
        timeout = values["requestTimeoutSeconds"]
        if (
            type(timeout) not in (int, float)
            or not math.isfinite(timeout)
            or not 10 <= timeout <= 900
        ):
            raise ValueError("XTTS request timeout must be between 10 and 900 seconds.")
        if type(values["enabled"]) is not bool:
            raise ValueError("Invalid XTTS enabled setting.")
        if type(values["warmupOnPrepare"]) is not bool:
            raise ValueError("Invalid XTTS warm-up setting.")
        values["enabled"] = values["enabled"] and component_enabled(self.root, "xtts")
        return values

    def available(self, options=None):
        options = self.options() if options is None else options
        directory = self.root / options["modelDirectory"]
        return (
            options["enabled"]
            and self.runtime_available(options)
            and not (directory / ".voice-download-incomplete").exists()
            and all((directory / name).is_file() for name in MODEL_FILES)
        )

    def runtime_available(self, options=None):
        options = self.options() if options is None else options
        python = self.root / options["pythonPath"]
        if not python.is_file():
            return False
        if (python.parent.parent / ".voice-install-incomplete").exists():
            return False
        if python.resolve() == (self.root / ".local/xtts-venv/Scripts/python.exe").resolve():
            packages = python.parent.parent / "Lib/site-packages"
            return all((packages / name / "__init__.py").is_file() for name in ("TTS", "torch"))
        return True

    def item(self, identifier):
        if not isinstance(identifier, str) or identifier not in self.items:
            raise ValueError("Choose an available XTTS voice.")
        return self.items[identifier]

    def audio_model_identity(self):
        options = self.options()
        source = manifest(self.root)
        directory = self.root / options["modelDirectory"]
        model_files = {}
        for name in MODEL_FILES:
            if name != "LICENSE.txt":
                stat = (directory / name).stat()
                model_files[name] = (stat.st_size, stat.st_mtime_ns)
        return {
            "model": source["repository"],
            "modelDirectory": options["modelDirectory"],
            "modelRevision": source["revision"],
            "modelFiles": model_files,
        }

    def voices(self):
        installed = self.available()
        options = self.options()
        size = sum(item["size_bytes"] for item in manifest(self.root)["files"].values())
        return [
            {
                **item,
                "installed": installed,
                "selectable": options["enabled"],
                "size_bytes": size,
                "model_card_url": "https://huggingface.co/coqui/XTTS-v2/blob/main/LICENSE.txt",
            }
            for item in sorted(
                self.items.values(),
                key=lambda item: (item["language"], name_sort_key(item["name"])),
            )
        ]

    @staticmethod
    def _read(process, responses):
        try:
            while True:
                line = process.stdout.readline(MAX_REPLY_BYTES + 1)
                if not line or len(line) > MAX_REPLY_BYTES:
                    break
                responses.put(json.loads(line))
        except (OSError, ValueError):
            pass
        finally:
            responses.put(None)

    def _start(self, options):
        if self.suspended:
            raise ValueError("XTTS is paused to save resources.")
        key = (options["pythonPath"], options["modelDirectory"])
        if self.process is not None and self.process.poll() is None and self.worker_key == key:
            return
        self.close()
        if not self.available(options):
            raise ValueError(
                "XTTS is not installed or is disabled. Run setup_xtts.cmd and restart the app."
            )
        environment = dict(
            os.environ,
            PYTHONIOENCODING="utf-8",
            HF_HUB_OFFLINE="1",
            TRANSFORMERS_OFFLINE="1",
            HF_HUB_DISABLE_TELEMETRY="1",
            DO_NOT_TRACK="1",
        )
        self.process = start_owned_process(
            [
                str(self.root / options["pythonPath"]),
                "-m",
                "mika.xtts_worker",
                "--model-directory",
                str(self.root / options["modelDirectory"]),
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            cwd=self.root,
            env=environment,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        self.responses = queue.Queue()
        self.worker_key = key
        threading.Thread(
            target=self._read, args=(self.process, self.responses), daemon=True
        ).start()

    def request(self, identifier, action, **parameters):
        item = self.item(identifier)
        with self.lock:
            options = self.options()
            if not self.available(options):
                self.close()
                raise ValueError(
                    "XTTS is not installed or is disabled. Run setup_xtts.cmd and restart the app."
                )
            self._start(options)
            message = {
                "action": action,
                "speaker": item["speaker"],
                "language": item["language"],
                **parameters,
            }
            try:
                self.process.stdin.write((json.dumps(message) + "\n").encode("utf-8"))
                self.process.stdin.flush()
                response = self.responses.get(timeout=options["requestTimeoutSeconds"])
            except queue.Empty:
                self.close()
                raise ValueError("XTTS timed out. Try a shorter text or free GPU memory.") from None
            except (OSError, ValueError):
                self.close()
                raise ValueError(
                    "XTTS stopped. Check CUDA and run setup_xtts.cmd if necessary."
                ) from None
            if not isinstance(response, dict):
                self.close()
                raise ValueError("XTTS stopped. Check CUDA and run setup_xtts.cmd if necessary.")
            if response.get("ok") is not True:
                raise ValueError(response.get("error") or "XTTS could not generate speech.")
            return response

    def prepare(self, identifier, *, warmup=True):
        language = self.item(identifier)["language"]
        text = None
        if warmup and self.options()["warmupOnPrepare"]:
            samples = json.loads((self.root / "data/xtts-warmup.json").read_text(encoding="utf-8"))
            text = samples.get(language) if isinstance(samples, dict) else None
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 300:
                raise ValueError("Invalid XTTS warm-up text for language: " + language)
        return self.request(identifier, "prepare", warmup_text=text)

    def synthesize(self, text, identifier, speed):
        response = self.request(identifier, "synthesize", text=text, speed=speed)
        try:
            return base64.b64decode(response["wav"], validate=True)
        except (KeyError, TypeError, binascii.Error):
            self.close()
            raise ValueError("XTTS returned invalid audio.") from None

    def stream(self, text, identifier, speed):
        item = self.item(identifier)
        with self.lock:
            options = self.options()
            if not self.available(options):
                self.close()
                raise ValueError(
                    "XTTS is not installed or is disabled. Run setup_xtts.cmd and restart the app."
                )
            self._start(options)
            complete = False
            total = 0
            try:
                message = {
                    "action": "stream",
                    "text": text,
                    "speed": speed,
                    "speaker": item["speaker"],
                    "language": item["language"],
                }
                self.process.stdin.write((json.dumps(message) + "\n").encode("utf-8"))
                self.process.stdin.flush()
                while True:
                    response = self.responses.get(timeout=options["requestTimeoutSeconds"])
                    if not isinstance(response, dict):
                        raise ValueError(
                            "XTTS stopped. Check CUDA and run setup_xtts.cmd if necessary."
                        )
                    if response.get("ok") is not True:
                        raise ValueError(response.get("error") or "XTTS could not generate speech.")
                    if response.get("event") == "done":
                        complete = True
                        yield response
                        return
                    if response.get("event") != "audio":
                        raise ValueError("XTTS returned invalid audio.")
                    try:
                        audio = base64.b64decode(response["wav"], validate=True)
                    except (KeyError, TypeError, binascii.Error):
                        raise ValueError("XTTS returned invalid audio.") from None
                    total += len(audio)
                    if total > MAX_REPLY_BYTES:
                        raise ValueError("XTTS audio exceeded the streaming size limit.")
                    yield {**response, "audio": audio}
            except queue.Empty:
                raise ValueError("XTTS timed out. Try a shorter text or free GPU memory.") from None
            except OSError:
                raise ValueError(
                    "XTTS stopped. Check CUDA and run setup_xtts.cmd if necessary."
                ) from None
            finally:
                # Unread stream packets must never be mistaken for the next
                # request's response. Cancellation stops only this worker tree.
                if not complete:
                    self.close()

    @staticmethod
    def _terminate(process):
        if close_owned_process_tree(process):
            return
        # Windows venv redirectors can spawn another Python process. Stop only
        # this worker's process tree so its child cannot retain CUDA memory.
        if os.name == "nt":
            try:
                subprocess.run(
                    ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    creationflags=subprocess.CREATE_NO_WINDOW,
                    timeout=10,
                    check=False,
                )
            except (OSError, subprocess.TimeoutExpired):
                pass
        if process.poll() is None:
            try:
                process.terminate()
            except OSError:
                pass

    def close(self):
        with self.lock:
            process, self.process = self.process, None
            self.responses = None
            self.worker_key = None
            if process is None:
                return
            close_owned_process_tree(process)
            if process.poll() is None:
                self._terminate(process)
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)
            for stream in (process.stdin, process.stdout):
                if stream:
                    stream.close()

    def shutdown(self):
        """Wake an in-flight request before acquiring its lock during app exit."""
        while not self.lock.acquire(timeout=0.1):
            process = self.process
            if process is not None and process.poll() is None:
                self._terminate(process)
        self.lock.release()
        process = self.process
        if process is not None and process.poll() is None:
            self._terminate(process)
        self.close()
