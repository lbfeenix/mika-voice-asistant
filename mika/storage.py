"""Local configuration, transactional chat history and bounded daily backups."""

from mika.config_defaults import (
    load_defaults,
    merge_defaults,
    validate_recognition,
    validate_remark_library,
    validate_remark_schedule,
)
from mika.elevenlabs import TTS_MODELS
from mika.gemini import MODELS as GEMINI_MODELS
from mika.resource_policy import RESOURCE_THRESHOLDS
from mika.message_translation import phrase_conflicts
from mika.reaction_config import phrase_forms, phrase_key, validate_reactions
from mika.state_config import validate_states, bundled_states
from mika.camera_config import LEGACY_CAMERA_ACTIONS, validate_camera_commands
from contextlib import contextmanager
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import threading
import uuid
from mika.file_storage import DiskFiles, backup_files
from mika.runtime_options import RUNTIME_OPTIONS, validate_runtime, public_runtime_options
from mika.topic_storage import TopicStorage, initialize as initialize_topics
from mika.knowledge import (
    KnowledgeStorage,
    apply_knowledge_command,
    initialize as initialize_knowledge,
)
from mika.notifications import NotificationHistory
from mika.message_format import parse_message
from mika.gender_migration import normalize_gender_settings
from mika.calendar_reminders import SYNC_INTERVALS
from mika.google_agenda import valid_sources
from mika.file_storage import atomic_bytes


class StorageError(RuntimeError):
    pass


CHECKS = {
    "chatgptBackgroundConsent",
    "waitingVocalEnabled",
    "monologueVocalEnabled",
    "cameraEnabled",
    "cameraHeadTracking",
    "cameraPixyInvertX",
    "cameraPixyInvertY",
    "cameraPixyTracking",
    "chatVisible",
    "autoStartListening",
    "vad",
    "autoTranscribe",
    "autoSendSTT",
    "codexLimitsEnabled",
    "elevenLabsLimitsEnabled",
    "listenWhileSpeaking",
    "interruptOnQuestion",
    "autoSpeak",
    "speechEnabled",
    "vrSpeakers",
    "vrMicrophone",
    "recognitionEnabled",
    "speechWholeResponse",
    "streamSpeech",
    "splitSpeechClauses",
    "xttsAudioStreaming",
    "remarksAutomatic",
    "remarkQuietHours",
    "remarkGestures",
    "avatarEnabled",
    "avatarLimitFps",
    "avatarIdle",
    "jarvisShowEffects",
    "jarvisShowSolarSystem",
    "jarvisSunCentered",
    "avatarLookAt",
    "avatarEmotions",
    "avatarRandomIdle",
    "musicDance",
    "musicDanceRandomTurning",
    "webSearch",
    "last30daysEnabled",
    "llmEnabled",
    "llmRequestLogging",
    "profileEnabled",
    "projectBubblesVisible",
    "assistantEnabled",
    "summaryEnabled",
    "memoryEnabled",
    "localCommandsLLM",
    "topicsEnabled",
    "weatherEnabled",
    "dailyBriefingAuto",
    "dailyBriefingCalendar",
    "dailyBriefingDate",
    "dailyBriefingTasks",
    "dailyBriefingWeather",
    "watchSummariesInChat",
    "googleTaskReminders",
}
CHOICES = {
    "developmentAgent": {"claude-code", "codex", "github-copilot"},
    "elevenLabsTtsModel": TTS_MODELS,
    "geminiTtsModel": set(GEMINI_MODELS.values()),
    "llmProvider": {"chatgpt", "ollama"},
    "onlineAccess": {"unreviewed", "local", "adult"},
    "ollamaKeepAliveSeconds": {"", "0", "30", "60", "120", "300", "600", "1800", "3600"},
    "localWebSearchProvider": {"ddgs", "none", "ollama"},
    "ddgsSearchRegion": {"auto", "cz-cs", "wt-wt"},
    "recordingPlaybackMode": {"headphones", "speakers"},
    "resourceMode": {"off", "automatic", "paused"},
    "avatarDisplayMode": {"transparent", "application", "fullscreen", "image"},
    "avatarShadows": {"none", "left", "right"},
    "avatarGround": {"none", "pedestal", "floor", "custom"},
    "uiLanguage": {"cs", "en"},
    "communicationLanguage": {"cs", "en"},
    "recognitionLanguage": {"communication", "cs", "en", "auto"},
    "model": {"elevenlabs", "large-v3", "turbo"},
    "device": {"cuda", "cpu"},
    "musicDanceIntensity": {"0.5", "1", "1.5", "2"},
    "musicDanceRhythm": {"auto", "half", "every"},
    "themeMode": {"dark", "light"},
    "themeColor": {"amber", "blue", "gray", "green", "rose", "turquoise", "violet"},
    "sttStrictness": {"relaxed", "normal", "strict", "very-strict"},
    "responseFormat": {"plain", "markdown", "markdown-extended"},
    "listenTimeout": {
        "0",
        "10",
        "20",
        "30",
        "45",
        "60",
        "90",
        "120",
        "180",
        "300",
        "600",
        "900",
        "1800",
    },
    "listenSilence": {"500", "1000", "1500", "2000", "2500", "3000"},
    "listenStartSilence": {"0", "500", "1000", "1500", "2000", "2500", "3000", "4000", "5000"},
    "speechSpeed": {"0.5", "0.7", "0.85", "1", "1.15", "1.3", "1.5"},
    "avatarView": {"portrait", "body", "free", "auto"},
    "profileAddress": {"auto", "informal", "formal"},
    "profileResponseLength": {"auto", "brief", "detailed"},
    "profileGender": {"masculine", "feminine"},
    "profileAgeGroup": {"auto", "under8", "8-12", "13-15", "16-17", "18plus"},
    "assistantGender": {"feminine", "masculine"},
    "weatherProvider": {"met-norway", "open-meteo"},
    "weatherRefreshMinutes": {"1", "5", "10", "30", "60"},
}
TEXTS = {
    "developmentProjectPath": 1024,
    "musicDirectory": 32767,
    "jarvisMotionRepliesCs": 40039,
    "jarvisMotionRepliesEn": 40039,
    "microphone": 256,
    "microphoneLabel": 256,
    "cameraDeviceLabel": 256,
    "cameraDevice": 256,
    "resourceGames": 4000,
    "avatarPictureFrame": 64,
    "avatarBackgroundImage": 64,
    "avatarGroundModel": 64,
    "avatarGroundColor": 7,
    "avatarLightingStyle": 80,
    "assistantAddress": 80,
    "staticLocation": 300,
    "chatModel": 256,
    "ollamaModel": 264,
    "speechVoice": 256,
    "profileDisplayName": 80,
    "profileName": 80,
    "profileAbout": 2000,
    "profileInstructions": 3000,
    "assistantName": 80,
    "assistantRole": 300,
    "assistantPersona": 2000,
}


def valid_height_offset(value):
    return value is None or (
        type(value) in (int, float) and math.isfinite(value) and -100 <= value <= 100
    )


def valid_camera_pose(pose):
    """Accept shared rotation and optional Free framing."""

    def vector(value):
        return (
            isinstance(value, list)
            and len(value) == 3
            and all(type(x) in (int, float) and abs(x) <= 10000 and math.isfinite(x) for x in value)
        )

    if not isinstance(pose, dict):
        return False
    if set(pose) == {"direction", "free"}:
        if not vector(pose["direction"]) or not math.isclose(
            math.hypot(*pose["direction"]), 1, abs_tol=1e-6
        ):
            return False
        free = pose["free"]
        return free is None or (
            isinstance(free, dict)
            and set(free) == {"distance", "target"}
            and vector(free["target"])
            and type(free["distance"]) in (int, float)
            and 0.00001 < free["distance"] <= 10000
        )
    return False


