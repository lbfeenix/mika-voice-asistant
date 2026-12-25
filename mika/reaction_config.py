"""Validation for authored event reactions, independent of animation rules."""

import re
import unicodedata
from mika.message_format import format_message, parse_message

EVENTS = {
    "work-attach",
    "work-close",
    "work-copy",
    "work-help",
    "work-undo",
    "dictation-open",
    "dictation-close",
    "dictation-new",
    "dictation-pause",
    "dictation-read",
    "dictation-resume",
    "photo-retake",
    "development-draft",
    "codex-limit",
    "development-start",
    "elevenlabs-limit",
    "recording-limit",
    "recording-warning",
    "photo-open",
    "photo-capture",
    "photo-cancel",
    "person-present",
    "person-absent",
    "actions-stop",
    "conversation-new",
    "daily-briefing",
    "wake",
    "stop",
    "question-input-completed",
    "thinking",
    "speaking",
    "speech-stop",
    "repeat",
    "idle",
    "music-start",
    "music-stop",
    "dance-start",
    "dance-stop",
    "music-dance",
    "playback-artist",
    "playback-next",
    "playback-pause",
    "playback-play",
    "playback-previous",
    "playback-stop",
    "knowledge-changed",
    "visual-knowledge",
    "visual-world-next",
    "visual-world-context",
    "visual-zoom-in",
    "visual-zoom-out",
    "visual-world",
    "visual-topics",
    "visual-memory",
    "visual-projects",
    "visual-close",
    "reminder-created",
    "reminder-cancelled",
    "reminder-fired",
    "error",
    "rejection",
    "custom",
}


def phrase_key(phrase):
    normalized = "".join(
        char
        for char in unicodedata.normalize("NFD", phrase.lower())
        if not unicodedata.combining(char)
    )
    return " ".join(re.findall(r"[^\W_]+", normalized))


def phrase_forms(phrase):
    """Return comparable command forms for every supported gender combination."""
    return tuple(
        phrase_key(format_message(phrase, {"assistantGender": assistant, "profileGender": user}))
        for assistant in ("feminine", "masculine")
        for user in ("feminine", "masculine")
    )


def command_context(event):
    """Return the tool scope; an empty scope can coexist with every tool."""
    if event in {"photo-cancel", "photo-capture", "photo-retake"}:
        return "photo"
    if event.startswith("dictation-") and event != "dictation-open":
        return "dictation"
    return ""


def commands_overlap(first, second):
    left, right = command_context(first), command_context(second)
    return not left or not right or left == right


def register_phrase(triggers, key, identifier, event):
    owners = triggers.setdefault(key, [])
    if any(owner != identifier and commands_overlap(event, scope) for owner, scope in owners):
        raise ValueError("A trigger phrase is already assigned to another event in this context.")
    if (identifier, event) not in owners:
        owners.append((identifier, event))


def validate_reactions(items):
    if not isinstance(items, list) or len(items) > 200:
        raise ValueError("eventReactions must be an array of at most 200 reactions.")
    identifiers, triggers = set(), {}
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("Invalid event definition.")
        validate_event(item, identifiers, triggers)


def validate_event(item, identifiers, triggers):
    """Validate the event definition schema."""
    from mika.animation_interactions import CLICK_PARTS

    expected = {
        "id",
        "event",
        "name",
        "enabled",
        "text",
        "animations",
        "selection",
        "phrases",
        "timing",
        "cooldown",
        "clickParts",
    }
    if not expected <= set(item) or not set(item) <= expected | {
        "vocalReaction",
        "modelCallable",
        "modelDescription",
    }:
        raise ValueError("Invalid event definition fields.")
    if type(item.get("modelCallable", item["event"] == "custom")) is not bool:
        raise ValueError("Invalid model event availability.")
    description = item.get("modelDescription", "")
    if (
        not isinstance(description, str)
        or len(description) > 1000
        or any(ord(char) < 32 for char in description)
    ):
        raise ValueError("Invalid model event description.")
    sound = item.get("vocalReaction", "")
    if not isinstance(sound, str) or not re.fullmatch(r"[a-z0-9_-]{0,80}", sound):
        raise ValueError("Invalid saved vocal reaction type.")
    identifier = item["id"]
    if (
        not isinstance(identifier, str)
        or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,79}", identifier)
        or identifier in identifiers
    ):
        raise ValueError("Event IDs must be unique lowercase identifiers.")
    identifiers.add(identifier)
    event = item["event"]
    if not isinstance(event, str) or event not in EVENTS:
        raise ValueError("Unknown system event.")
    if event != "custom":
        if event in triggers:
            raise ValueError("Only one definition is allowed per system event.")
        triggers[event] = identifier
    if (
        not isinstance(item["name"], str)
        or len(item["name"]) > 160
        or any(ord(char) < 32 for char in item["name"])
        or event == "custom"
        and not item["name"].strip()
        or event != "custom"
        and item["name"]
    ):
        raise ValueError("Only custom events have an editable, nonempty name.")
    if (
        type(item["enabled"]) is not bool
        or item["selection"] not in ("random", "sequence")
        or item["timing"] not in ("together", "before")
        or type(item["cooldown"]) is not int
        or not 0 <= item["cooldown"] <= 3600
    ):
        raise ValueError("Invalid event playback settings.")
    animations = item["animations"]
    if (
        not isinstance(animations, list)
        or len(animations) > 100
        or any(
            not isinstance(value, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", value)
            for value in animations
        )
        or len(set(animations)) != len(animations)
    ):
        raise ValueError("Use unique animation identifiers, up to 100 per event.")
    parts = item["clickParts"]
    if (
        not isinstance(parts, list)
        or any(not isinstance(part, str) or part not in CLICK_PARTS for part in parts)
        or len(set(parts)) != len(parts)
    ):
        raise ValueError("Invalid event double-click areas.")
    for field, count, length in [("text", 40, 1000), ("phrases", 20, 1000)]:
        texts = item[field]
        if not isinstance(texts, dict) or set(texts) != {"cs", "en"}:
            raise ValueError("Event texts and phrases must define cs and en.")
        if event == "knowledge-changed" and (
            parts or any(texts.values()) or item.get("modelCallable")
        ):
            raise ValueError("The knowledge reaction runs only after a successful change.")
        for language, variants in texts.items():
            if (
                not isinstance(variants, list)
                or len(variants) > count
                or any(
                    not isinstance(value, str)
                    or not value.strip()
                    or len(value) > length
                    or any(ord(char) < 32 for char in value)
                    for value in variants
                )
            ):
                raise ValueError("Invalid event text or trigger phrase.")
            for value in variants:
                parse_message(value)
            if field == "phrases":
                for phrase in variants:
                    normalized = phrase_key(phrase)
                    if not normalized:
                        raise ValueError("Event phrases must contain words.")
                    key = ("phrase", language, normalized)
                    register_phrase(triggers, key, identifier, event)
                    for assistant_gender in ("feminine", "masculine"):
                        for user_gender in ("feminine", "masculine"):
                            rendered = format_message(
                                phrase,
                                {
                                    "assistantGender": assistant_gender,
                                    "profileGender": user_gender,
                                },
                            )
                            if not phrase_key(rendered) or len(rendered) > 80:
                                raise ValueError(
                                    "Each rendered trigger phrase must contain 1 to 80 characters."
                                )
                            rendered_key = (
                                "rendered",
                                language,
                                assistant_gender,
                                user_gender,
                                phrase_key(rendered),
                            )
                            register_phrase(triggers, rendered_key, identifier, event)
