"""Shared animation settings for paired renderers. Only send assigned motion metadata."""


def animation_settings(values, definitions, catalog, *, extra_ids=()):
    """Select the motion rules used by states, scheduled reactions and paired commands."""
    events = {
        item["event"]: {key: item[key] for key in ("id", "animations", "selection", "cooldown")}
        for item in definitions
        if item["enabled"]
        and item["event"]
        in (
            "idle",
            "thinking",
            "speaking",
            "question-input-completed",
            "music-dance",
            "person-present",
            "person-absent",
            "reminder-fired",
            "reminder-created",
            "reminder-cancelled",
            "error",
            "rejection",
        )
    }
    ids = {identifier for event in events.values() for identifier in event["animations"]}
    ids.update(
        rule["animation"]
        for rule in values["emojiMappings"]
        if rule["enabled"] and rule.get("animation")
    )
    states = values["companionStates"]
    ids.update(
        state[key]
        for state in states
        for key in ("entryAnimation", "animation", "exitAnimation")
        if state.get(key)
    )
    return {
        "states": states,
        "dance": {
            "intensity": float(values["musicDanceIntensity"]),
            "rhythm": values["musicDanceRhythm"],
            "randomTurning": values["musicDanceRandomTurning"],
            "tolerance": values["musicBpmTolerance"],
            "timing": {
                "hold": values["musicTempoHold"],
                "fade": values["musicTempoFade"],
                "attack": values["musicDanceAttack"],
                "release": values["musicDanceRelease"],
            },
        },
        "idle": values["avatarIdle"],
        "lookAt": values["avatarLookAt"],
        "emotions": values["avatarEmotions"],
        "enabled": values["avatarRandomIdle"],
        "min": values["avatarIdleMin"],
        "max": values["avatarIdleMax"],
        "events": events,
        "motions": motion_rules(sorted(ids.union(extra_ids)), values, catalog, assigned_only=True),
    }


def motion_rules(ids, values, catalog, *, assigned_only=False):
    motions = []
    imported = {}
    if any(not identifier.startswith("system-") for identifier in ids):
        imported = {item["id"]: item["rules"] for item in catalog()["items"]}
    for identifier in ids:
        if identifier.startswith("system-"):
            rules = values["systemAnimationRules"].get(identifier[7:], {})
        else:
            if assigned_only and identifier not in imported:
                continue
            rules = imported.get(identifier, {})
        motions.append(
            {
                "id": identifier,
                "rules": {
                    name: rules[name]
                    for name in ("repeatCount", "heightOffsetCm", "intensity", "danceBpm")
                    if name in rules
                },
            }
        )
    return motions
