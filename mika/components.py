"""Install optional voice components and manage their local disk usage."""

from contextlib import nullcontext
import atexit
from copy import deepcopy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import time
import uuid

from mika.config_defaults import load_defaults, merge_defaults
from mika.recognition_model import LOCAL_MODELS
from mika.install_sizes import tree_size
from mika.voice_library import managed_voice_files
from mika.xtts_resources import download as download_xtts, manifest, removal_targets
from mika.xtts_backend import XttsBackend
from mika.component_config import component_enabled, component_preferences

RUNTIMES = {
    "stt": ("recognitionRuntime", ".local/stt-venv", ".stt-install-incomplete", "faster_whisper"),
    "xtts": ("xtts", ".local/xtts-venv", ".voice-install-incomplete", "TTS"),
    "cosyvoice": ("vocalReactionLab", ".local/cosyvoice/venv", ".component-incomplete", "torch"),
}
INSTALLER_CACHES = {
    "cosyvoice": ".local/cosyvoice/cache",
    "shared": ".local/component-cache/pip",
}
COSYVOICE_MODEL_FILES = (
    "campplus.onnx",
    "cosyvoice2.yaml",
    "flow.pt",
    "hift.pt",
    "llm.pt",
    "speech_tokenizer_v2.onnx",
)


def is_link(path):
    return path.is_symlink() or (hasattr(path, "is_junction") and path.is_junction())


def tree_entries(directory):
    """Walk these managed directories without following links and surface access errors."""
    for path in directory.iterdir():
        yield path
        if not is_link(path) and path.is_dir():
            yield from tree_entries(path)


class ComponentBusy(RuntimeError):
    pass


