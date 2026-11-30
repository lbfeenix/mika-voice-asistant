"""Serialize cancellable background preparation of voice-specific sound packs."""

import atexit
import hashlib
import json
import re
from pathlib import Path
import subprocess
import threading
import time
import traceback
import uuid

from mika.speech import SpeechBusy
from mika.component_config import component_enabled
from mika.vocal_reactions import ID, MAX_AUDIO_BYTES, VocalReactions, audio_details
from mika.vocal_library import VocalLibrary
from scripts.lab_resources import available_memory_mb, run_bounded


class VocalPreparation:
    def __init__(
        self,
        root,
        speech,
        *,
        process_runner=run_bounded,
        reference_builder=None,
        check_speech=lambda: None,
    ):
        self.root = Path(root)
        self.speech = speech
        self.library = VocalReactions(root)
        self.managed = VocalLibrary(root)
        self.process_runner = process_runner
        self.reference_builder = reference_builder or self._reference
        self.check_speech = check_speech
        self.condition = threading.Condition()
        self.pending = None
        self.active = None
        self.thread = None
        self.closed = False
        self.paused = False
        self.revision = 0
        self.clients = {}
        self.operation = {
            "voice": "",
            "phase": "idle",
            "completed": 0,
            "total": 0,
            "message": "",
            "revision": 0,
        }
        atexit.register(self.close)

    def status(self):
        with self.condition:
            return dict(self.operation)

    def _update(self, job, **values):
        with self.condition:
            if job["revision"] == self.revision and not job["cancel"].is_set():
                self.operation.update(values)

    def _select(self, voice, phase):
        self.revision += 1
        if self.active:
            self.active["cancel"].set()
        if self.pending:
            self.pending["cancel"].set()
        self.pending = None
        self.operation = {
            "voice": voice,
            "phase": phase,
            "completed": 0,
            "total": 0,
            "message": "",
            "revision": self.revision,
        }

    def ensure(self, voice, speed=1.0, retry=False, client="", selection=0):
        if self.paused:
            raise SpeechBusy("Voice preparation is paused to save resources.")
        if not isinstance(voice, str) or len(voice) > 256:
            raise ValueError("Invalid voice ID.")
        if type(speed) not in (int, float) or not 0.5 <= speed <= 1.5:
            raise ValueError("Invalid reference speech speed.")
        if type(retry) is not bool:
            raise ValueError("Invalid vocal reaction preparation request.")
        if (
            not isinstance(client, str)
            or len(client) > 80
            or type(selection) is not int
            or not 0 <= selection <= 1000000000
        ):
            raise ValueError("Invalid voice selection revision.")
        if voice:
            self.speech._item(voice)
        with self.condition:
            self.check_speech()
            if self.paused:
                raise SpeechBusy("Voice preparation is paused to save resources.")
            if self.closed:
                raise ValueError("Vocal reaction preparation is shutting down.")
            if client:
                if selection < self.clients.get(client, -1):
                    return dict(self.operation)
                self.clients[client] = selection
                if len(self.clients) > 128:
                    self.clients.pop(next(iter(self.clients)))
            try:
                library_revision, managed_recipe = (
                    self.managed.pending(voice, speed)
                    if self.managed.directory is not None
                    else (None, {"clips": []})
                )
                existing = not managed_recipe["clips"]
                options = self.library.options()
                automatic = options.get("automatic", True)
                if type(automatic) is not bool:
                    raise ValueError("Invalid automatic vocal preparation setting.")
                disabled = (
                    (not automatic and not retry)
                    or self.managed.directory is None
                    or not component_enabled(self.root, "cosyvoice")
                )
            except (OSError, ValueError) as error:
                self._select(voice, "error")
                self.operation["message"] = str(error)
                self.condition.notify_all()
                return dict(self.operation)
            same = (
                self.operation["voice"] == voice
                and self.operation.get("libraryRevision") == library_revision
                and self.operation.get("gender") == self.managed.gender()
                and self.operation.get("speed") == speed
            )
            if (
                same
                and not existing
                and not disabled
                and not retry
                and self.operation["phase"] not in ("idle", "ready", "disabled")
            ):
                return dict(self.operation)
            phase = "idle" if not voice else "ready" if existing else "queued"
            if voice and disabled and (not existing or self.managed.directory is None):
                phase = "disabled"
            self._select(voice, phase)
            self.operation.update(
                libraryRevision=library_revision, gender=self.managed.gender(), speed=speed
            )
            if phase == "queued":
                self.pending = {
                    "revision": self.revision,
                    "voice": voice,
                    "speed": speed,
                    "cancel": threading.Event(),
                }
                self.pending.update(managedRevision=library_revision, managedRecipe=managed_recipe)
                if not self.thread or not self.thread.is_alive():
                    self.thread = threading.Thread(
                        target=self._loop, daemon=True, name="vocal-preparation"
                    )
                    self.thread.start()
            self.condition.notify_all()
            return dict(self.operation)

    def cancel(self, voice, revision=None):
        with self.condition:
            if (
                voice != self.operation["voice"]
                or revision is not None
                and revision != self.revision
            ):
                return dict(self.operation)
            if self.pending:
                self.pending["cancel"].set()
                self.pending = None
            active = self.active and self.active["revision"] == self.revision
            if active:
                self.active["cancel"].set()
            self.operation.update(phase="cancelling" if active else "cancelled", message="")
            self.condition.notify_all()
            return dict(self.operation)

    def library_changed(self):
        """Invalidate queued and running work after an editable-library mutation."""
        with self.condition:
            self._select(self.operation["voice"], "idle")
            self.condition.notify_all()

    def disable_speech(self):
        with self.condition:
            self._select(self.operation["voice"], "disabled")
            self.condition.notify_all()

    def pause(self):
        with self.condition:
            if not self.paused:
                self.paused = True
                self._select(self.operation["voice"], "paused")
                self.condition.notify_all()

    def resume(self):
        with self.condition:
            self.paused = False

    def close(self):
        with self.condition:
            self.closed = True
            if self.active:
                self.active["cancel"].set()
            if self.pending:
                self.pending["cancel"].set()
            self.pending = None
            self.condition.notify_all()
        if self.thread and self.thread is not threading.current_thread():
            self.thread.join(timeout=5)

    def _loop(self):
        while True:
            with self.condition:
                self.condition.wait_for(lambda: self.pending is not None or self.closed)
                if self.closed:
                    return
                job, self.pending = self.pending, None
                self.active = job
            try:
                delay = self.library.options().get("selectionDelayMs", 1000)
                if type(delay) is not int or not 0 <= delay <= 10000:
                    raise ValueError("Invalid voice selection delay.")
                if job["cancel"].wait(delay / 1000):
                    raise InterruptedError("Voice selection changed before preparation.")
                self._generate(job)
            except InterruptedError:
                with self.condition:
                    if job["revision"] == self.revision:
                        self.operation.update(phase="cancelled", message="")
            except Exception as error:
                try:
                    self._diagnostic(
                        job,
                        "preparation_error type=" + type(error).__name__ + " message=" + str(error),
                    )
                    with open(
                        job.get("log_path", self.root / "logs/vocal-preparation-error.log"),
                        "a",
                        encoding="utf-8",
                    ) as log:
                        traceback.print_exception(type(error), error, error.__traceback__, file=log)
                    self._preserve_failed_diagnostics(job)
                except OSError:
                    pass
                message = (
                    str(error)
                    if isinstance(error, ValueError) or "RAM" in str(error)
                    else "Could not prepare saved vocal reactions. See logs."
                )
                self._update(job, phase="error", message=message)
            finally:
                with self.condition:
                    if job["revision"] == self.revision and job["cancel"].is_set():
                        self.operation.update(phase="cancelled", message="")
                    self.active = None

    @staticmethod
    def _diagnostic(job, message):
        path = job.get("log_path")
        if path:
            with open(path, "a", encoding="utf-8") as log:
                print(message, file=log, flush=True)

    def _preserve_failed_diagnostics(self, job):
        source = job.get("diagnostic_directory")
        if not source or not Path(source).exists():
            return
        destination = self.root / "logs" / ("vocal-failure-" + uuid.uuid4().hex[:8])
        destination.mkdir(parents=True, exist_ok=False)
        for name in ("progress.json", "job.json"):
            path = Path(source) / name
            if path.is_file():
                (destination / name).write_bytes(path.read_bytes())
        pack = Path(source) / "pack"
        if pack.is_dir():
            import shutil

            shutil.copytree(pack, destination / "pack")
        else:
            with open(
                job.get("log_path", self.root / "logs/vocal-preparation-error.log"),
                "a",
                encoding="utf-8",
            ) as log:
                print("diagnostic_artifact=pack_not_created", file=log, flush=True)

    @staticmethod
    def _check(job):
        if job["cancel"].is_set():
            raise InterruptedError("Vocal preparation was cancelled.")
        available = available_memory_mb()
        if available is not None and available < 3072:
            raise RuntimeError("Available RAM is below the 3 GB preparation reserve.")

    def _reference(self, job, text):
        deadline = time.monotonic() + 900
        while time.monotonic() < deadline:
            self._check(job)
            snapshot = self.speech.cache.catalog()
            voices = snapshot["voices"]
            selected = next((item for item in voices if item["id"] == job["voice"]), None)
            if not selected or not selected.get("installed"):
                if (
                    snapshot.get("operation", {}).get("phase") == "error"
                    and snapshot["operation"].get("voice_id") == job["voice"]
                ):
                    raise ValueError("Prepare the selected TTS voice before preparing sounds.")
                self._update(job, phase="waiting-voice")
                job["cancel"].wait(0.5)
                continue
            self._update(job, phase="reference")
            try:
                # Reuse the application's existing TTS process and lock. Never
                # create a second XTTS GPU model just to obtain a reference.
                data, _ = self.speech.synthesize(
                    text, job["voice"], speed=job["speed"], lead_in_ms=0
                )
                self._check(job)
                return data
            except SpeechBusy:
                self._update(job, phase="waiting-voice")
                job["cancel"].wait(0.5)
        raise ValueError("The selected voice was not ready in time. Try again after preparing it.")

    def _generate(self, job):
        self._check(job)
        options = self.library.options()
        recipe = job["managedRecipe"]
        if not isinstance(recipe.get("clips"), list) or not 1 <= len(recipe["clips"]) <= 200:
            raise ValueError("No vocal reaction templates are configured.")
        seen = set()
        for clip in recipe["clips"]:
            if (
                not isinstance(clip.get("id"), str)
                or not ID.fullmatch(clip["id"])
                or clip["id"] in seen
            ):
                raise ValueError("Invalid or duplicate reaction template ID.")
            seen.add(clip["id"])
            labels = clip.get("labels")
            if (
                not isinstance(clip.get("kind"), str)
                or not re.fullmatch(r"[a-z0-9_-]{1,80}", clip["kind"])
                or not isinstance(labels, dict)
                or not labels
                or not labels.keys() <= {"cs", "en"}
                or any(
                    not isinstance(label, str) or not 1 <= len(label) <= 80
                    for label in labels.values()
                )
                or type(clip.get("seed")) is not int
                or not 0 <= clip["seed"] < 2**32
            ):
                raise ValueError("Invalid reaction template settings.")
            template_path = self.root / clip["template"]
            if template_path.stat().st_size > MAX_AUDIO_BYTES:
                raise ValueError("Reaction template audio is too large.")
            template = template_path.read_bytes()
            if audio_details(template)["sha256"] != clip["sha256"]:
                raise ValueError("Reaction template checksum does not match.")
        defaults = json.loads((self.root / "config.defaults.json").read_text(encoding="utf-8"))
        generator = dict(defaults["vocalReactionLab"])
        user_path = self.root / ".local/config.json"
        if user_path.exists():
            generator.update(
                json.loads(user_path.read_text(encoding="utf-8")).get("vocalReactionLab", {})
            )
        required = [
            generator["pythonPath"],
            generator["sourceDirectory"] + "/cosyvoice/cli/frontend.py",
            generator["modelDirectory"] + "/flow.pt",
            generator["modelDirectory"] + "/hift.pt",
            generator["modelDirectory"] + "/speech_tokenizer_v2.onnx",
        ]
        if any(not (self.root / name).is_file() for name in required):
            raise ValueError("Install the vocal reaction generator with setup_cosyvoice.cmd.")
        timeout = options.get("timeoutSeconds", 900)
        if type(timeout) is not int or not 30 <= timeout <= 3600:
            raise ValueError("Invalid vocal preparation timeout.")
        language = self.speech._item(job["voice"])["language"]
        texts = json.loads((self.root / recipe["referenceTextsFile"]).read_text(encoding="utf-8"))[
            "referenceTexts"
        ]
        self._update(job, phase="reference", total=len(recipe["clips"]))
        text = texts[language]
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= 1000:
            raise ValueError("A reference text must contain 1 to 1000 characters.")
        reference = self.reference_builder(job, text)
        self._check(job)
        if not 3 <= audio_details(reference)["audio_seconds"] <= 30:
            raise ValueError("The voice reference must be between 3 and 30 seconds.")
        base = self.managed.directory
        staging = base / ".staging"
        staging.mkdir(parents=True, exist_ok=True)
        pack_id = (
            "auto-"
            + hashlib.sha256((job["voice"] + "\0" + str(job["speed"])).encode()).hexdigest()[:24]
        )
        reference_hash = hashlib.sha256(reference).hexdigest()
        directory = staging / ("prepare-" + uuid.uuid4().hex[:12])
        directory.mkdir(parents=True, exist_ok=False)
        job["diagnostic_directory"] = directory
        (directory / "reference.wav").write_bytes(reference)
        payload = {
            "voice": job["voice"],
            "speed": job["speed"],
            "packId": pack_id,
            "referenceSha256": reference_hash,
            "generator": generator,
            "recipe": recipe,
        }
        payload["outputProcessing"] = self.managed.defaults().get("outputProcessing", {})
        job_file = directory / "job.json"
        job_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        log_directory = self.root / "logs"
        log_directory.mkdir(exist_ok=True)
        progress_path = directory / "progress.json"

        def poll():
            try:
                state = json.loads(progress_path.read_text(encoding="utf-8"))
                if state.get("phase") == "complete":
                    state["phase"] = "publishing"
                self._update(job, **{key: state[key] for key in ("phase", "completed", "total")})
            except (OSError, ValueError, KeyError):
                pass

        self._update(job, phase="loading")
        job["log_path"] = str(
            log_directory / ("vocal-prepare-" + pack_id + "-" + uuid.uuid4().hex[:8] + ".log")
        )
        with open(job["log_path"], "w", encoding="utf-8") as log:
            try:
                print(
                    "phase=converter_start clips=" + str(len(recipe["clips"])), file=log, flush=True
                )
                self.process_runner(
                    [
                        str(self.root / generator["pythonPath"]),
                        str(self.root / "scripts/convert_vocal_reactions.py"),
                        "--job",
                        str(job_file),
                    ],
                    timeout=timeout,
                    cancel_event=job["cancel"],
                    on_poll=poll,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    cwd=self.root,
                )
                print("phase=converter_exit returncode=0", file=log, flush=True)
            except BaseException as error:
                print(
                    "phase=converter_error type=" + type(error).__name__ + " message=" + str(error),
                    file=log,
                    flush=True,
                )
                traceback.print_exc(file=log)
                raise
        self._diagnostic(job, "phase=validate_start")
        self._check(job)
        pack = directory / "pack"
        self._diagnostic(job, "phase=manifest_read_start")
        manifest = json.loads((pack / "manifest.json").read_text(encoding="utf-8"))
        if (
            manifest["voice"] != job["voice"]
            or manifest["id"] != pack_id
            or manifest["referenceSha256"] != reference_hash
            or {clip["id"] for clip in manifest["clips"]} != seen
        ):
            raise ValueError("Generated pack does not match its request.")
        for clip in manifest["clips"]:
            self._diagnostic(job, "phase=clip_validate_start clip=" + clip.get("id", "<invalid>"))
            requested = next(item for item in recipe["clips"] if item["id"] == clip["id"])
            audio = (pack / clip["file"]).resolve()
            if (
                clip["file"] != clip["id"] + ".wav"
                or not audio.is_relative_to(pack.resolve())
                or clip["labels"] != requested["labels"]
                or clip["kind"] != requested["kind"]
                or audio.stat().st_size > MAX_AUDIO_BYTES
                or audio_details(audio.read_bytes())["sha256"] != clip["sha256"]
            ):
                raise ValueError("Generated vocal reaction is invalid.")
            self._diagnostic(job, "phase=clip_validate_complete clip=" + clip["id"])
        with self.condition:
            self._diagnostic(job, "phase=publish_start")
            self._check(job)
            if job["revision"] != self.revision:
                raise InterruptedError("Voice selection changed.")
            self.managed.publish(
                job["voice"], job["speed"], job["managedRevision"], recipe["clips"], pack
            )
            self.operation.update(
                phase="ready",
                completed=len(recipe["clips"]),
                total=len(recipe["clips"]),
                message="",
            )
        self._diagnostic(job, "phase=publish_complete")
        if directory.resolve().is_relative_to(staging.resolve()):
            import shutil

            shutil.rmtree(directory)
