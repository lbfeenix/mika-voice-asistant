"""Automatic resource yielding, independent of browser visibility and voice models."""

import os
import sys
import threading
import time
import math

from mika.name_order import name_sort_key

RESOURCE_THRESHOLDS = {
    "resourceEnterSeconds": "enterSeconds",
    "resourceResumeSeconds": "resumeSeconds",
    "resourceGpuPercent": "gpuPercent",
    "resourceCpuPercent": "cpuPercent",
    "resourceMinFreeVramMiB": "minFreeVramMiB",
}


def validate_monitor(options):
    limits = {
        "pollSeconds": (1, 60),
        "enterSeconds": (0, 120),
        "resumeSeconds": (0, 600),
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
    def __init__(
        self, settings, sample, release, resume, options, clock=time.monotonic, event_log=None
    ):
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
        self.event_log = event_log
        self.log_error_reported = False
        self.active_since = None
        self.logged_mode = None
        self.logged_error = ""
        self.effective_options = dict(options)
        self.trigger_processes = []

    def _event(self, event, **details):
        if self.event_log is None:
            return
        try:
            self.event_log(
                {
                    "event": event,
                    "active": self.active,
                    "reason": self.reason,
                    "mode": self.logged_mode,
                    "metrics": dict(self.metrics),
                    "thresholds": {
                        key: value
                        for key, value in self.effective_options.items()
                        if key != "ignoredProcesses"
                    },
                    "trigger_processes": list(self.trigger_processes),
                    **details,
                }
            )
        except Exception as error:
            # Diagnostics must never prevent yielding or restoring resources.
            if not self.log_error_reported:
                print("Resource event logging failed: " + str(error), file=sys.stderr)
                self.log_error_reported = True

    def _activate(self, reason, **details):
        previous_reason = self.reason
        was_active = self.active
        self.active = True
        self.reason = reason
        if not was_active:
            self.active_since = self.clock()
            self._event("saving_started", **details)
        elif previous_reason != reason:
            self._event("saving_reason_changed", previous_reason=previous_reason, **details)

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
        with self.lock:
            self._event("monitor_stopped")
            close_log = getattr(self.event_log, "close", None)
            if close_log:
                close_log()

    def _loop(self):
        while not self.closed.is_set():
            try:
                self.tick()
            except Exception as error:
                with self.lock:
                    self.error = str(error)
                    if self.logged_error != self.error:
                        self._event("monitor_error", error=self.error)
                        self.logged_error = self.error
            self.wake.wait(self.options["pollSeconds"])
            self.wake.clear()

    def memory_failure(self, error):
        message = str(error).lower()
        if self.settings()["resourceMode"] != "automatic" or not any(
            text in message for text in ("out of memory", "out_of_memory", "failed to allocate")
        ):
            return False
        with self.lock:
            self._event("allocation_failure", error_type=type(error).__name__)
            self._activate("memory", source="allocation_failure")
            self.ready = False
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
            self.effective_options = options
            self.metrics = {key: value for key, value in metrics.items() if key != "processes"}
            processes = metrics.get("processes", {})
            involved = self.owners | {
                pid
                for pid, usage in metrics.get("gpu", {}).items()
                if usage >= options["gpuPercent"]
            }
            self.trigger_processes = sorted(
                ({"pid": pid, "name": processes.get(pid, "")} for pid in involved),
                key=lambda item: (name_sort_key(item["name"]), item["pid"]),
            )
            if self.logged_mode != mode:
                event = "monitor_started" if self.logged_mode is None else "mode_changed"
                previous_mode = self.logged_mode
                self.logged_mode = mode
                self._event(event, previous_mode=previous_mode)
            self.error = metrics.get("error", "")
            if self.error != self.logged_error:
                self._event(
                    "monitor_error" if self.error else "monitor_recovered", error=self.error
                )
                self.logged_error = self.error
            if reason:
                self.quiet_since = None
                if self.since is None:
                    self.since = now
                if (
                    mode == "paused"
                    or reason == "game"
                    or now - self.since >= options["enterSeconds"]
                ):
                    self._activate(
                        reason,
                        source="sample" if mode == "automatic" else "manual",
                        sustained_seconds=round(now - self.since, 3),
                    )
            else:
                self.since = None
                if self.quiet_since is None:
                    self.quiet_since = now
                if mode == "off" or now - self.quiet_since >= options["resumeSeconds"]:
                    if self.active:
                        self.resume()
                        self.active = False
                        self._event(
                            "saving_ended",
                            source="disabled" if mode == "off" else "quiet",
                            duration_seconds=round(now - self.active_since, 3),
                            quiet_seconds=round(now - self.quiet_since, 3),
                        )
                        self.active_since = None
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
                if self.ready:
                    self._event("resources_released")
