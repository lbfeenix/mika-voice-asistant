"""Read-only Codex quota monitoring over an owned, persistent stdio app server."""

from copy import deepcopy
import hashlib
import json
import math
import os
from pathlib import Path
import queue
import re
import shutil
import subprocess
import threading
import time

from mika.process_tree import start_owned_process, close_owned_process_tree


WINDOWS = {"primary": 300, "secondary": 10080}


class MonitorError(RuntimeError):
    pass


def codex_command():
    """Resolve npm's launcher without executing a shell or changing Codex configuration."""
    executable = shutil.which("codex")
    if executable and Path(executable).suffix.lower() in {".cmd", ".ps1", ".bat"}:
        launcher = Path(executable).parent / "node_modules/@openai/codex/bin/codex.js"
        node = shutil.which("node")
        if node and launcher.is_file():
            return [node, str(launcher), "app-server", "--stdio"]
        executable = shutil.which("codex.exe")
    if not executable:
        raise MonitorError("Codex CLI is unavailable.")
    return [executable, "app-server", "--stdio"]


def codex_bucket(payload):
    if not isinstance(payload, dict):
        return {}
    buckets = payload.get("rateLimitsByLimitId")
    bucket = buckets.get("codex") if isinstance(buckets, dict) else None
    if bucket is None:
        bucket = payload.get("rateLimits")
    if not isinstance(bucket, dict) or bucket.get("limitId") not in (None, "codex"):
        return {}
    return bucket


def credit_snapshot(payload):
    credits = codex_bucket(payload).get("credits")
    if not isinstance(credits, dict):
        return None
    if credits.get("unlimited") is True:
        return {"unlimited": True, "balance": None}
    balance = credits.get("balance")
    if isinstance(balance, str) and re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", balance):
        return {"unlimited": False, "balance": balance}
    return None


def quota_windows(payload):
    bucket = codex_bucket(payload)
    result = {}
    for key, duration in WINDOWS.items():
        window = bucket.get(key)
        if not isinstance(window, dict):
            continue
        used, reset = window.get("usedPercent"), window.get("resetsAt")
        minutes = window.get("windowDurationMins")
        if (
            type(used) not in (int, float)
            or not math.isfinite(used)
            or used < 0
            or type(reset) not in (int, float)
            or not math.isfinite(reset)
            or not 0 < reset < 253402300800
            or type(minutes) not in (int, float)
            or minutes != duration
        ):
            continue
        result[key] = {
            "usedPercent": used,
            "remainingPercent": max(0, 100 - used),
            "resetsAt": reset,
            "windowDurationMins": minutes,
        }
    return result


class LimitLedger:
    """Persist threshold high-water marks before publishing alerts, without credentials."""

    def __init__(self, path, *, event="codex-limit", window_keys=WINDOWS):
        self.path = Path(path)
        self.event = event
        try:
            saved = json.loads(self.path.read_text(encoding="utf-8"))
            valid = (
                isinstance(saved, dict)
                and saved.get("version") == 1
                and isinstance(saved.get("accounts"), dict)
                and all(
                    isinstance(account, str)
                    and isinstance(windows, dict)
                    and all(
                        key in window_keys
                        and isinstance(value, dict)
                        and type(value.get("resetsAt")) in (int, float)
                        and math.isfinite(value["resetsAt"])
                        and type(value.get("severity")) is int
                        and 0 <= value["severity"] <= 3
                        for key, value in windows.items()
                    )
                    for account, windows in saved["accounts"].items()
                )
            )
            self.state = saved if valid else {}
        except (OSError, ValueError):
            self.state = {}

    def update(self, account, windows, now=None, *, record_alerts=None):
        now = time.time() if now is None else now
        state = deepcopy(self.state)
        state["version"] = 1
        account_windows = state.setdefault("accounts", {}).setdefault(account, {})
        alerts = []
        for key, window in windows.items():
            reset = window["resetsAt"]
            if reset <= now:
                continue  # Expired data cannot confirm either a reset or exhaustion.
            previous = account_windows.get(key, {})
            # A future reset moving slightly is not evidence of a new quota period.
            renewed = (
                previous
                and reset > previous.get("resetsAt", reset)
                and now >= previous.get("resetsAt", reset)
            )
            highest = 0 if renewed else previous.get("severity", 0)
            remaining = window["remainingPercent"]
            severity = 3 if remaining == 0 else 2 if remaining < 10 else 1 if remaining < 20 else 0
            period_reset = reset if renewed or not previous else previous["resetsAt"]
            if severity > highest:
                threshold = (20, 10, 0)[severity - 1]
                fingerprint = hashlib.sha256(
                    f"{account}:{key}:{float(period_reset).hex()}:{threshold}".encode()
                ).hexdigest()
                alerts.append(
                    {
                        "id": f"{self.event}:{fingerprint}",
                        "window": key,
                        "threshold": threshold,
                        **window,
                    }
                )
            account_windows[key] = {
                "resetsAt": period_reset,
                "severity": max(highest, severity),
            }
        if alerts and record_alerts is not None:
            # A failed history write leaves the threshold eligible for retry.
            record_alerts(alerts)
        if state != self.state:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            temporary = self.path.with_suffix(".tmp")
            temporary.write_text(json.dumps(state), encoding="utf-8")
            temporary.replace(self.path)
            self.state = state
        return alerts


