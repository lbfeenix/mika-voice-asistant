"""Bounded, persistent resource-saving events without conversation content."""

from datetime import datetime
import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import uuid


class ResourceLog:
    def __init__(self, path):
        self.path = Path(path)
        self.session = uuid.uuid4().hex
        self.handler = None

    def __call__(self, event):
        if self.handler is None:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.handler = RotatingFileHandler(
                self.path, maxBytes=1024 * 1024, backupCount=3, encoding="utf-8"
            )
            self.handler.setFormatter(logging.Formatter("%(message)s"))
        payload = {
            "timestamp": datetime.now().astimezone().isoformat(timespec="milliseconds"),
            "pid": os.getpid(),
            "session": self.session,
            **event,
        }
        record = logging.LogRecord(
            "mika.resources",
            logging.INFO,
            __file__,
            0,
            json.dumps(payload, ensure_ascii=False),
            (),
            None,
        )
        self.handler.handle(record)

    def close(self):
        if self.handler is not None:
            self.handler.close()
            self.handler = None