def migrate_jarvis_layers(values):
    legacy = {}
    for key in (
        "jarvisShowCities",
        "jarvisShowEarth",
        "jarvisShowMagnetosphere",
        "jarvisShowSatellitesGeo",
        "jarvisShowSatellitesLeo",
        "jarvisShowSatellitesMeo",
        "jarvisShowStarsAndPlanets",
    ):
        if key in values:
            legacy[key] = values.pop(key)
    if not legacy:
        return False
    if any(type(value) is not bool for value in legacy.values()):
        raise ValueError("Invalid Jarvis layer settings.")
    values.setdefault(
        "jarvisShowSolarSystem", legacy.get("jarvisShowEarth", True) or any(legacy.values())
    )
    return True


def validate_vr_audio(settings):
    if settings["vrAudioLimitMs"] < settings["vrAudioReserveMs"] + 10:
        raise ValueError("The PCM queue limit must exceed the audio reserve by at least 10 ms.")


def validated_settings(values):
    if not isinstance(values, dict):
        raise ValueError("Settings must be an object.")
    if values.get("avatarDisplayMode") == "jarvis":
        values = {
            **values,
            "avatarDisplayMode": "transparent",
            "avatarModel": "builtin-jarvis",
            "avatarEnabled": True,
        }
    result = {}
    for key, value in values.items():
        valid = False
        if key == "avatarPictureFrame":
            valid = isinstance(value, str) and (
                value == "" or re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", value) is not None
            )
        elif key == "avatarBackgroundImage":
            valid = isinstance(value, str) and (
                value == ""
                or re.fullmatch(r"[0-9a-f]{32}|builtin-[a-z0-9][a-z0-9_-]{0,55}", value) is not None
            )
        elif key == "avatarGroundModel":
            valid = isinstance(value, str) and (
                value == ""
                or re.fullmatch(r"[0-9a-f]{32}|builtin-[a-z0-9][a-z0-9_-]{0,55}", value) is not None
            )
        elif key == "avatarGroundColor":
            valid = isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value) is not None
        elif key in {"avatarGroundScale", "avatarGroundRotation", "avatarGroundOffset"}:
            lower, upper = {
                "avatarGroundScale": (0.05, 10),
                "avatarGroundRotation": (-180, 180),
                "avatarGroundOffset": (-2, 2),
            }[key]
            valid = type(value) in (int, float) and math.isfinite(value) and lower <= value <= upper
        elif key == "googleAgendaSources":
            valid = valid_sources(value)
        elif key == "googleCalendarSyncSeconds":
            valid = type(value) is int and value in SYNC_INTERVALS
        elif key in {"googleTaskReminderTime", "dailyBriefingTime"}:
            valid = isinstance(value, str) and re.fullmatch(
                r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", value
            )
        elif key == "cameraCommands":
            validate_camera_commands(value)
            valid = True
        elif key == "companionStates":
            validate_states(value)
            valid = True
        elif key == "eventReactions":
            validate_reactions(value)
            valid = True
        elif key == "avatarGroundAppearance":
            valid = (
                isinstance(value, dict)
                and set(value) <= {"color", "pedestalRadius", "pedestalHeight", "floorRadius"}
                and (
                    "color" not in value
                    or isinstance(value["color"], str)
                    and re.fullmatch(r"#[0-9a-fA-F]{6}", value["color"]) is not None
                )
                and all(
                    type(item) in (int, float) and math.isfinite(item) and 0 < item <= 10
                    for name, item in value.items()
                    if name != "color"
                )
            )
        elif key == "avatarShadowQuality":
            valid = (
                isinstance(value, dict)
                and set(value) <= {"mapSize", "filterRadius", "boundsPadding"}
                and all(
                    type(item) in (int, float) and math.isfinite(item) for item in value.values()
                )
                and (
                    "mapSize" not in value
                    or type(value["mapSize"]) is int
                    and value["mapSize"] in (512, 1024, 2048, 4096, 8192)
                )
                and ("filterRadius" not in value or 0 <= value["filterRadius"] <= 4)
                and ("boundsPadding" not in value or 0.01 <= value["boundsPadding"] <= 1)
            )
        elif key == "avatarLightingProfiles":
            from mika.avatar_lighting import validate_lighting_profiles

            validate_lighting_profiles(value)
            valid = True
        elif key == "emojiMappings":
            from mika.emoji_config import validate_emoji_mappings

            validate_emoji_mappings(value)
            valid = True
        elif key == "remarkLibrary":
            validate_remark_library(value)
            valid = True
        elif key in {
            "remarkIntervalMin",
            "remarkIntervalMax",
            "remarkRepeatMinutes",
            "remarkQuietStart",
            "remarkQuietEnd",
        }:
            validate_remark_schedule({key: value}, partial=True)
            valid = True
        elif key in {"avatarColorContrast", "avatarColorSaturation"}:
            valid = type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 2
        elif key == "avatarLightingBrightness":
            valid = type(value) in (int, float) and math.isfinite(value) and 0.25 <= value <= 2
        elif key == "avatarShadowContrast":
            valid = type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 1
        elif key in {"waitingVocalDelay", "monologueVocalDelay"}:
            valid = type(value) in (int, float) and math.isfinite(value) and 0.5 <= value <= 3600
        elif key in {"waitingVocalGroup", "monologueVocalGroup"}:
            if isinstance(value, str):
                value = [value] if value else []
            valid = (
                isinstance(value, list)
                and len(value) <= 200
                and all(
                    isinstance(item, str) and re.fullmatch(r"[a-z0-9_-]{1,80}", item)
                    for item in value
                )
                and len(set(value)) == len(value)
            )
        elif key in {"speechVolume", "remarkVolume", "reactionVolume"}:
            valid = type(value) is int and 0 <= value <= 100
        elif key == "speechRecognition":
            validate_recognition(value, partial=True)
            valid = True
        elif key == "systemAnimationRules":
            kinds = {
                "waveBoth",
                "explainLeft",
                "wake",
                "question-end",
                "nod",
                "shake",
                "think",
                "explain",
                "shrug",
                "explainBoth",
                "bow",
                "welcome",
                "amused",
                "curious",
            }
            valid = isinstance(value, dict) and set(value) <= kinds
            if valid:
                for rule in value.values():
                    valid = (
                        isinstance(rule, dict)
                        and {"name", "description"} <= set(rule)
                        and set(rule)
                        <= {"name", "description", "intensity", "repeatCount", "heightOffsetCm"}
                        and isinstance(rule["name"], str)
                        and 0 < len(rule["name"].strip()) <= 160
                        and not any(ord(c) < 32 for c in rule["name"])
                        and isinstance(rule["description"], str)
                        and len(rule["description"]) <= 1000
                        and valid_height_offset(rule.get("heightOffsetCm"))
                        and type(rule.get("repeatCount", 1)) is int
                        and 1 <= rule.get("repeatCount", 1) <= 20
                        and type(rule.get("intensity", 1)) in (int, float)
                        and rule.get("intensity", 1) in (0.5, 1, 1.5, 2)
                    )
                    if not valid:
                        break
        elif key == "languageProfiles":
            valid = isinstance(value, dict) and set(value) <= {"cs", "en"}
            if valid:
                for profile in value.values():
                    valid = isinstance(profile, dict) and set(profile) <= {
                        "assistantAddress",
                        "speechEngine",
                        "speechVoice",
                        "speechVoices",
                    }
                    if not valid:
                        break
                    for field, text in profile.items():
                        engines = {"elevenlabs", "gemini", "piper", "xtts"}
                        if field == "speechEngine":
                            valid = isinstance(text, str) and text in engines
                            if not valid:
                                break
                            continue
                        if field == "speechVoices":
                            valid = (
                                isinstance(text, dict)
                                and set(text) <= engines
                                and all(
                                    isinstance(voice, str)
                                    and len(voice) <= 256
                                    and not any(ord(char) < 32 for char in voice)
                                    for voice in text.values()
                                )
                            )
                            if not valid:
                                break
                            continue
                        valid = (
                            isinstance(text, str)
                            and len(text) <= (256 if field == "speechVoice" else 80)
                            and not any(ord(c) < 32 for c in text)
                        )
                        if field != "speechVoice":
                            valid = valid and bool(text.strip())
                        if not valid:
                            break
                    if not valid:
                        break
        elif key == "avatarCamera":
            valid = value is None or valid_camera_pose(value)
        elif key in {"avatarLastVrm", "avatarModel"}:
            valid = isinstance(value, str) and bool(
                re.fullmatch(r"builtin(?:-[a-z0-9][a-z0-9_-]{0,63})?|[0-9a-f]{32}", value)
            )
            if key == "avatarLastVrm" and value == "builtin-jarvis":
                valid = False
        elif key in RUNTIME_OPTIONS:
            validate_runtime({key: value}, partial=True)
            valid = True
        elif key in CHECKS:
            valid = isinstance(value, bool)
        elif key in CHOICES:
            valid = isinstance(value, str) and value in CHOICES[key]
        elif key in TEXTS:
            valid = (
                isinstance(value, str)
                and len(value) <= TEXTS[key]
                and not any(
                    ord(c) < 32
                    and not (
                        key
                        in (
                            "jarvisMotionRepliesCs",
                            "jarvisMotionRepliesEn",
                            "profileAbout",
                            "profileInstructions",
                            "assistantPersona",
                            "resourceGames",
                        )
                        and c in "\n\r\t"
                    )
                    for c in value
                )
            )
            if key == "assistantAddress":
                valid = valid and bool(value.strip())
            if valid and key in ("jarvisMotionRepliesCs", "jarvisMotionRepliesEn"):
                for line in value.splitlines():
                    parse_message(line)
        elif key in ("musicTempoHold", "musicTempoFade", "musicDanceAttack", "musicDanceRelease"):
            lower, upper = {
                "musicTempoHold": (0, 60),
                "musicTempoFade": (0.1, 30),
                "musicDanceAttack": (0.1, 5),
                "musicDanceRelease": (0.1, 60),
            }[key]
            valid = type(value) in (int, float) and math.isfinite(value) and lower <= value <= upper
        elif key in ("cameraArrivalSeconds", "cameraDepartureSeconds", "cameraConfidence"):
            lower, upper = (0.1, 1) if key == "cameraConfidence" else (0.5, 3600)
            valid = type(value) in (int, float) and math.isfinite(value) and lower <= value <= upper
        elif key == "cameraHeadTurnStrength":
            valid = type(value) is int and 0 <= value <= 200
        elif key == "workspaceAstronomy":
            valid = (
                isinstance(value, dict)
                and value.keys() == {"mode", "magnetic", "satellites", "solarSystem"}
                and value["mode"] in ("earth", "solar")
                and all(
                    type(value[layer]) is bool
                    for layer in ("magnetic", "satellites", "solarSystem")
                )
            )
        elif key == "workspaceAvatarPosition":
            valid = (
                isinstance(value, dict)
                and value.keys() == {"x", "y"}
                and all(type(v) in (int, float) and 0 <= v <= 1 for v in value.values())
            )
        elif key == "cameraPixyCenter":
            valid = value is None or (
                isinstance(value, dict)
                and value.keys() == {"pan", "tilt"}
                and type(value["pan"]) is int
                and -150 <= value["pan"] <= 150
                and type(value["tilt"]) is int
                and -90 <= value["tilt"] <= 90
            )
        elif key == "vrAudioReserveMs":
            valid = type(value) is int and 50 <= value <= 1000
        elif key == "vrAudioLimitMs":
            valid = type(value) is int and 60 <= value <= 1200
        elif key == "cameraPixyZoom":
            valid = type(value) is int and 100 <= value <= 150
        elif key == "musicBpmTolerance":
            valid = type(value) is int and 0 <= value <= 50
        elif key == "ollamaNumGpu":
            valid = type(value) is int and -1 <= value <= 9999
        elif key == "avatarAutoMinDuration":
            valid = type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 3600
        elif key in ("avatarIdleMin", "avatarIdleMax"):
            valid = type(value) is int and 5 <= value <= 3600
        elif key == "listenThreshold":
            valid = type(value) in (int, float) and -60 <= value <= -20
        else:
            raise ValueError("Unknown or non-shared setting: " + key)
        if not valid:
            raise ValueError("Invalid setting value: " + key)
        result[key] = value
    return normalize_gender_settings(result)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


