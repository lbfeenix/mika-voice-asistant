"""Distribution defaults, kept separate from saved user preferences."""

from copy import deepcopy
import json
import math
import re
from pathlib import Path
from mika.runtime_options import validate_runtime
from mika.reaction_config import validate_reactions
from mika.state_config import validate_states
from mika.message_format import parse_message

DEFAULTS_PATH = Path(__file__).resolve().parents[1] / "config.defaults.json"
LLM_DISABLED = "The language model is disabled. Only local commands are available."


def validate_remark_schedule(values, partial=False):
    limits = {
        "remarkIntervalMin": (1 / 60, 1440),
        "remarkIntervalMax": (1 / 60, 1440),
        "remarkRepeatMinutes": (1 / 60, 10080),
    }
    for key, (lower, upper) in limits.items():
        if partial and key not in values:
            continue
        if type(values.get(key)) not in (int, float) or not lower <= values[key] <= upper:
            raise ValueError("Invalid remark scheduling value: " + key)
    for key in ("remarkQuietStart", "remarkQuietEnd"):
        if partial and key not in values:
            continue
        if not isinstance(values.get(key), str) or not re.fullmatch(
            r"(?:[01]\d|2[0-3]):[0-5]\d", values[key]
        ):
            raise ValueError("Invalid remark quiet-hours time: " + key)
    if {"remarkIntervalMin", "remarkIntervalMax"} <= values.keys() and values[
        "remarkIntervalMin"
    ] > values["remarkIntervalMax"]:
        raise ValueError("Minimum remark interval must not exceed maximum.")


def validate_remark_library(items):
    """Validate a complete library, including an intentionally empty override."""
    if not isinstance(items, list) or len(items) > 500:
        raise ValueError("remarkLibrary must be an array of at most 500 remarks.")
    identifiers = set()
    moods = {"Cheerful", "Playful", "Thoughtful", "Vocal expressions"}
    emotions = {None, "happy", "sad", "angry", "surprised", "relaxed", "wink"}
    gestures = {
        None,
        "nod",
        "shake",
        "think",
        "explain",
        "explainLeft",
        "shrug",
        "explainBoth",
        "bow",
        "welcome",
        "amused",
        "curious",
        "wake",
        "waveBoth",
        "question-end",
        "stop",
    }
    for item in items:
        if not isinstance(item, dict) or set(item) != {"id", "mood", "emotion", "gesture", "text"}:
            raise ValueError("Each remark must define id, mood, emotion, gesture and text.")
        identifier = item["id"]
        if (
            not isinstance(identifier, str)
            or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,79}", identifier)
            or identifier in identifiers
        ):
            raise ValueError(
                "Remark IDs must be unique lowercase identifiers of at most 80 characters."
            )
        identifiers.add(identifier)
        if (
            not isinstance(item["mood"], str)
            or item["mood"] not in moods
            or item["emotion"] is not None
            and not isinstance(item["emotion"], str)
            or item["gesture"] is not None
            and not isinstance(item["gesture"], str)
        ):
            raise ValueError("Invalid remark mood, emotion or gesture.")
        if item["emotion"] not in emotions or item["gesture"] not in gestures:
            raise ValueError("Unsupported remark emotion or gesture.")
        texts = item["text"]
        if (
            not isinstance(texts, dict)
            or set(texts) != {"cs", "en"}
            or any(
                not isinstance(text, str)
                or len(text) > 1000
                or any(ord(char) < 32 for char in text)
                for text in texts.values()
            )
        ):
            raise ValueError(
                "Each remark needs cs and en texts of at most 1000 characters without control characters."
            )
        for text in texts.values():
            parse_message(text)


