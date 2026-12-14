"""Deliver reminders from the backend without loading voice or browser resources."""

import json
import os
from pathlib import Path
import subprocess
import threading
import time


class WindowsNotifications:
    def __init__(self, root, url):
        self.script = Path(root) / "scripts/windows_notification.ps1"
        self.url = url

    def send(self, item):
        if os.name != "nt":
            raise OSError("Native reminders require Windows.")
        executable = (
            Path(os.environ.get("SystemRoot", r"C:\Windows"))
            / "System32/WindowsPowerShell/v1.0/powershell.exe"
        )
        result = subprocess.run(
            [
                str(executable),
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(self.script),
            ],
            input=json.dumps({"id": item["id"], "text": item["text"], "url": self.url}),
            encoding="utf-8",
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=25,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        if result.returncode != 0:
            raise OSError("Windows could not accept the reminder. Check notification permissions.")


class ReminderDelivery:
    def __init__(self, scheduler, prefer_voice, sender, clock=time.monotonic):
        self.scheduler = scheduler
        self.prefer_voice = prefer_voice
        self.sender = sender
        self.clock = clock
        self.closed = threading.Event()
        self.thread = None
        self.retry_at = 0
        self.error = ""

    def start(self):
        if self.thread is None:
            self.thread = threading.Thread(target=self._loop, name="native-reminders", daemon=True)
            self.thread.start()

    def close(self):
        self.closed.set()
        if self.thread:
            self.thread.join(timeout=2)

    def tick(self):
        if self.clock() < self.retry_at:
            return
        # The scheduler owns the lock through delivery and acknowledgement. Browser
        # delivery cannot claim the same due reminder during native handoff.
        for item in self.scheduler.due_items():
            try:
                if self.scheduler.deliver(item["id"], self.sender, self.prefer_voice()):
                    self.error = ""
            except Exception as error:
                self.error = str(error)
                self.retry_at = self.clock() + 60
                break

    def _loop(self):
        while not self.closed.is_set():
            try:
                self.tick()
            except Exception as error:
                self.error = str(error)
            self.closed.wait(1)