class Store(TopicStorage, KnowledgeStorage):
    def __init__(self, directory, defaults_path=None):
        try:
            self.defaults = load_defaults(defaults_path)
            expected = (
                CHECKS
                | set(CHOICES)
                | set(TEXTS)
                | {
                    "cameraArrivalSeconds",
                    "cameraDepartureSeconds",
                    "cameraConfidence",
                    "cameraHeadTurnStrength",
                    "cameraPixyCenter",
                    "workspaceAvatarPosition",
                    "workspaceAstronomy",
                    "cameraPixyZoom",
                    "vrAudioReserveMs",
                    "vrAudioLimitMs",
                    "systemAnimationRules",
                    "languageProfiles",
                    "avatarCamera",
                    "avatarLastVrm",
                    "avatarModel",
                    "remarkIntervalMin",
                    "remarkIntervalMax",
                    "remarkRepeatMinutes",
                    "remarkQuietStart",
                    "remarkQuietEnd",
                    "musicTempoHold",
                    "musicTempoFade",
                    "musicDanceAttack",
                    "musicDanceRelease",
                    "musicBpmTolerance",
                    "avatarIdleMin",
                    "avatarIdleMax",
                    "listenThreshold",
                    "ollamaNumGpu",
                }
            )
            expected |= (
                {
                    "avatarColorContrast",
                    "avatarColorSaturation",
                    "avatarShadowQuality",
                    "avatarGroundAppearance",
                    "avatarGroundScale",
                    "avatarGroundRotation",
                    "avatarGroundOffset",
                    "avatarLightingProfiles",
                    "avatarShadowContrast",
                    "avatarLightingBrightness",
                }
                | set(RUNTIME_OPTIONS)
                | {
                    "emojiMappings",
                    "eventReactions",
                    "companionStates",
                    "googleAgendaSources",
                    "googleCalendarSyncSeconds",
                    "googleTaskReminderTime",
                    "dailyBriefingTime",
                    "remarkLibrary",
                    "speechVolume",
                    "remarkVolume",
                    "reactionVolume",
                    "waitingVocalDelay",
                    "waitingVocalGroup",
                    "monologueVocalDelay",
                    "monologueVocalGroup",
                    "avatarAutoMinDuration",
                }
            )
            if set(self.defaults["settings"]) != expected:
                raise ValueError(
                    "Distribution defaults must define every shared setting exactly once."
                )
            validated_settings(self.defaults["settings"])
            validate_vr_audio(self.defaults["settings"])
            rules = self.defaults["animationRules"]
            required = {"description", "repeatCount", "heightOffsetCm", "danceBpm"}
            if set(rules) != required:
                raise ValueError(
                    "Distribution defaults must define every uploaded animation property."
                )
            validated_settings(
                {
                    "systemAnimationRules": {
                        "bow": {
                            "name": "Default animation",
                            **{key: value for key, value in rules.items() if key != "danceBpm"},
                        }
                    }
                }
            )
            bpm = rules["danceBpm"]
            if bpm is not None and (
                type(bpm) not in (int, float) or not math.isfinite(bpm) or not 30 <= bpm <= 300
            ):
                raise ValueError("Invalid default animation BPM.")
            profiles = self.defaults["settings"]["languageProfiles"]
            if set(profiles) != {"cs", "en"} or any(
                set(profile) != {"assistantAddress", "speechVoice"} for profile in profiles.values()
            ):
                raise ValueError(
                    "Distribution defaults must define both complete language profiles."
                )
            if set(self.defaults["settings"]["systemAnimationRules"]) != {
                "waveBoth",
                "explainLeft",
                "wake",
                "question-end",
                "nod",
                "shake",
                "think",
                "explain",
                "shrug",
                "explainBoth",
                "bow",
                "welcome",
                "amused",
                "curious",
            }:
                raise ValueError("Distribution defaults must define every built-in animation.")
            required_system = (required - {"danceBpm"}) | {"name", "intensity"}
            for rule in self.defaults["settings"]["systemAnimationRules"].values():
                if set(rule) != required_system:
                    raise ValueError(
                        "Distribution defaults must define complete built-in animation properties."
                    )
        except ValueError as error:
            raise StorageError(str(error)) from error
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        self.config_path = self.directory / "config.json"
        self.db_path = self.directory / "conversations.sqlite3"
        self.lock = threading.RLock()
        self.warning = ""
        self.files = DiskFiles(self.directory)
        if self.config_path.exists():
            try:
                self.config = json.loads(self.config_path.read_text(encoding="utf-8"))
                if self.config.get("version") != 1:
                    raise ValueError()
                if not isinstance(self.config["values"], dict):
                    raise ValueError()
                original_config = deepcopy(self.config)
                migrated_values = normalize_gender_settings(
                    self.config["values"], legacy_choices=True
                )
                migrated_genders = migrated_values != self.config["values"]
                self.config["values"] = migrated_values
                removed_auto_start = "autoStartConversation" in self.config["values"]
                self.config["values"].pop("autoStartConversation", None)
                removed_jarvis_idle = "jarvisIdle" in self.config["values"]
                self.config["values"].pop("jarvisIdle", None)
                removed_native_reminders = "nativeReminders" in self.config["values"]
                self.config["values"].pop("nativeReminders", None)
                migrated_jarvis_layers = migrate_jarvis_layers(self.config["values"])
                migrated_jarvis = self.config["values"].get("avatarDisplayMode") == "jarvis"
                migrated_question_event = self._migrate_question_input_event()
                migrated_knowledge_event = self._migrate_knowledge_event()
                migrated_visual_events = self._migrate_manual_visual_events()
                normalized = validated_settings(self.config["values"])
                migrated_vocal_groups = False
                for key in ("waitingVocalGroup", "monologueVocalGroup"):
                    if key in self.config["values"] and isinstance(self.config["values"][key], str):
                        self.config["values"][key] = normalized[key]
                        migrated_vocal_groups = True
                if migrated_jarvis:
                    self.config["values"] = normalized
                validate_runtime(merge_defaults(self.defaults["settings"], normalized))
                validate_remark_schedule(merge_defaults(self.defaults["settings"], normalized))
                validate_vr_audio(self.defaults["settings"] | normalized)
                validate_recognition(
                    merge_defaults(
                        self.defaults["speechRecognition"], normalized.get("speechRecognition", {})
                    )
                )
            except (ValueError, KeyError, TypeError):
                raise StorageError(
                    "The .local/config.json file is corrupt or has an unsupported version. It was not overwritten."
                ) from None
            migrated_camera_commands = self._migrate_camera_commands()
            if (
                removed_auto_start
                or migrated_camera_commands
                or migrated_jarvis
                or migrated_jarvis_layers
                or removed_jarvis_idle
                or removed_native_reminders
                or migrated_question_event
                or migrated_knowledge_event
                or migrated_visual_events
                or migrated_genders
                or migrated_vocal_groups
            ):
                if migrated_genders:
                    backup = (
                        self.directory / "gender-migration-backups" / (uuid.uuid4().hex + ".json")
                    )
                    atomic_bytes(
                        backup,
                        json.dumps(original_config, ensure_ascii=False, indent=2).encode("utf-8"),
                    )
                self.config.update(revision=self.config["revision"] + 1, updated_at=now())
                self._write_config(self.config)
        else:
            self.config = {
                "version": 1,
                "revision": 0,
                "values": {},
                "cameraCommandEventsVersion": 1,
            }
            self._write_config(self.config)
        with self.connection() as db:
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if (
                version not in (0, 3, 4, 5, 6)
                or version == 0
                and db.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='conversations'"
                ).fetchone()
            ):
                raise StorageError("Unsupported conversation database version.")
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS conversations (
                    id TEXT PRIMARY KEY, title TEXT NOT NULL, created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL, deleted_at TEXT, last_exchange_at TEXT);
                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                    turn_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
                    model TEXT NOT NULL, sources TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, deleted_at TEXT);
                CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversation_id, id);
                CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS daily_briefing_delivery (
                    day TEXT PRIMARY KEY, token TEXT, expires_at REAL NOT NULL, played INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS conversation_summaries (
                    conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
                    content TEXT NOT NULL, message_ids TEXT NOT NULL, model TEXT NOT NULL, updated_at TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS memories (
                    id TEXT PRIMARY KEY, content TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                    conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
                    message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL, deleted_at TEXT);
            """)
            schema = """(id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                         turn_id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, kind TEXT NOT NULL,
                         path TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, direction TEXT NOT NULL, created_at TEXT NOT NULL)"""
            db.execute("CREATE TABLE IF NOT EXISTS attachments " + schema)
            db.execute("CREATE INDEX IF NOT EXISTS attachments_turn ON attachments(turn_id)")
            db.execute(
                "UPDATE messages SET status='interrupted' WHERE status IN ('pending','streaming')"
            )
            db.execute("""CREATE TABLE IF NOT EXISTS ground_models (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL,
                sha256 TEXT NOT NULL, created_at TEXT NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS display_images (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL,
                sha256 TEXT NOT NULL, mime TEXT NOT NULL, created_at TEXT NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS avatar_models (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL,
                sha256 TEXT NOT NULL, meta TEXT NOT NULL, created_at TEXT NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS avatar_animations (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL,
                sha256 TEXT NOT NULL, meta TEXT NOT NULL, created_at TEXT NOT NULL)""")
            memory_columns = {row["name"] for row in db.execute("PRAGMA table_info(memories)")}
            if "usage_mode" not in memory_columns:
                db.execute(
                    """ALTER TABLE memories ADD COLUMN usage_mode TEXT NOT NULL DEFAULT 'automatic'
                       CHECK (usage_mode IN ('automatic', 'on-demand'))"""
                )
            for column in ("title", "author"):
                if column not in memory_columns:
                    db.execute(f"ALTER TABLE memories ADD COLUMN {column} TEXT NOT NULL DEFAULT ''")
            if version in (3, 4, 5):
                for event in ("insert", "update", "delete"):
                    db.execute(f"DROP TRIGGER IF EXISTS memories_search_{event}")
                db.execute("DROP TABLE IF EXISTS memories_search")
                db.execute("DROP VIEW IF EXISTS memories_search_content")
            initialize_topics(db)
            initialize_knowledge(db)
            if version == 3:
                db.execute("BEGIN IMMEDIATE")
                db.execute("DROP TABLE IF EXISTS project_bubble_kind_activity")
                db.execute("DROP TABLE IF EXISTS project_records")
                db.execute("DROP TABLE IF EXISTS project_records_search")
                db.execute("DROP TABLE IF EXISTS project_bubble")
            if "last_exchange_at" not in {
                row["name"] for row in db.execute("PRAGMA table_info(conversations)")
            }:
                db.execute("ALTER TABLE conversations ADD COLUMN last_exchange_at TEXT")
                db.execute(
                    """UPDATE conversations SET last_exchange_at=(
                        SELECT max(m.created_at) FROM messages m
                        WHERE m.conversation_id=conversations.id AND m.role='assistant'
                          AND m.status='complete' AND m.deleted_at IS NULL
                          AND m.model NOT LIKE 'local-%'
                    )"""
                )
            db.execute("PRAGMA user_version=6")
        NotificationHistory(self.directory)
        with self.connection() as db:
            referenced = {
                row[0]
                for row in db.execute(
                    "SELECT path FROM attachments UNION ALL SELECT path FROM avatar_models UNION ALL SELECT path FROM avatar_animations UNION ALL SELECT path FROM display_images UNION ALL SELECT path FROM ground_models"
                )
            }
        self.files.collect(referenced)
        self.backup_safe()

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.db_path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            with db:
                yield db
        except sqlite3.Error:
            raise StorageError(
                "Database read or write failed. Check free space and access to the .local folder."
            ) from None
        finally:
            db.close()

    def _write_config(self, config):
        temporary = self.config_path.with_suffix(".json.tmp")
        try:
            with temporary.open("w", encoding="utf-8", newline="\n") as output:
                json.dump(config, output, ensure_ascii=False, indent=2)
                output.write("\n")
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, self.config_path)
        except OSError:
            raise StorageError("Could not save settings to .local/config.json.") from None

    def set_component_enabled(self, identifier, enabled):
        from mika.component_config import component_preferences

        with self.lock:
            config = component_preferences(self.defaults, self.config, identifier, enabled)
            config.update(revision=self.config["revision"] + 1, updated_at=now())
            self._write_config(config)
            self.config = config

    def settings(self):
        with self.lock:
            return json.loads(json.dumps(self.config))

    def boolean_setting(self, key):
        with self.lock:
            return self.config["values"].get(key, self.defaults["settings"][key])

    def vr_audio_settings(self):
        # Both timings must come from the same revision, including during a live settings update.
        keys = ("vrSpeakers", "vrMicrophone", "vrAudioReserveMs", "vrAudioLimitMs")
        with self.lock:
            return {
                key: self.config["values"].get(key, self.defaults["settings"][key]) for key in keys
            }

    def _migrate_question_input_event(self):
        values = self.config["values"]
        events = values.get("eventReactions", [])
        if not isinstance(events, list):
            return False
        old, new = "question-end", "question-input-completed"
        changed, renamed = False, False
        for item in events:
            if not isinstance(item, dict) or item.get("event") != old:
                continue
            item["event"] = new
            changed = True
            if item.get("id") == old and not any(
                isinstance(other, dict) and other.get("id") == new for other in events
            ):
                item["id"] = new
                renamed = True
        states = values.get("companionStates", [])
        if renamed and isinstance(states, list):
            for state in states:
                if not isinstance(state, dict):
                    continue
                for key in ("startEvents", "endEvents"):
                    if isinstance(state.get(key), list):
                        state[key] = [new if event == old else event for event in state[key]]
        return changed

    def _migrate_camera_commands(self):
        values = self.config["values"]
        if self.config.get("cameraCommandEventsVersion") == 1 and "cameraCommands" not in values:
            return False
        defaults = self.defaults["settings"]["eventReactions"]
        legacy_events = {f"photo-{action}" for action in LEGACY_CAMERA_ACTIONS}
        templates = {item["event"]: item for item in defaults if item["event"] in legacy_events}
        commands = values.pop(
            "cameraCommands",
            {event.removeprefix("photo-"): item["phrases"] for event, item in templates.items()},
        )
        events = json.loads(json.dumps(values.get("eventReactions", defaults)))
        # Preserve an explicitly disabled library; otherwise include every old camera operation.
        if events:
            for event, template in templates.items():
                if not any(item["event"] == event for item in events):
                    item = json.loads(json.dumps(template))
                    if any(other["id"] == item["id"] for other in events):
                        item["id"] = "event-" + uuid.uuid4().hex
                    item["phrases"] = {"cs": [], "en": []}
                    events.append(item)
        for item in events:
            action = item["event"].removeprefix("photo-")
            if item["event"] in legacy_events:
                # Existing authored phrases take precedence over the legacy command lists.
                for language, phrases in commands[action].items():
                    if not item["phrases"][language] or "eventReactions" not in values:
                        item["phrases"][language] = phrases
        values["eventReactions"] = events
        self.config["cameraCommandEventsVersion"] = 1
        return True

    def _migrate_knowledge_event(self):
        values = self.config["values"]
        events = values.get("eventReactions")
        if not isinstance(events, list):
            return False
        retired = {
            item.get("id")
            for item in events
            if isinstance(item, dict) and item.get("event") in ("memory-save", "memory-forget")
        }
        if not retired:
            return False
        remaining = [
            item for item in events if not isinstance(item, dict) or item.get("id") not in retired
        ]
        definitions = [item for item in remaining if isinstance(item, dict)]
        if not any(item.get("event") == "knowledge-changed" for item in definitions):
            template = deepcopy(
                next(
                    item
                    for item in self.defaults["settings"]["eventReactions"]
                    if item["event"] == "knowledge-changed"
                )
            )
            identifiers = {item.get("id") for item in definitions}
            while template["id"] in identifiers:
                template["id"] += "-system"
            remaining.append(template)
        values["eventReactions"] = remaining
        self._remove_event_state_references(values, retired)
        return True

    @staticmethod
    def _remove_event_state_references(values, retired):
        states = values.get("companionStates")
        for state in states if isinstance(states, list) else []:
            if isinstance(state, dict):
                for key in ("startEvents", "endEvents"):
                    if isinstance(state.get(key), list):
                        state[key] = [event for event in state[key] if event not in retired]

    def _migrate_manual_visual_events(self):
        values = self.config["values"]
        events = values.get("eventReactions")
        if not isinstance(events, list):
            return False
        retired = {
            item.get("id")
            for item in events
            if isinstance(item, dict)
            and item.get("event")
            in (
                "visual-earth",
                "visual-magnetic-field",
                "visual-satellites",
                "visual-solar-system",
                "visual-layer-flights",
                "visual-layer-earthquakes",
                "visual-layer-satellites",
            )
        }
        if not retired:
            return False
        values["eventReactions"] = [
            item for item in events if not isinstance(item, dict) or item.get("id") not in retired
        ]
        self._remove_event_state_references(values, retired)
        return True

    def resolved_events(self):
        values = self.settings()["values"]
        items = deepcopy(values.get("eventReactions", self.defaults["settings"]["eventReactions"]))
        if not items:
            return items
        templates = {item["event"]: item for item in self.defaults["settings"]["eventReactions"]}
        for item in items:
            template = templates.get(item["event"], {})
            item.setdefault(
                "modelCallable", template.get("modelCallable", item["event"] == "custom")
            )
            item.setdefault("modelDescription", template.get("modelDescription", ""))
            if item["event"] == "photo-capture" and item["modelDescription"] == (
                "Take one photo from the open camera preview and attach it to the next message draft. "
                "Do not send it."
            ):
                item["modelDescription"] = template.get("modelDescription", "")
        existing = {item["event"] for item in items}
        identifiers = {item["id"] for item in items}
        for default in self.defaults["settings"]["eventReactions"]:
            if (
                default["event"]
                in {
                    "conversation-new",
                    "daily-briefing",
                    "development-draft",
                    "codex-limit",
                    "development-start",
                    "elevenlabs-limit",
                    "knowledge-changed",
                    "photo-retake",
                    "recording-limit",
                    "recording-warning",
                }
                or default["event"].startswith(("work-", "dictation-", "playback-", "visual-"))
            ) and default["event"] not in existing:
                item = deepcopy(default)
                while item["id"] in identifiers:
                    item["id"] += "-system"
                if item["event"] == "conversation-new":
                    for language in item["phrases"]:
                        if any(
                            item["id"] in conflict["eventIds"]
                            for conflict in phrase_conflicts([*items, item], language)
                        ):
                            item["phrases"][language] = []
                elif item["event"] == "daily-briefing" or item["event"].startswith(
                    ("playback-", "visual-")
                ):
                    for language, phrases in item["phrases"].items():
                        conflicts = {
                            conflict["phrase"]
                            for conflict in phrase_conflicts([*items, item], language)
                            if item["id"] in conflict["eventIds"]
                        }
                        item["phrases"][language] = [
                            phrase
                            for phrase in phrases
                            if conflicts.isdisjoint((phrase_key(phrase), *phrase_forms(phrase)))
                        ]
                identifiers.add(item["id"])
                items.append(item)
        return items

    def shared_defaults(self):
        defaults = dict(self.defaults["settings"])
        legacy = self.settings().get("resourceMonitor", {})
        for key, option in RESOURCE_THRESHOLDS.items():
            if option in legacy:
                defaults[key] = legacy[option]
        return defaults

    def effective_settings(self):
        values = merge_defaults(self.shared_defaults(), self.settings()["values"])
        values["eventReactions"] = self.resolved_events()
        values["companionStates"] = self.resolved_states()
        return values

    def resolved_states(self):
        values = self.settings()["values"]
        items = (
            values["companionStates"]
            if "companionStates" in values
            else bundled_states() or self.defaults["settings"]["companionStates"]
        )
        return json.loads(json.dumps(items))

    def recognition_settings(self):
        return merge_defaults(
            self.defaults["speechRecognition"],
            self.settings()["values"].get("speechRecognition", {}),
        )

    def public_settings(self):
        return {
            **self.settings(),
            "eventDefinitions": self.resolved_events(),
            "stateDefinitions": self.resolved_states(),
            "defaults": self.shared_defaults(),
            "features": {"geminiTts": self.defaults.get("features", {}).get("geminiTts", False)},
            "deviceDefaults": self.defaults["device"],
            "speechRecognition": self.recognition_settings(),
            "runtimeOptions": public_runtime_options(),
        }

    def patch_settings(self, values):
        values = validated_settings(values)
        with self.lock:
            updated = self.settings()
            if "speechRecognition" in values:
                values["speechRecognition"] = merge_defaults(
                    updated["values"].get("speechRecognition", {}), values["speechRecognition"]
                )
                validate_recognition(
                    merge_defaults(self.defaults["speechRecognition"], values["speechRecognition"])
                )
            updated["values"].update(values)
            validate_runtime(merge_defaults(self.defaults["settings"], updated["values"]))
            validate_remark_schedule(merge_defaults(self.defaults["settings"], updated["values"]))
            validate_vr_audio(self.defaults["settings"] | updated["values"])
            updated.update(revision=updated["revision"] + 1, updated_at=now())
            self._write_config(updated)
            self.config = updated
            self.backup_safe()
            return self.settings()

    def new_conversation(self):
        with self.lock, self.connection() as db:
            identifier = uuid.uuid4().hex
            stamp = now()
            db.execute(
                "INSERT INTO conversations(id,title,created_at,updated_at) VALUES (?,?,?,?)",
                (identifier, "New conversation", stamp, stamp),
            )
            db.execute("INSERT OR REPLACE INTO metadata VALUES ('active',?)", (identifier,))
            return identifier

    def active(self):
        with self.lock, self.connection() as db:
            row = db.execute("SELECT value FROM metadata WHERE key='active'").fetchone()
            if (
                row
                and db.execute(
                    "SELECT id FROM conversations WHERE id=? AND deleted_at IS NULL", (row[0],)
                ).fetchone()
            ):
                return row[0]
        return self.new_conversation()

    def messages(self, identifier, limit=None):
        with self.lock, self.connection() as db:
            if not db.execute(
                "SELECT id FROM conversations WHERE id=? AND deleted_at IS NULL", (identifier,)
            ).fetchone():
                raise ValueError("Conversation not found.")
            if limit is None:
                rows = db.execute(
                    "SELECT * FROM messages WHERE conversation_id=? AND deleted_at IS NULL ORDER BY id",
                    (identifier,),
                ).fetchall()
            else:
                rows = list(
                    reversed(
                        db.execute(
                            "SELECT * FROM messages WHERE conversation_id=? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?",
                            (identifier, limit),
                        ).fetchall()
                    )
                )
            return self._decorate_messages(db, rows)

    def attachment(self, identifier):
        with self.lock, self.connection() as db:
            row = db.execute(
                """SELECT a.* FROM attachments a WHERE a.id=? AND EXISTS (SELECT 1 FROM messages m
                WHERE m.turn_id=a.turn_id AND m.deleted_at IS NULL
                AND a.direction=CASE m.role WHEN 'user' THEN 'input' ELSE 'output' END)""",
                (identifier,),
            ).fetchone()
            if row is None:
                raise ValueError("Attachment not found.")
            item = dict(row)
            try:
                item["data"] = self.files.read(item)
            except (OSError, ValueError):
                raise StorageError(
                    "The attachment file is missing or its checksum does not match."
                ) from None
            item["text_content"] = None
            if item["kind"] == "text" and item["direction"] == "input":
                from mika.attachments import decode_attachments
                import base64

                item["text_content"] = decode_attachments(
                    [{"name": item["name"], "data": base64.b64encode(item["data"]).decode()}]
                )[0]["text_content"]
            return item

    def history(self, identifier, limit=None):
        messages = self.messages(identifier, limit)
        complete = {
            m["turn_id"] for m in messages if m["role"] == "user" and m["status"] == "complete"
        } & {
            m["turn_id"] for m in messages if m["role"] == "assistant" and m["status"] == "complete"
        }
        return [
            {
                **{"role": m["role"], "content": m["content"]},
                **({"sources": m["sources"]} if m["sources"] else {}),
                **({"attachments": m["attachments"]} if m.get("attachments") else {}),
            }
            for m in messages
            if m["status"] == "complete" and m["turn_id"] in complete
        ]

    def summary(self, identifier, *, recent_count=0):
        with self.lock, self.connection() as db:
            if not db.execute(
                "SELECT 1 FROM conversations WHERE id=? AND deleted_at IS NULL", (identifier,)
            ).fetchone():
                raise ValueError("Conversation not found.")
            row = db.execute(
                "SELECT * FROM conversation_summaries WHERE conversation_id=?", (identifier,)
            ).fetchone()
            if not row:
                return None
            message_ids = json.loads(row["message_ids"])
            if recent_count:
                complete_count = db.execute(
                    "SELECT COUNT(*) FROM messages WHERE conversation_id=? AND status='complete' AND deleted_at IS NULL",
                    (identifier,),
                ).fetchone()[0]
                if len(message_ids) > complete_count - recent_count:
                    return None
            return {**dict(row), "message_ids": message_ids}

    def summary_messages(self, identifier):
        with self.connection() as db:
            return [
                dict(row)
                for row in db.execute(
                    "SELECT id,role,content,created_at FROM messages "
                    "WHERE conversation_id=? AND status='complete' AND deleted_at IS NULL ORDER BY id",
                    (identifier,),
                )
            ]

    def save_summary(
        self, identifier, content, message_ids, model, *, cancel_event=None, backup=True
    ):
        with self.lock, self.connection() as db:
            actual = [
                r[0]
                for r in db.execute(
                    "SELECT id FROM messages WHERE conversation_id=? AND status='complete' AND deleted_at IS NULL ORDER BY id",
                    (identifier,),
                )
            ]
            if not message_ids or actual[: len(message_ids)] != message_ids or len(message_ids) % 2:
                raise ValueError("Summary sources must be a completed conversation prefix.")
            if cancel_event is not None and cancel_event.is_set():
                return False
            db.execute(
                "INSERT OR REPLACE INTO conversation_summaries VALUES (?,?,?,?,?)",
                (identifier, content, json.dumps(message_ids), model, now()),
            )
        if backup:
            self.backup_safe()
        return True

    def memories(self):
        with self.lock, self.connection() as db:
            deleted = {r[0] for r in db.execute("SELECT memory_id FROM deleted_memory_sources")}
            return [
                {**dict(row), **({"source_deleted": True} if row["id"] in deleted else {})}
                for row in db.execute(
                    "SELECT * FROM memories WHERE deleted_at IS NULL ORDER BY updated_at DESC,id"
                )
            ]

    def _save_memory(
        self,
        db,
        identifier,
        content,
        conversation_id=None,
        message_id=None,
        *,
        usage_mode=None,
        title=None,
        author="user",
        set_source=False,
    ):
        if usage_mode is not None and usage_mode not in ("automatic", "on-demand"):
            raise ValueError("Invalid memory usage mode.")
        if title is not None and (not isinstance(title, str) or len(title) > 120):
            raise ValueError("Invalid memory title.")
        if title is not None:
            title = title.strip()
        limit = 6000 if identifier is not None or usage_mode is not None else 1000
        minimum = 0 if title else 1
        if (
            not isinstance(content, str)
            or not minimum <= len(content.strip()) <= limit
            or any(ord(c) < 32 and c not in "\n\r\t" for c in content)
        ):
            raise ValueError(f"A memory must contain {minimum} to {limit:,} characters.")
        stamp = now()
        if identifier is not None:
            if not db.execute(
                """UPDATE memories SET content=?, updated_at=?, usage_mode=coalesce(?, usage_mode),
                          title=coalesce(?, title), author=?,
                          conversation_id=CASE WHEN ? THEN ? ELSE conversation_id END,
                          message_id=CASE WHEN ? THEN ? ELSE message_id END
                   WHERE id=? AND deleted_at IS NULL""",
                (
                    content.strip(),
                    stamp,
                    usage_mode,
                    title,
                    author,
                    set_source,
                    conversation_id,
                    set_source,
                    message_id,
                    identifier,
                ),
            ).rowcount:
                raise ValueError("Memory not found.")
            if set_source:
                db.execute("DELETE FROM deleted_memory_sources WHERE memory_id=?", (identifier,))
            return identifier
        existing = db.execute(
            """SELECT id,usage_mode FROM memories
               WHERE content=? AND title=? AND deleted_at IS NULL ORDER BY id LIMIT 1""",
            (content.strip(), title or ""),
        ).fetchone()
        if existing:
            if usage_mode is not None and usage_mode != existing["usage_mode"]:
                raise ValueError(
                    "This memory already exists. Edit its usage mode in the saved entry."
                )
            return existing[0]
        identifier = uuid.uuid4().hex
        db.execute(
            """INSERT INTO memories
               (id,content,created_at,updated_at,conversation_id,message_id,usage_mode,title,author)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (
                identifier,
                content.strip(),
                stamp,
                stamp,
                conversation_id,
                message_id,
                usage_mode or "automatic",
                title or "",
                author,
            ),
        )
        return identifier

    def save_memory(self, identifier, content, *, usage_mode=None, title=None):
        with self.lock, self.connection() as db:
            identifier = self._save_memory(
                db, identifier, content, usage_mode=usage_mode, title=title
            )
        self.backup_safe()
        return identifier

    def delete_memory(self, identifier):
        with self.lock, self.connection() as db:
            if not db.execute("DELETE FROM memories WHERE id=?", (identifier,)).rowcount:
                raise ValueError("Memory not found.")
        self.backup_safe()

    def select(self, identifier):
        self.messages(identifier)
        with self.lock, self.connection() as db:
            db.execute("INSERT OR REPLACE INTO metadata VALUES ('active',?)", (identifier,))

    def list_conversations(self):
        with self.lock, self.connection() as db:
            return [
                dict(row)
                for row in db.execute("""SELECT c.id,c.title,c.created_at,c.updated_at,c.deleted_at,
                       COUNT(m.id) AS message_count FROM conversations c
                       LEFT JOIN messages m ON m.conversation_id=c.id AND m.deleted_at IS NULL WHERE c.deleted_at IS NULL GROUP BY c.id ORDER BY c.updated_at DESC, c.id""")
            ]

    def rename(self, identifier, title):
        if not isinstance(title, str) or not 0 < len(title.strip()) <= 120:
            raise ValueError("The name must contain 1 to 120 characters.")
        with self.lock, self.connection() as db:
            if not db.execute(
                "UPDATE conversations SET title=?,updated_at=? WHERE id=? AND deleted_at IS NULL",
                (title.strip(), now(), identifier),
            ).rowcount:
                raise ValueError("Conversation not found.")

    def delete(self, identifier):
        with self.lock, self.connection() as db:
            if not db.execute(
                "UPDATE conversations SET deleted_at=? WHERE id=? AND deleted_at IS NULL",
                (now(), identifier),
            ).rowcount:
                raise ValueError("Conversation not found.")
            self._mark_messages_deleted(db, "m.conversation_id=?", [identifier])
            db.execute("DELETE FROM metadata WHERE key='active' AND value=?", (identifier,))

    def conversation_is_idle(self, identifier, minutes):
        if not minutes:
            return False
        with self.lock, self.connection() as db:
            activity = db.execute(
                """SELECT last_exchange_at FROM conversations c
                   WHERE c.id=? AND c.deleted_at IS NULL AND last_exchange_at IS NOT NULL
                     AND EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=c.id
                                AND m.role='assistant' AND m.status='complete'
                                AND m.deleted_at IS NULL AND m.model NOT LIKE 'local-%')""",
                (identifier,),
            ).fetchone()
        return bool(
            activity
            and datetime.fromisoformat(now()) - datetime.fromisoformat(activity[0])
            >= timedelta(minutes=minutes)
        )

    def begin_turn(self, identifier, question, model, attachments=None, *, defer_activity=False):
        with self.lock, self.connection() as db:
            turn = uuid.uuid4().hex
            stamp = now()
            if not defer_activity:
                has_messages = db.execute(
                    "SELECT 1 FROM messages WHERE conversation_id=? AND deleted_at IS NULL LIMIT 1",
                    (identifier,),
                ).fetchone()
                db.execute("UPDATE conversations SET updated_at=? WHERE id=?", (stamp, identifier))
                if not has_messages:
                    db.execute(
                        "UPDATE conversations SET title=? WHERE id=?",
                        (re.sub(r"\s+", " ", question)[:70], identifier),
                    )
            for role, content, status in [
                ("user", question, "pending"),
                ("assistant", "", "streaming"),
            ]:
                sequence = (
                    max(
                        int(
                            db.execute(
                                "SELECT value FROM metadata WHERE key='message_sequence'"
                            ).fetchone()[0]
                        ),
                        db.execute("SELECT COALESCE(MAX(id),0) FROM messages").fetchone()[0],
                    )
                    + 1
                )
                db.execute("UPDATE metadata SET value=? WHERE key='message_sequence'", (sequence,))
                db.execute(
                    "INSERT INTO messages (id,conversation_id,turn_id,role,content,status,model,created_at) VALUES (?,?,?,?,?,?,?,?)",
                    (sequence, identifier, turn, role, content, status, model, stamp),
                )
            for item in attachments or []:
                self._insert_file(db, identifier, turn, item, "input")
            return turn

    def _insert_file(self, db, identifier, turn, item, direction):
        metadata = self.files.save(item["name"], item["data"])
        file_id = uuid.uuid4().hex
        try:
            db.execute(
                "INSERT INTO attachments VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (
                    file_id,
                    identifier,
                    turn,
                    item["name"],
                    item["mime"],
                    item["kind"],
                    metadata["path"],
                    metadata["size"],
                    metadata["sha256"],
                    direction,
                    now(),
                ),
            )
        except Exception:
            self.files.remove(metadata["path"])
            raise
        return file_id

    def discard_command_turn(self, turn):
        """Discard a successful local command that has no attachments."""
        with self.lock, self.connection() as db:
            row = db.execute(
                "SELECT conversation_id FROM messages WHERE turn_id=? LIMIT 1", (turn,)
            ).fetchone()
            if db.execute("SELECT 1 FROM attachments WHERE turn_id=? LIMIT 1", (turn,)).fetchone():
                raise StorageError("A command with attachments cannot be discarded.")
            db.execute("DELETE FROM messages WHERE turn_id=?", (turn,))
            if (
                row
                and not db.execute(
                    "SELECT 1 FROM messages WHERE conversation_id=? LIMIT 1", (row[0],)
                ).fetchone()
            ):
                db.execute(
                    "UPDATE conversations SET title='New conversation' WHERE id=?", (row[0],)
                )
        self.backup_safe()

    def checkpoint(self, turn, text, sources):
        with self.lock, self.connection() as db:
            db.execute(
                "UPDATE messages SET content=?,sources=? WHERE turn_id=? AND role='assistant'",
                (text, json.dumps(sources, ensure_ascii=False), turn),
            )

    def finish_turn(
        self,
        turn,
        text,
        sources,
        status="complete",
        outputs=None,
        memory_text=None,
        forget_memory_id=None,
        knowledge_command=None,
        new_conversation_id=None,
        record_exchange=True,
    ):
        generated = []
        knowledge_changed = False
        with self.lock, self.connection() as db:
            if new_conversation_id is not None and status == "complete":
                question = db.execute(
                    "SELECT content,created_at FROM messages WHERE turn_id=? AND role='user'",
                    (turn,),
                ).fetchone()
                if question is None:
                    raise StorageError("The question for the new conversation is missing.")
                title = re.sub(r"\s+", " ", question["content"])[:70]
                db.execute(
                    "INSERT INTO conversations(id,title,created_at,updated_at) VALUES (?,?,?,?)",
                    (new_conversation_id, title, question["created_at"], now()),
                )
                db.execute(
                    "UPDATE messages SET conversation_id=? WHERE turn_id=?",
                    (new_conversation_id, turn),
                )
                db.execute(
                    "UPDATE attachments SET conversation_id=? WHERE turn_id=?",
                    (new_conversation_id, turn),
                )
                db.execute(
                    "INSERT OR REPLACE INTO metadata VALUES ('active',?)", (new_conversation_id,)
                )
            if knowledge_command is not None and status == "complete":
                text, knowledge_changed = apply_knowledge_command(db, *knowledge_command)
            if forget_memory_id is not None and status == "complete":
                if not db.execute(
                    "DELETE FROM memories WHERE id=? AND deleted_at IS NULL", (forget_memory_id,)
                ).rowcount:
                    raise ValueError("Memory not found.")
                knowledge_changed = True
            if memory_text is not None and status == "complete":
                row = db.execute(
                    "SELECT conversation_id,id FROM messages WHERE turn_id=? AND role='user'",
                    (turn,),
                ).fetchone()
                if row is None:
                    raise ValueError("Memory source message was not found.")
                memory_id = self._save_memory(
                    db, None, memory_text, row[0], row[1], author="assistant"
                )
                knowledge_changed = bool(
                    db.execute(
                        "SELECT 1 FROM memories WHERE id=? AND message_id=?",
                        (memory_id, row[1]),
                    ).fetchone()
                )
            if outputs:
                row = db.execute(
                    "SELECT conversation_id FROM messages WHERE turn_id=? LIMIT 1", (turn,)
                ).fetchone()
                if row is None:
                    raise ValueError("Conversation for the output file was not found.")
                for item in outputs:
                    file_id = self._insert_file(db, row[0], turn, item, "output")
                    generated.append(
                        dict(
                            db.execute(
                                "SELECT id,turn_id,name,mime,kind,size,direction,created_at FROM attachments WHERE id=?",
                                (file_id,),
                            ).fetchone()
                        )
                    )
            db.execute("UPDATE messages SET status=? WHERE turn_id=?", (status, turn))
            if status == "complete":
                db.execute(
                    """INSERT OR IGNORE INTO topic_pending SELECT id FROM messages WHERE turn_id=? AND deleted_at IS NULL
                              AND id>CAST((SELECT value FROM metadata WHERE key='topics_baseline') AS INTEGER)""",
                    (turn,),
                )
            db.execute(
                "UPDATE messages SET content=?,sources=? WHERE turn_id=? AND role='assistant'",
                (text, json.dumps(sources, ensure_ascii=False), turn),
            )
            completed_at = now()
            db.execute(
                """UPDATE conversations SET updated_at=?,
                     last_exchange_at=CASE WHEN ? THEN ? ELSE last_exchange_at END
                   WHERE id=(SELECT conversation_id FROM messages WHERE turn_id=? LIMIT 1)""",
                (
                    completed_at,
                    status == "complete"
                    and record_exchange
                    and memory_text is None
                    and forget_memory_id is None
                    and knowledge_command is None,
                    completed_at,
                    turn,
                ),
            )
        self.backup_safe()
        if knowledge_command is not None or memory_text is not None or forget_memory_id is not None:
            return text, knowledge_changed, generated
        return generated

    def backup_safe(self):
        try:
            self.backup()
            self.warning = ""
        except (OSError, sqlite3.Error, StorageError, ValueError):
            self.warning = "Automatic backup failed; check the .local/backups folder."

    def backup(self):
        with self.lock:
            with self.connection() as source:
                return backup_files(
                    self.directory,
                    source,
                    self.config,
                    self.files,
                    retain_dates=self.effective_settings()["backupRetentionCount"],
                )

    def export(self, identifier, format):
        if format not in ("json", "md"):
            raise ValueError("Select JSON or Markdown.")
        item = next((c for c in self.list_conversations() if c["id"] == identifier), None)
        if item is None:
            raise ValueError("Conversation not found.")
        messages = self.messages(identifier)
        if format == "json":
            text = json.dumps(
                {"version": 1, "conversation": item, "messages": messages},
                ensure_ascii=False,
                indent=2,
            )
        else:
            lines = ["# " + item["title"], "", "Created: " + item["created_at"], ""]
            for message in messages:
                lines += [
                    "## "
                    + ("You" if message["role"] == "user" else "Assistant")
                    + " Â· "
                    + message["created_at"],
                    "",
                    "Status: " + message["status"],
                    "",
                    message["content"],
                    "",
                ]
                lines += [f"- [{s['title']}]({s['url']})" for s in message["sources"]]
                lines += [
                    f"- Attachment: {a['name']} ({a['size']} B)"
                    for a in message.get("attachments", [])
                ]
                lines.append("")
            text = "\n".join(lines)
        folder = self.directory / "exports"
        folder.mkdir(exist_ok=True)
        name = identifier + "-" + datetime.now().strftime("%Y%m%d-%H%M%S") + "." + format
        (folder / name).write_text(text, encoding="utf-8")
        return name, text.encode("utf-8")


def recent_context(history, max_messages=48, max_chars=100000):
    """Keep complete exchanges; persistence itself has no conversation-length cap."""
    result = []
    size = 0
    for offset in range(len(history) - 2, -1, -2):
        pair = history[offset : offset + 2]
        length = sum(len(item["content"]) for item in pair)
        if len(result) + 2 > max_messages or size + length > max_chars:
            break
        result[0:0] = pair
        size += length
    return result