class Components:
    def __init__(self, root, *, lease=nullcontext, configure_enabled=None):
        self.root = Path(root).resolve()
        self.lease = lease
        self.configure_enabled = configure_enabled or self._configure_enabled
        self.lock = threading.Lock()
        self.state_lock = threading.RLock()
        self.operation = {"phase": "idle", "component": "", "action": "", "message": ""}
        self.measurements = {}
        self.measured_at = 0
        self.measure_thread = None
        self.measurement_epoch = 0
        self.measurement_errors = {}
        self.shared_cache = None
        self.piper_models = None
        self.worker = None
        self.process = None
        self.stopping = threading.Event()
        self.state_path = self.root / ".local/component-operation.json"
        if self.state_path.is_file():
            self.operation = json.loads(self.state_path.read_text(encoding="utf-8"))
            if self.operation.get("phase") in ("queued", "running"):
                self.operation.update(
                    phase="error",
                    message="The previous component operation was interrupted. Retry the installation.",
                )
        atexit.register(self.close)

    def close(self):
        self.stopping.set()
        process = self.process
        if process is not None and process.poll() is None:
            XttsBackend._terminate(process)

    def marker(self, identifier, runtime):
        parent = runtime.parent if identifier == "cosyvoice" else runtime
        return parent / RUNTIMES[identifier][2]

    def _configure_enabled(self, identifier, enabled):
        path = self.root / ".local/config.json"
        current = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        defaults = load_defaults(self.root / "config.defaults.json")
        result = component_preferences(defaults, current, identifier, enabled)
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".components.tmp")
        temporary.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        os.replace(temporary, path)

    def configuration(self):
        defaults = load_defaults(self.root / "config.defaults.json")
        path = self.root / ".local/config.json"
        overrides = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
        return merge_defaults(defaults, overrides)

    def paths(self, identifier, config):
        section, managed, _, _ = RUNTIMES[identifier]
        value = config[section]["pythonPath"]
        if not isinstance(value, str):
            raise ValueError("Invalid component Python path.")
        python = (self.root / value).absolute() if value else None
        runtime = python.parent.parent if python else self.root / managed
        model = (
            self.root / "models/huggingface"
            if identifier == "stt"
            else self.root / config[section]["modelDirectory"]
        )
        return python, runtime, model

    def managed_runtime(self, identifier, config):
        python, runtime, _ = self.paths(identifier, config)
        expected = self.root / RUNTIMES[identifier][1]
        if python is None or runtime != expected or runtime.resolve() != expected:
            raise ValueError("Only the default managed component environment can be changed here.")
        for parent in (runtime, *runtime.parents):
            if parent == self.root.parent:
                break
            if parent.is_symlink() or (hasattr(parent, "is_junction") and parent.is_junction()):
                raise ValueError("Component environments cannot use directory links.")
        for other in RUNTIMES:
            if other == identifier:
                continue
            _, other_runtime, other_model = self.paths(other, config)
            for path in (other_runtime, other_model):
                resolved = path.resolve()
                if resolved.is_relative_to(expected) or expected.is_relative_to(resolved):
                    raise ValueError("Another component shares this environment; preserve it.")
        protected = [self.paths(identifier, config)[2]]
        for section, key in (
            ("vocalReactions", "libraryDirectory"),
            ("vocalReactionLab", "sourceDirectory"),
            ("vocalReactionLab", "outputDirectory"),
            ("xttsLab", "outputDirectory"),
        ):
            if config[section][key]:
                protected.append(self.root / config[section][key])
        for path in protected:
            resolved = path.resolve()
            if resolved.is_relative_to(expected) or expected.is_relative_to(resolved):
                raise ValueError("User sounds share this environment; preserve it.")
        return expected

    def managed_path(self, path):
        if not path.is_relative_to(self.root) or path.resolve() != path:
            raise ValueError("Cleanup requires a default managed path without directory links.")
        if any(
            is_link(parent)
            for parent in (path, *path.parents)
            if parent != self.root and parent.is_relative_to(self.root)
        ):
            raise ValueError("Cleanup requires a default managed path without directory links.")
        return path

    def protect_content(self, target, config, identifier):
        protected = []
        for section, key in (
            ("vocalReactions", "libraryDirectory"),
            ("vocalReactionLab", "sourceDirectory"),
            ("vocalReactionLab", "outputDirectory"),
            ("xttsLab", "outputDirectory"),
        ):
            if config[section][key]:
                protected.append(self.root / config[section][key])
        for other in RUNTIMES:
            _, runtime, model = self.paths(other, config)
            protected.append(runtime)
            if other != identifier:
                protected.append(model)
        if identifier != "xtts" or (
            (self.root / config["xttsLab"]["modelDirectory"]).resolve()
            != self.paths("xtts", config)[2].resolve()
        ):
            if config["xttsLab"]["modelDirectory"]:
                protected.append(self.root / config["xttsLab"]["modelDirectory"])
        for path in protected:
            resolved = path.resolve()
            if target.is_relative_to(resolved) or resolved.is_relative_to(target):
                raise ValueError("Another component or user content shares this location.")

    def whisper_repositories(self, hub):
        repositories = (
            hub / ("models--" + name.replace("/", "--")) for name in LOCAL_MODELS.values()
        )
        return sorted(path for path in repositories if path.exists() or is_link(path))

    def whisper_removal(self, model):
        hub = self.managed_path(model / "hub")
        repositories = self.whisper_repositories(hub)
        shared = self.managed_path(hub / "blobs")
        used, retained = set(), set()
        for repository in repositories:
            self.managed_path(repository)
        if not repositories:
            return []
        # Newer hub caches store some model files in a pool shared by repositories.
        for path in tree_entries(hub):
            if not is_link(path):
                continue
            removing = any(path.is_relative_to(repo) for repo in repositories)
            if path.is_dir() or not path.is_symlink():
                raise ValueError("Cleanup requires a default managed path without directory links.")
            target = path.resolve()
            if target.is_relative_to(shared) and target != shared:
                self.managed_path(target)
                (used if removing else retained).add(target)
        return sorted(used - retained) + repositories

    def model_removal(self, identifier, config):
        if identifier == "piper":
            directory = self.managed_path(self.root / "models/piper")
            targets = sorted(managed_voice_files(directory))
            self.protect_content(directory, config, identifier)
            for path in targets:
                self.managed_path(path)
                if path.is_dir():
                    raise ValueError("A Piper model file was replaced by a directory.")
            return targets
        _, _, model = self.paths(identifier, config)
        _, _, default = self.paths(identifier, load_defaults(self.root / "config.defaults.json"))
        if model != default:
            raise ValueError("Only models in the default managed location can be removed here.")
        self.managed_path(model)
        if identifier == "stt":
            targets = self.whisper_removal(model)
        elif identifier == "xtts":
            targets = removal_targets(self.root, model) + [
                *sorted(model.glob(".download-*.part")),
                model / ".cache/huggingface",
            ]
        else:
            targets = [
                model / name
                for name in (*COSYVOICE_MODEL_FILES, "CosyVoice-BlankEN", ".cache/huggingface")
            ]
        self.protect_content(model, config, identifier)
        for path in targets:
            self.managed_path(path)
            if path.is_dir() and identifier != "stt":
                if path not in (model / ".cache/huggingface", model / "CosyVoice-BlankEN"):
                    raise ValueError("A model file was replaced by a directory.")
                self.require_link_free(path)
        return targets

    @staticmethod
    def require_link_free(directory):
        if directory.is_dir() and any(is_link(path) for path in tree_entries(directory)):
            raise ValueError("The environment contains links; automatic removal is disabled.")

    def clear_cache(self, identifier, config):
        cache = self.managed_path(self.root / INSTALLER_CACHES[identifier])
        self.protect_content(cache, config, "")
        self.require_link_free(cache)
        if identifier == "cosyvoice":
            _, runtime, _ = self.paths(identifier, config)
            self.managed_path(runtime)
            self.require_link_free(runtime)
        if cache.exists():
            shutil.rmtree(cache)

    def _model_ready(self, identifier, model):
        if identifier == "stt":
            return any(
                path.is_file()
                for repo in self.whisper_repositories(model / "hub")
                for path in repo.glob("snapshots/*/model.bin")
            )
        files = (
            manifest(self.root)["files"]
            if identifier == "xtts"
            else (*COSYVOICE_MODEL_FILES, "CosyVoice-BlankEN/config.json")
        )
        return (
            all((model / name).is_file() for name in files)
            and not (model / ".voice-download-incomplete").exists()
        )

    def _measure(self, config, epoch):
        try:
            for identifier in RUNTIMES:
                if self.stopping.is_set() or epoch != self.measurement_epoch:
                    return
                try:
                    _, runtime, model = self.paths(identifier, config)
                    try:
                        model_paths = self.model_removal(identifier, config)
                    except ValueError:
                        model_paths = [model]
                    sizes = {"runtime": tree_size(runtime), "models": tree_size(*model_paths)}
                    if identifier == "cosyvoice":
                        cache = self.root / INSTALLER_CACHES[identifier]
                        base = self.root / ".local/cosyvoice"
                        sizes["helpers"] = tree_size(
                            base, exclude=(cache, base / "venv", runtime, model)
                        )
                        sizes["installerCache"] = tree_size(cache)
                    with self.state_lock:
                        if epoch == self.measurement_epoch:
                            self.measurements[identifier] = sizes
                            self.measurement_errors.pop(identifier, None)
                except OSError:
                    with self.state_lock:
                        self.measurement_errors[identifier] = (
                            "Could not measure this component. Refresh sizes to retry."
                        )
            if epoch == self.measurement_epoch:
                cache = tree_size(self.root / INSTALLER_CACHES["shared"])
                piper = tree_size(*managed_voice_files(self.root / "models/piper"))
                with self.state_lock:
                    if epoch == self.measurement_epoch:
                        self.shared_cache = cache
                        self.piper_models = piper
        finally:
            with self.state_lock:
                if epoch == self.measurement_epoch:
                    self.measured_at = time.monotonic()

    def catalog(self, *, refresh=False):
        with self.state_lock:
            config = self.configuration()
            defaults = load_defaults(self.root / "config.defaults.json")
            descriptions = json.loads(
                (self.root / "data/components.json").read_text(encoding="utf-8")
            )["components"]
            if (refresh or not self.measured_at) and not (
                self.measure_thread and self.measure_thread.is_alive()
            ):
                self.measure_thread = threading.Thread(
                    target=self._measure, args=(config, self.measurement_epoch), daemon=True
                )
                self.measure_thread.start()
            items = []
            for entry in descriptions:
                identifier = entry["id"]
                python, runtime, model = self.paths(identifier, config)
                _, _, marker, package = RUNTIMES[identifier]
                ready = bool(
                    python
                    and python.is_file()
                    and not self.marker(identifier, runtime).exists()
                    and (runtime / "Lib/site-packages" / package / "__init__.py").is_file()
                )
                reason = ""
                try:
                    self.managed_runtime(identifier, config)
                except ValueError as error:
                    reason = str(error)
                items.append(
                    {
                        **entry,
                        "runtimeReady": ready,
                        "modelReady": self._model_ready(identifier, model),
                        "modelsRemovable": model == self.paths(identifier, defaults)[2],
                        "present": runtime.exists(),
                        "enabled": component_enabled(self.root, identifier),
                        "manageable": not reason,
                        "reason": reason,
                        "sizes": self.measurements.get(
                            identifier,
                            {
                                "runtime": {"fileBytes": None, "allocatedBytes": None},
                                "models": {"fileBytes": None, "allocatedBytes": None},
                            },
                        ),
                        "measurementError": self.measurement_errors.get(identifier, ""),
                        "legacyAvailable": identifier == "stt"
                        and component_enabled(self.root, identifier)
                        and bool(config["recognitionRuntime"]["allowLegacyEnvironment"])
                        and (
                            Path(sys.prefix) / "Lib/site-packages/faster_whisper/__init__.py"
                        ).is_file(),
                    }
                )
            return {
                "components": items,
                "operation": deepcopy(self.operation),
                "freeBytes": shutil.disk_usage(self.root).free,
                "measuring": self.measure_thread.is_alive(),
                "sharedInstallerCache": self.shared_cache,
                "piperModels": self.piper_models,
            }

    def _update(self, **values):
        with self.state_lock:
            self.operation.update(values)
            if "phase" in values:
                self.state_path.parent.mkdir(parents=True, exist_ok=True)
                temporary = self.state_path.with_suffix(".tmp")
                temporary.write_text(json.dumps(self.operation) + "\n", encoding="utf-8")
                os.replace(temporary, self.state_path)

    def start(self, identifier, action):
        if self.stopping.is_set():
            raise ComponentBusy("The server is shutting down. Restart Mika and retry.")
        if not isinstance(identifier, str) or not (
            action == "clear-cache"
            and identifier in INSTALLER_CACHES
            or action == "remove-models"
            and (identifier in RUNTIMES or identifier == "piper")
            or action in ("install", "uninstall")
            and identifier in RUNTIMES
        ):
            raise ValueError("Unknown component action.")
        if not self.lock.acquire(blocking=False):
            raise ComponentBusy("Another component operation is already running.")
        try:
            config = self.configuration()
            if action in ("install", "uninstall"):
                self.managed_runtime(identifier, config)
            if action == "install":
                entry = next(
                    item for item in self.catalog()["components"] if item["id"] == identifier
                )
                if shutil.disk_usage(self.root).free < entry["requiredFreeBytes"]:
                    raise ValueError("Not enough free disk space for this component.")
            self._update(
                phase="queued",
                component=identifier,
                action=action,
                message="Waiting for voice processing…",
                received=0,
                total=0,
                log="",
                logFile="",
            )
            self.worker = threading.Thread(
                target=self._work, args=(identifier, action, config), daemon=True
            )
            self.worker.start()
        except Exception:
            self.lock.release()
            raise
        return self.catalog()

    def _command(self, command, log):
        self._update(message="Installing libraries. Detailed progress is shown below.")
        env = dict(
            os.environ,
            PYTHONUNBUFFERED="1",
            PIP_PROGRESS_BAR="off",
            PIP_NO_INPUT="1",
            PIP_CACHE_DIR=str(self.root / INSTALLER_CACHES["shared"]),
            PIP_DISABLE_PIP_VERSION_CHECK="1",
            PYTHONIOENCODING="utf-8",
            HF_HOME=str(self.root / "models/huggingface"),
        )
        process = subprocess.Popen(
            [str(part) for part in command],
            cwd=self.root,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        self.process = process
        if self.stopping.is_set():
            XttsBackend._terminate(process)
        with log.open("a", encoding="utf-8") as output:
            for line in process.stdout:
                output.write(line)
                output.flush()
                with self.state_lock:
                    self.operation["log"] = (self.operation.get("log", "") + line)[-12000:]
        process.stdout.close()
        code = process.wait()
        self.process = None
        if code or self.stopping.is_set():
            raise RuntimeError(
                "Component installation failed. Review the installation log and retry."
            )

    def _work(self, identifier, action, config):
        try:
            if action == "clear-cache":
                self._update(phase="running", message="Clearing installer cache…")
                self.clear_cache(identifier, self.configuration())
                self._update(phase="done", message="Installer cache cleared.")
                return
            with self.lease():
                if self.configuration() != config:
                    raise ValueError("Configuration changed. Refresh components and try again.")
                if action == "remove-models":
                    self._update(phase="running", message="Removing downloaded models…")
                    targets = self.model_removal(identifier, config)
                    if identifier != "piper":
                        self.configure_enabled(identifier, False)
                    for path in targets:
                        if path.is_dir():
                            shutil.rmtree(path)
                        else:
                            path.unlink(missing_ok=True)
                    self._update(phase="done", message="Downloaded models removed.")
                    return
                runtime = self.managed_runtime(identifier, config)
                self._update(
                    phase="running",
                    message="Removing the component environment…"
                    if action == "uninstall"
                    else "Preparing the component…",
                )
                if action == "uninstall":
                    if runtime.exists():
                        # Validate every descendant before removing a managed tree on Windows.
                        self.require_link_free(runtime)
                        if not runtime.resolve().is_relative_to(self.root / ".local"):
                            raise ValueError(
                                "Component removal must stay inside the managed local directory."
                            )
                        self.configure_enabled(identifier, False)
                        shutil.rmtree(runtime)
                    else:
                        self.configure_enabled(identifier, False)
                else:
                    log = (
                        self.root
                        / "logs"
                        / ("component-" + identifier + "-" + uuid.uuid4().hex + ".log")
                    )
                    log.parent.mkdir(parents=True, exist_ok=True)
                    self._update(logFile=str(log.relative_to(self.root)))
                    if identifier == "stt":
                        model = config.get("values", {}).get("model", config["settings"]["model"])
                        if model not in LOCAL_MODELS:
                            model = load_defaults(self.root / "config.defaults.json")["settings"][
                                "model"
                            ]
                        self._command(
                            [
                                sys.executable,
                                "-m",
                                "scripts.install_stt_runtime",
                                "--model",
                                model,
                            ],
                            log,
                        )
                    elif identifier == "xtts":
                        self._command(
                            [
                                sys.executable,
                                "scripts/install_xtts_runtime.py",
                                "--python-path",
                                self.paths(identifier, config)[0],
                            ],
                            log,
                        )

                        def progress(received, total, message):
                            if self.stopping.is_set():
                                raise RuntimeError(
                                    "Component installation was interrupted. Retry the installation."
                                )
                            self._update(received=received, total=total, message=message)

                        download_xtts(
                            self.root,
                            self.paths(identifier, config)[2],
                            progress,
                        )
                    else:
                        runtime.parent.mkdir(parents=True, exist_ok=True)
                        marker = self.marker(identifier, runtime)
                        marker.write_text("Pending component installation.\n", encoding="utf-8")
                        self._command([sys.executable, "scripts/install_cosyvoice_runtime.py"], log)
                        marker.unlink()
                    item = next(
                        item for item in self.catalog()["components"] if item["id"] == identifier
                    )
                    if not item["runtimeReady"] or not item["modelReady"]:
                        raise RuntimeError(
                            "The installer finished, but the component is incomplete. Review the log and retry."
                        )
                    self.configure_enabled(identifier, True)
                self._update(
                    phase="done",
                    message="Component installed."
                    if action == "install"
                    else "Component environment removed. Models and saved sounds were retained.",
                )
        except Exception as error:
            self._update(phase="error", message=str(error))
        finally:
            with self.state_lock:
                self.measured_at = 0
                self.measurement_epoch += 1
            self.lock.release()
