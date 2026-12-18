"""Read-only monthly ElevenLabs credit monitoring."""

from copy import deepcopy
from pathlib import Path
import threading
import time

from mika.codex_limits import LimitLedger
from mika.elevenlabs import ElevenLabsError

EVENT = "elevenlabs-limit"


class ElevenLabsLimitMonitor:
    def __init__(self, directory, *, read, record_alerts, interval=60):
        self.ledger = LimitLedger(
            Path(directory) / "elevenlabs-limit-alerts.json", event=EVENT, window_keys={"monthly"}
        )
        self.read = read
        self.record_alerts = record_alerts
        self.interval = interval
        self.condition = threading.Condition()
        self.thread = None
        self.enabled = False
        self.closed = False
        self.revision = 0
        self.events = []
        self.status = {"state": "disabled", "credits": None}

    def configure(self, enabled, *, refresh=False):
        with self.condition:
            if self.closed or (self.enabled == enabled and not (enabled and refresh)):
                return
            self.enabled = enabled
            self.revision += 1
            self.events.clear()
            self.status = {"state": "connecting" if enabled else "disabled", "credits": None}
            if enabled and self.thread is None:
                self.thread = threading.Thread(
                    target=self._run, name="elevenlabs-limits", daemon=True
                )
                self.thread.start()
            self.condition.notify_all()

    def snapshot(self, wait=0):
        with self.condition:
            if wait and self.enabled and not self.events and not self.closed:
                self.condition.wait(timeout=min(wait, 25))
            events, self.events = self.events, []
            return {**deepcopy(self.status), "enabled": self.enabled, "events": events}

    def _accept(self, account, credits, now):
        if account is None:
            self.status = {"state": "no-key", "credits": None}
            return
        self.status = {"state": "ready" if credits else "unavailable", "credits": credits}
        if not credits or credits.get("resetsAt", 0) <= now or credits["limit"] <= 0:
            return
        window = {**credits, "remainingPercent": 100 * credits["remaining"] / credits["limit"]}
        alerts = self.ledger.update(
            account, {"monthly": window}, now=now, record_alerts=self.record_alerts
        )
        self.events = (self.events + [{"event": EVENT, **alert} for alert in alerts])[-20:]

    def _run(self):
        while True:
            with self.condition:
                self.condition.wait_for(lambda: self.enabled or self.closed)
                if self.closed:
                    return
                revision = self.revision
            try:
                account, credits = self.read()
                with self.condition:
                    if not self.closed and revision == self.revision:
                        self._accept(account, credits, time.time())
            except (ElevenLabsError, OSError):
                with self.condition:
                    if not self.closed and revision == self.revision:
                        self.status = {"state": "unavailable", "credits": None}
            with self.condition:
                self.condition.notify_all()
                self.condition.wait_for(
                    lambda: self.closed or revision != self.revision, timeout=self.interval
                )

    def close(self):
        with self.condition:
            self.closed = True
            self.condition.notify_all()
        if self.thread:
            self.thread.join(timeout=2)
