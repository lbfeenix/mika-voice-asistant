"""Opt-in local recording of model request and response bodies."""

from dataclasses import asdict, is_dataclass
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import threading


LOG_PATH = Path(__file__).resolve().parents[1] / "logs" / "llm-requests.jsonl"
LOCK = threading.Lock()


def create_logger(enabled, provider, model, conversation_id, turn_id):
    if not enabled:
        return None

    metadata = {
        "provider": provider,
        "model": model,
        "conversation_id": conversation_id,
        "turn_id": turn_id,
    }
    failed = False

    def record(kind, payload):
        nonlocal failed
        entry = {
            **metadata,
            "timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
            "kind": kind,
            "payload": payload,
        }
        try:
            serialized = json.dumps(entry, ensure_ascii=False, default=encode_value)
            with LOCK:
                LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
                with LOG_PATH.open("a", encoding="utf-8", newline="\n") as stream:
                    stream.write(serialized + "\n")
                    stream.flush()
        except (OSError, TypeError, ValueError) as error:
            if not failed:
                failed = True
                print(
                    "Could not write the opt-in LLM diagnostic log: " + str(error), file=sys.stderr
                )

    return record


def encode_value(value):
    if is_dataclass(value):
        return asdict(value)
    raise TypeError("Unsupported LLM diagnostic value: " + type(value).__name__)
