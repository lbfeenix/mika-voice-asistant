"""The settings registry shared by map rendering and local model actions."""

import json
from functools import lru_cache
from pathlib import Path

PLACE_TYPES = ("auto", "city", "region", "landmark")


@lru_cache(maxsize=1)
def map_settings():
    return json.loads(
        (Path(__file__).resolve().parents[1] / "data/world_map_settings.json").read_text(
            encoding="utf-8"
        )
    )


def world_layer_ids():
    # Local-only receiver and place layers cannot be selected by a portable map view.
    return [
        layer
        for group in map_settings()["groups"].values()
        for layer in group
        if layer not in ("local-adsb", "osm-places")
    ]


def world_layer_description():
    portable = set(world_layer_ids())
    return "\nAvailable map layers: " + ", ".join(
        f"{layer} ({label})"
        for group in map_settings()["groups"].values()
        for layer, label in group.items()
        if layer in portable
    )


def validate_world_layers(layers):
    allowed = world_layer_ids()
    if (
        not isinstance(layers, list)
        or len(layers) > len(allowed)
        or any(not isinstance(layer, str) or layer not in allowed for layer in layers)
    ):
        raise ValueError("Invalid visual layers.")
    if len(set(layers)) != len(layers):
        raise ValueError("Invalid visual layers.")
    return layers
