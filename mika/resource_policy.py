"""Automatic resource yielding, independent of browser visibility and voice models."""

import os
import threading
import time
import math


RESOURCE_THRESHOLDS = {
    "resourceEnterSeconds": "enterSeconds",
    "resourceGpuPercent": "gpuPercent",
    "resourceCpuPercent": "cpuPercent",
    "resourceMinFreeVramMiB": "minFreeVramMiB",
}


def validate_monitor(options):
    limits = {
        "pollSeconds": (1, 60),
        "enterSeconds": (0, 120),
        "resumeSeconds": (5, 600),
        "gpuPercent": (1, 100),
        "cpuPercent": (1, 100),
        "minFreeVramMiB": (0, 65536),
    }
    if not isinstance(options, dict) or set(options) != set(limits) | {"ignoredProcesses"}:
        raise ValueError("Invalid resource monitoring options.")
    for key, (low, high) in limits.items():
        value = options[key]
        if type(value) not in (int, float) or not math.isfinite(value) or not low <= value <= high:
            raise ValueError("Invalid resource monitoring value: " + key)
    if not isinstance(options["ignoredProcesses"], list) or any(
        not isinstance(name, str) or not name or len(name) > 260
        for name in options["ignoredProcesses"]
    ):
        raise ValueError("Invalid ignored resource processes.")


class ResourcePolicy:
    def __init__(self, settings, sample, release, resume, options, clock=time.monotonic):
        validate_monitor(options)
        self.settings = settings
        self.sample = sample
        self.release = release
        self.resume = resume
        self.options = options
        self.clock = clock
        self.lock = threading.RLock()
        self.closed = threading.Event()
        self.wake = threading.Event()
        self.thread = None
        self.active = False
        self.reason = ""
        self.error = ""
        self.ready = False
        self.since = None
        self.quiet_since = None
        self.owners = set()
        self.metrics = {}

    def status(self):
        with self.lock:
            return {
                "active": self.active,
                "released": self.ready,
                "reason": self.reason,
                "error": self.error,
                "supported": os.name == "nt",
                "metrics": dict(self.metrics),
            }

    def start(self):
        if self.thread is None:
            self.thread = threading.Thread(target=self._loop, name="resource-policy", daemon=True)
            self.thread.start()

    def close(self):
        self.closed.set()
        self.wake.set()
        if self.thread:
            self.thread.join(timeout=10)
        close = getattr(self.sample, "close", None)
        if close:
            close()

    def _loop(self):
        while not self.closed.is_set():
            try:
                self.tick()
            except Exception as error:
                with self.lock:
                    self.error = str(error)
            self.wake.wait(self.options["pollSeconds"])
            self.wake.clear()

    def memory_failure(self, error):
        message = str(error).lower()
        if self.settings()["resourceMode"] != "automatic" or not any(
            text in message for text in ("out of memory", "out_of_memory", "failed to allocate")
        ):
            return False
        with self.lock:
            self.active = True
            self.ready = False
            self.reason = "memory"
            self.quiet_since = None
        self.wake.set()
        return True

    def tick(self):
        values = self.settings()
        options = {
            **self.options,
            **{option: values[key] for key, option in RESOURCE_THRESHOLDS.items() if key in values},
        }
        mode = values["resourceMode"]
        now = self.clock()
        reason = ""
        metrics = {}
        if mode == "automatic":
            try:
                metrics = self.sample()
            except Exception as error:
                metrics = {"error": str(error), "processes": {pid: "" for pid in self.owners}}
                if self.active:
                    reason = "monitor"
            games = {
                name.strip().lower()
                for name in values["resourceGames"].splitlines()
                if name.strip()
            }
            processes = metrics.get("processes", {})
            self.owners.intersection_update(processes)
            known = {pid for pid, name in processes.items() if name.lower() in games}
            gpu = metrics.get("gpu", {})
            heavy = {pid for pid, usage in gpu.items() if usage >= options["gpuPercent"]}
            low_memory = any(
                free < options["minFreeVramMiB"] for free in metrics.get("freeVramMiB", [])
            )
            if known:
                reason = "game"
                self.owners.update(known)
            elif self.owners:
                reason = "application"
            elif low_memory:
                reason = "memory"
            elif heavy:
                reason = "gpu"
            elif (
                metrics.get("externalForeground") and metrics.get("cpu", 0) >= options["cpuPercent"]
            ):
                reason = "cpu"
            if heavy:
                if self.since is not None and now - self.since >= options["enterSeconds"]:
                    self.owners.update(heavy)
        elif mode == "paused":
            reason = "manual"

        with self.lock:
            self.metrics = {key: value for key, value in metrics.items() if key != "processes"}
            self.error = metrics.get("error", "")
            if reason:
                self.quiet_since = None
                if self.since is None:
                    self.since = now
                if (
                    mode == "paused"
                    or reason == "game"
                    or now - self.since >= options["enterSeconds"]
                ):
                    self.active = True
                    self.reason = reason
            else:
                self.since = None
                if self.quiet_since is None:
                    self.quiet_since = now
                if mode == "off" or now - self.quiet_since >= self.options["resumeSeconds"]:
                    if self.active:
                        self.resume()
                    self.active = False
                    self.ready = False
                    self.reason = ""
                    self.owners.clear()
            active = self.active
        if active and not self.ready:
            # Busy inference releases its lock later; keep retrying without reopening admission.
            released = self.release()
            with self.lock:
                self.ready = bool(released)
