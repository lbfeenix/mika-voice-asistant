"""Persist explicit component disablement without changing saved voices or content."""

from copy import deepcopy
import json
from pathlib import Path


MANAGED_COMPONENTS = ("stt", "xtts")


def disabled_components(defaults, config):
    values = config.get("componentManagement", defaults.get("componentManagement", {}))
    if not isinstance(values, dict):
        raise ValueError("Invalid component management configuration.")
    disabled = values.get("disabled", defaults.get("componentManagement", {}).get("disabled", []))
    if not isinstance(disabled, list) or any(
        not isinstance(item, str) or not item for item in disabled
    ):
        raise ValueError("Invalid disabled voice components.")
    return [item for item in disabled if item in MANAGED_COMPONENTS]


def component_enabled(root, identifier):
    root = Path(root)
    defaults = json.loads((root / "config.defaults.json").read_text(encoding="utf-8"))
    path = root / ".local/config.json"
    config = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    return identifier not in disabled_components(defaults, config)


def component_preferences(defaults, config, identifier, enabled):
    result = deepcopy(config)
    disabled = [item for item in disabled_components(defaults, config) if item != identifier]
    if not enabled:
        disabled.append(identifier)
    result.setdefault("componentManagement", {})["disabled"] = disabled
    return result
