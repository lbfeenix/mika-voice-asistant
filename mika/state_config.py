"""Validation for user-authored persistent companion states."""

import re
import math
import json
from pathlib import Path


TRANSITION_DEFAULTS = {
    "entryAnimation": "",
    "exitAnimation": "",
    "entryDuration": 1.0,
    "exitDuration": 1.0,
}


def bundled_states(project_root=None):
    root = project_root or Path(__file__).resolve().parent.parent
    path = root / "web/assets/states/catalog.json"
    if not path.exists():
        return []
    if path.stat().st_size > 1024 * 1024:
        raise ValueError("Bundled state catalog is too large.")
    document = json.loads(path.read_text(encoding="utf-8"))
    items = document.get("states") if isinstance(document, dict) else None
    validate_states(items)
    if any(not item["id"].startswith("builtin-") for item in items):
        raise ValueError("Bundled state IDs must start with builtin-.")
    return items


def validate_states(items):
    if not isinstance(items, list) or len(items) > 200:
        raise ValueError("companionStates must be an array of at most 200 states.")
    identifiers, starts = set(), set()
    fields = {
        "id",
        "name",
        "animation",
        "startEvents",
        "endEvents",
        "disableRemarks",
        "disableIdle",
    }
    for item in items:
        if (
            not isinstance(item, dict)
            or not fields <= set(item)
            or set(item) - fields - set(TRANSITION_DEFAULTS)
        ):
            raise ValueError("Invalid companion state fields.")
        identifier = item["id"]
        if (
            not isinstance(identifier, str)
            or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,79}", identifier)
            or identifier in identifiers
        ):
            raise ValueError("State IDs must be unique lowercase identifiers.")
        identifiers.add(identifier)
        name = item["name"]
        if (
            not isinstance(name, str)
            or not name.strip()
            or len(name) > 160
            or any(ord(char) < 32 for char in name)
        ):
            raise ValueError("A state needs a name of at most 160 characters.")
        for key in ("animation", "entryAnimation", "exitAnimation"):
            animation = item.get(key, "")
            if not isinstance(animation, str) or not re.fullmatch(
                r"[a-zA-Z0-9_-]{0,100}", animation
            ):
                raise ValueError("Invalid state animation identifier.")
        for key in ("entryDuration", "exitDuration"):
            duration = item.get(key, TRANSITION_DEFAULTS[key])
            if (
                type(duration) not in (int, float)
                or not math.isfinite(duration)
                or not 0 <= duration <= 60
            ):
                raise ValueError("State transition duration must be between 0 and 60 seconds.")
        if any(type(item[key]) is not bool for key in ("disableRemarks", "disableIdle")):
            raise ValueError("Invalid state behavior flags.")
        for key in ("startEvents", "endEvents"):
            events = item[key]
            if (
                not isinstance(events, list)
                or len(events) > 200
                or any(
                    not isinstance(event, str)
                    or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,79}", event)
                    for event in events
                )
                or len(set(events)) != len(events)
            ):
                raise ValueError("State events must be unique event identifiers.")
        if set(item["startEvents"]) & set(item["endEvents"]):
            raise ValueError("An event cannot both start and end the same state.")
        if starts & set(item["startEvents"]):
            raise ValueError("A starting event can belong to only one state.")
        starts.update(item["startEvents"])