def validate_recognition(options, partial=False):
    """Reject invalid tuning before opening the microphone or loading a model."""
    numeric = {
        "referenceMinWords": (5, 30),
        "referenceMaxSeconds": (2, 15),
        "referenceTargetMaxSeconds": (0.5, 8),
        "referenceMaxAgeSeconds": (0, 1800),  # Legacy setting; saved references no longer expire.
        "referenceGapMs": (100, 1000),
        "diagnosticMaxRecords": (1, 200),
        "questionArchiveMaxRecords": (1, 200),
        "preRollMs": (0, 3000),
        "startMs": (10, 1000),
        "continuationMs": (10, 1000),
        "minVoicedMs": (0, 3000),
        "outputCooldownMs": (0, 5000),
        "beamSize": (1, 20),
        "temperature": (0, 1),
        "commandContextMaxSeconds": (1, 30),
        "vadThreshold": (0, 1),
        "vadMinSpeechMs": (0, 3000),
        "vadSilenceMs": (0, 5000),
        "vadSpeechPadMs": (0, 3000),
    }
    flags = (
        "automaticVad",
        "conditionOnPreviousText",
        "commandContext",
        "diagnosticRecording",
        "questionArchive",
        "referenceAudio",
    )
    expected = set(numeric) | set(flags) | {"microphone", "qualityLevels"}
    if (
        not isinstance(options, dict)
        or not set(options) <= expected
        or not partial
        and set(options) != expected
    ):
        raise ValueError("Invalid speechRecognition options.")
    for key, (lower, upper) in numeric.items():
        if partial and key not in options:
            continue
        value = options[key]
        if (
            type(value) not in (int, float)
            or not math.isfinite(value)
            or not lower <= value <= upper
            or key
            in (
                "beamSize",
                "diagnosticMaxRecords",
                "questionArchiveMaxRecords",
                "referenceMinWords",
            )
            and type(value) is not int
        ):
            raise ValueError("Invalid speechRecognition value: " + key)
    if {"preRollMs", "startMs"} <= set(options) and options["preRollMs"] < options["startMs"]:
        raise ValueError("speechRecognition.preRollMs must cover startMs.")
    if any(type(options[key]) is not bool for key in flags if key in options):
        raise ValueError("Invalid speechRecognition flag.")
    microphones = options.get("microphone", {})
    if (
        not isinstance(microphones, dict)
        or not set(microphones) <= {"manual", "listener"}
        or not partial
        and set(microphones) != {"manual", "listener"}
    ):
        raise ValueError("Invalid speechRecognition microphone modes.")
    for mode in microphones.values():
        fields = {"echoCancellation", "noiseSuppression", "autoGainControl"}
        if (
            not isinstance(mode, dict)
            or not set(mode) <= fields
            or not partial
            and set(mode) != fields
            or any(type(value) is not bool for value in mode.values())
        ):
            raise ValueError("Invalid speechRecognition microphone processing.")
    levels = options.get("qualityLevels", {})
    names = {"relaxed", "normal", "strict", "very-strict"}
    if (
        not isinstance(levels, dict)
        or not set(levels) <= names
        or not partial
        and set(levels) != names
    ):
        raise ValueError("Invalid speechRecognition quality levels.")
    fields = {
        "wordNoSpeech": (0, 1),
        "wordLogprob": (-10, 0),
        "noSpeech": (0, 1),
        "logprob": (-10, 0),
        "compressionRatio": (1, 10),
    }
    for level in levels.values():
        if (
            not isinstance(level, dict)
            or not set(level) <= set(fields)
            or not partial
            and set(level) != set(fields)
        ):
            raise ValueError("Invalid speechRecognition quality thresholds.")
        for key, (lower, upper) in fields.items():
            if partial and key not in level:
                continue
            value = level[key]
            if (
                type(value) not in (int, float)
                or not math.isfinite(value)
                or not lower <= value <= upper
            ):
                raise ValueError("Invalid speechRecognition quality threshold: " + key)


def load_defaults(path=None):
    source = Path(path) if path is not None else DEFAULTS_PATH
    try:
        document = json.loads(source.read_text(encoding="utf-8"))
        if type(document["version"]) is not int or document["version"] != 1:
            raise ValueError("Unsupported defaults version.")
        features = document.get("features", {})
        if not isinstance(features, dict) or type(features.get("geminiTts", False)) is not bool:
            raise ValueError("Invalid Gemini feature availability.")
        for section in ("settings", "device", "server", "homeAssistant", "animationRules"):
            if not isinstance(document[section], dict):
                raise ValueError("Invalid section: " + section)
        validate_recognition(document["speechRecognition"])
        validate_runtime(document["settings"])
        from mika.resource_policy import validate_monitor

        validate_monitor(document["resourceMonitor"])
        from mika.emoji_config import validate_emoji_mappings

        validate_emoji_mappings(document["settings"]["emojiMappings"])
        validate_remark_library(document["settings"]["remarkLibrary"])
        validate_reactions(document["settings"]["eventReactions"])
        validate_states(document["settings"]["companionStates"])
        validate_remark_schedule(document["settings"])
        port = document["server"]["port"]
        if type(port) is not int or not 1 <= port <= 65535:
            raise ValueError("Invalid server port.")
        device = document["device"]
        if (
            set(device) != {"browserLocation", "musicSource", "musicOutput"}
            or type(device["browserLocation"]) is not bool
            or any(not isinstance(device[key], str) for key in ("musicSource", "musicOutput"))
            or device["musicSource"]
            not in ("local-player", "microphone", "shared", "windows-loopback")
        ):
            raise ValueError("Invalid device defaults.")
        home = document["homeAssistant"]
        if (
            set(home) != {"url", "token", "enabled"}
            or not isinstance(home["url"], str)
            or home["token"] != ""
            or type(home["enabled"]) is not bool
        ):
            raise ValueError(
                "Invalid Home Assistant defaults. Keep credentials in protected user storage."
            )
        return document
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise ValueError(f"Could not load distribution defaults from {source}: {error}") from error


def merge_defaults(defaults, overrides):
    """Merge objects recursively; false, zero, empty text and arrays are explicit values."""
    result = deepcopy(defaults)
    for key, value in overrides.items():
        if isinstance(value, dict) and isinstance(result.get(key), dict):
            result[key] = merge_defaults(result[key], value)
        else:
            result[key] = deepcopy(value)
    return result
