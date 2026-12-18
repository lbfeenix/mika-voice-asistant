"""Validate editable avatar lighting presets without fixing their content in code."""

import math
import re


def validate_lighting_profiles(profiles):
    if not isinstance(profiles, list) or len(profiles) > 32:
        raise ValueError("Invalid avatar lighting profiles.")
    ids = set()
    for profile in profiles:
        if (
            not isinstance(profile, dict)
            or set(profile) != {"id", "label", "lights"}
            or not isinstance(profile["id"], str)
            or not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", profile["id"])
            or profile["id"] in ids
            or not isinstance(profile["label"], dict)
            or not profile["label"]
            or not all(
                isinstance(k, str) and isinstance(v, str) and len(v) <= 160
                for k, v in profile["label"].items()
            )
            or not isinstance(profile["lights"], list)
            or len(profile["lights"]) > 8
        ):
            raise ValueError("Invalid avatar lighting profile.")
        ids.add(profile["id"])
        for light in profile["lights"]:
            if not isinstance(light, dict) or light.get("type") not in (
                "hemisphere",
                "directional",
            ):
                raise ValueError("Invalid avatar light type.")
            fields = {"type", "color", "intensity"} | (
                {"groundColor"} if light["type"] == "hemisphere" else {"position"}
            )
            if set(light) != fields:
                raise ValueError("Invalid avatar light fields.")
            for key in ("color", "groundColor"):
                if key in light and (
                    not isinstance(light[key], str)
                    or not re.fullmatch(r"#[0-9a-fA-F]{6}", light[key])
                ):
                    raise ValueError("Invalid avatar light color.")
            intensity = light["intensity"]
            if (
                type(intensity) not in (int, float)
                or not math.isfinite(intensity)
                or not 0 <= intensity <= 10
            ):
                raise ValueError("Invalid avatar light intensity.")
            if "position" in light:
                position = light["position"]
                if (
                    not isinstance(position, list)
                    or len(position) != 3
                    or any(
                        type(v) not in (int, float) or not math.isfinite(v) or abs(v) > 100
                        for v in position
                    )
                    or not any(position)
                ):
                    raise ValueError("Invalid avatar light position.")