class CodexLimitMonitor:
    def __init__(
        self, directory, *, command=codex_command, interval=60, timeout=20, record_alerts=None
    ):
        self.ledger = LimitLedger(Path(directory) / "codex-limit-alerts.json")
        self.command = command
        self.interval = interval
        self.timeout = timeout
        self.record_alerts = record_alerts
        self.condition = threading.Condition(threading.RLock())
        self.stop = threading.Event()
        self.wake = threading.Event()
        self.enabled = False
        self.thread = None
        self.process = None
        self.serial = 0
        self.events = []
        self.status = {"state": "disabled", "windows": {}, "credits": None, "updatedAt": None}

    def configure(self, enabled):
        with self.condition:
            if self.enabled != enabled:
                self.enabled = enabled
                self.events.clear()
                self.status = {
                    "state": "connecting" if enabled else "disabled",
                    "windows": {},
                    "credits": None,
                    "updatedAt": None,
                }
                self.condition.notify_all()
                self.wake.set()
            if self.thread is None and enabled and not self.stop.is_set():
                self.thread = threading.Thread(target=self._run, name="codex-limits", daemon=True)
                self.thread.start()

    def snapshot(self, wait=0):
        with self.condition:
            if wait and self.enabled and not self.events and not self.stop.is_set():
                self.condition.wait(timeout=min(wait, 25))
            result = {**deepcopy(self.status), "enabled": self.enabled, "events": self.events}
            self.events = []
            return result

    def _status(self, state, windows=None, credits=None):
        with self.condition:
            if not self.enabled:
                state, windows, credits = "disabled", None, None
            self.status = {
                "state": state,
                "windows": windows or {},
                "credits": credits,
                "updatedAt": time.time() if windows or credits else None,
            }
            self.condition.notify_all()

    def _accept(self, payload):
        windows = {
            key: value
            for key, value in quota_windows(payload).items()
            if value["resetsAt"] > time.time()
        }
        credits = credit_snapshot(payload)
        account_id = payload.get("accountId") if isinstance(payload, dict) else None
        account = (
            hashlib.sha256((self.account + ":" + account_id).encode()).hexdigest()
            if isinstance(account_id, str) and account_id
            else self.account
        )
        with self.condition:
            if not self.enabled or self.stop.is_set():
                return
            alerts = self.ledger.update(account, windows, record_alerts=self.record_alerts)
            self.events.extend({"event": "codex-limit", **alert} for alert in alerts)
            self.events = self.events[-20:]
            self._status("ready" if windows or credits else "unavailable", windows, credits)

    def _active(self):
        return self.enabled and not self.stop.is_set()

    def _read(self, process, inbox):
        try:
            while True:
                line = process.stdout.readline(1024 * 1024 + 1)
                if not line or len(line) > 1024 * 1024:
                    break
                message = json.loads(line)
                if not isinstance(message, dict):
                    break
                inbox.put_nowait(message)
        except (OSError, ValueError, queue.Full):
            pass
        finally:
            try:
                inbox.put_nowait(None)
            except queue.Full:
                pass

    def _send(self, method, params=None, identifier=None):
        message = {"method": method}
        if params is not None:
            message["params"] = params
        if identifier is not None:
            message["id"] = identifier
        self.process.stdin.write((json.dumps(message) + "\n").encode())
        self.process.stdin.flush()

    def _receive(self, timeout):
        try:
            message = self.inbox.get(timeout=timeout)
        except queue.Empty:
            if self.process.poll() is not None:
                raise MonitorError("Codex App Server stopped.")
            return {}
        if message is None:
            raise MonitorError("Codex App Server disconnected.")
        method = message.get("method")
        if method == "account/rateLimits/updated":
            params = message.get("params")
            fingerprint = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()
            if fingerprint != self.last_notification:
                self.last_notification = fingerprint
                notified = quota_windows(params)
                credits = credit_snapshot(params)
                if (
                    not notified
                    or any(
                        self.status["windows"].get(key) != value for key, value in notified.items()
                    )
                    or (credits is not None and credits != self.status["credits"])
                ):
                    self.refresh = True
        elif method == "account/updated":
            params = message.get("params")
            if isinstance(params, dict) and params.get("authMode") != self.auth_mode:
                self.refresh = True
        elif method and "id" in message:
            # No server-initiated operation or external token handoff is authorized here.
            response = {
                "id": message["id"],
                "error": {"code": -32601, "message": "Unsupported method"},
            }
            self.process.stdin.write((json.dumps(response) + "\n").encode())
            self.process.stdin.flush()
        return message

    def _request(self, method, params=None):
        self.serial += 1
        identifier = self.serial
        self._send(method, params, identifier)
        deadline = time.monotonic() + self.timeout
        while self._active():
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise MonitorError("Codex App Server timed out.")
            message = self._receive(min(0.2, remaining))
            if message.get("id") == identifier and "method" not in message:
                if "error" in message or "result" not in message:
                    error = message.get("error")
                    code = error.get("code") if isinstance(error, dict) else None
                    code = code if type(code) is int else "unknown"
                    raise MonitorError(f"Codex App Server rejected the read request ({code}).")
                return message["result"]
        raise MonitorError("Monitoring stopped.")

    def _session(self):
        self.inbox = queue.Queue(maxsize=256)
        self.refresh = False
        self.auth_mode = None
        self.last_notification = None
        self.process = start_owned_process(
            self.command(),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        reader = threading.Thread(target=self._read, args=(self.process, self.inbox), daemon=True)
        reader.start()
        try:
            self._request(
                "initialize",
                {
                    "clientInfo": {
                        "name": "mika_limits",
                        "title": "Mika quota monitor",
                        "version": "1.0",
                    }
                },
            )
            self._send("initialized")
            next_read = 0
            last_read = -float("inf")
            while self._active():
                if (
                    self.refresh and time.monotonic() - last_read >= 1
                ) or time.monotonic() >= next_read:
                    self.refresh = False
                    identity = self._request("account/read", {"refreshToken": False})
                    account = identity.get("account") if isinstance(identity, dict) else None
                    if not isinstance(account, dict) or account.get("type") != "chatgpt":
                        raise MonitorError("Codex ChatGPT sign-in is unavailable.")
                    self.auth_mode = account["type"]
                    # Persist a one-way account discriminator, never account data or tokens.
                    self.account = hashlib.sha256(
                        json.dumps(
                            {key: account.get(key) for key in ("email", "id", "organizationId")},
                            sort_keys=True,
                        ).encode()
                    ).hexdigest()
                    self._accept(self._request("account/rateLimits/read"))
                    last_read = time.monotonic()
                    next_read = time.monotonic() + self.interval
                    self.retry = 1
                else:
                    self._receive(min(0.2, max(0, next_read - time.monotonic())))
        finally:
            self._close_process()
            reader.join(timeout=2)

    def _close_process(self):
        process = self.process
        if process is None:
            return
        try:
            if process.stdin:
                try:
                    process.stdin.close()
                except OSError:
                    pass
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            if not close_owned_process_tree(process):
                process.kill()
            process.wait(timeout=3)
        finally:
            close_owned_process_tree(process)
            if process.stdout:
                process.stdout.close()
            self.process = None

    def _run(self):
        self.retry = 1
        while not self.stop.is_set():
            if not self.enabled:
                self.wake.wait(0.5)
                self.wake.clear()
                continue
            self._status("connecting")
            try:
                self._session()
            except (OSError, ValueError, MonitorError, subprocess.SubprocessError):
                if self._active():
                    self._status("unavailable")
                    self.wake.wait(self.retry)
                    self.retry = min(60, self.retry * 2)
            finally:
                self.wake.clear()
                if not self.enabled:
                    self._status("disabled")

    def close(self):
        self.stop.set()
        self.wake.set()
        with self.condition:
            self.condition.notify_all()
        if self.thread:
            self.thread.join(timeout=8)
