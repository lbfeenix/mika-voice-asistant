"""Local Czech ASR bench with optional local recording diagnostics."""

import argparse
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import gc
import hashlib
import io
import math
import json
import os
import re
import secrets
import subprocess
import socket
import sqlite3
from pathlib import Path
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse, quote, unquote
import uuid
import wave
import webbrowser
from mika.chatgpt import ChatGPT, ConnectionError as ChatGPTError, RequestCancelled
from mika.llm_diagnostics import create_logger as create_llm_logger
from mika.ollama import Ollama
from mika.elevenlabs import (
    KEY_REQUIRED,
    PROVIDER as ELEVENLABS_MODEL,
    ElevenLabs,
    is_elevenlabs_voice,
)
from mika.speech import SPEECH_DISABLED, Speech, SpeechBusy
from mika.xtts_backend import XttsBackend
from mika.gemini import Gemini, is_gemini_voice
from mika.voice_library import VoiceLibraryBusy
from mika.vocal_reactions import VocalReactions
from mika.vocal_generation import generation_error, reaction_model
from mika.vocal_library import VocalLibrary
from mika.location_context import validate_location
from mika.config_defaults import LLM_DISABLED, load_defaults
from mika.storage import Store, StorageError, recent_context, validated_settings
from mika.conversation_memory import (
    remember_command,
    forget_command,
    memory_command,
    memory_confirmation,
    memory_context,
    memory_phrases,
    update_summary,
)
from mika.local_tools import LocalAction, LocalTools, development_draft_available
from mika.world_map import WorldMap
from mika.world_map_settings import (
    PLACE_TYPES,
    validate_world_layers,
    world_layer_description,
    world_layer_ids,
)
from mika.recent_research import RecentResearch
from mika.profile_context import profile_from_settings
from mika.assistant_context import assistant_from_settings
from mika.time_context import validate_clock
from mika.attachments import decode_attachments, model_input
from mika.generated_files import generated_files
from mika.stt_quality import transcription_quality, QUALITY_LEVELS
from mika.stt_hints import decode_stt_hints, command_context
from mika.recognition_diagnostics import RecognitionDiagnostics
from mika.recognition_reference import decode_reference, target_segments
from mika.recognition_reference_store import RecognitionReferenceStore
from mika.display_images import DisplayImages, MAX_IMAGE_BYTES
from mika.ground_library import GroundLibrary, MAX_GROUND_BYTES
from mika.bundled_assets import asset_catalog, asset_path, KINDS
from mika.state_config import bundled_states
from mika.quest_relay import QuestRelay
from mika.media_worker import MediaProcess
from mika.avatar_library import AvatarLibrary, MAX_AVATAR_BYTES, bundled_avatars
from mika.animation_library import AnimationLibrary, MAX_ANIMATION_BYTES
from mika.home_assistant import ConnectionSettings, AssistClient, AssistConnectionCache
from mika.google_agenda import CALENDAR_SOURCE_KEYS, GoogleAgendaError
from mika.google_oauth import GoogleConnection
from mika.calendar_reminders import GoogleCalendarSync, sidebar_agenda, upcoming_events
from mika.calendar_mcp import (
    CALENDAR_TOOL,
    CALENDAR_RANGE_TOOL,
    RELATIVE_CALENDAR_TOOL,
    CalendarQuery,
    calendar_zone,
    relative_calendar_events,
)
from mika.calendar_questions import calendar_answer, calendar_request
from mika.daily_briefing import (
    automatic_briefing_state,
    briefing_command,
    briefing_now,
    briefing_resources,
    briefing_selection,
    claim_automatic_briefing,
    compose_briefing,
    update_automatic_briefing,
)
from mika.mcp_tools import McpToolClient, McpToolServer, PROTOCOL_VERSION
from mika.music_capture import MusicCaptureError, MusicCaptureBusy
from mika.music_index import MusicIndex
from mika.music_library import (
    MusicLibraryError,
    byte_range,
    folders,
    metadata_request,
    music_root,
    track_path,
    tracks,
)
from mika.reminders import ReminderScheduler
from mika.topics import TopicOrganizer
from mika.resource_policy import ResourcePolicy
from mika.resource_log import ResourceLog
from mika.windows_resources import WindowsResources
from mika.web_search import SearchSettings
from mika.windows_notifications import WindowsNotifications, ReminderDelivery
from mika.windows_media import MediaSessionError, WindowsMedia
from mika.windows_pixy import PixyControlError, WindowsPixy
from mika.recognition_backend import RecognitionBackend
from mika.components import Components, ComponentBusy
from mika.config_defaults import merge_defaults
from mika.message_format import format_message
from mika.message_translation import MessageTranslation
from mika.codex_limits import CodexLimitMonitor
from mika.elevenlabs_limits import ElevenLabsLimitMonitor
from mika.development_tasks import DevelopmentTasks, TaskConflict
from mika.weather import WeatherUnavailable, current_weather, resolve_static_place
from mika.online_policy import (
    ONLINE_DISABLED,
    background_allowed,
    local_network_url,
    online_allowed,
)
from mika.http_requests import discard_small_request_body
from mika.jarvis_satellites import SatelliteCatalog, SatelliteCatalogUnavailable
from mika.remote_avatar import animation_settings
from mika.mobile import MobileGateway, PhoneRhythm
from mika.mobile_service import MobileTLSService

ROOT = Path(__file__).resolve().parents[1]
WORLD_MAP = WorldMap(ROOT)
RECENT_RESEARCH = RecentResearch(ROOT)
WORLD_CONTEXT_JOBS = {}
WORLD_CONTEXT_LOCK = threading.Lock()
SATELLITE_CATALOG = SatelliteCatalog(ROOT / ".local" / "jarvis-satellites.json.gz")
BREAKPOINTS = json.loads((ROOT / "web/styles/breakpoints.json").read_text(encoding="utf-8"))


def online_access_allowed():
    return online_allowed(data_store().effective_settings())


def briefing_settings():
    values = data_store().effective_settings()
    if not online_allowed(values):
        values = {**values, "dailyBriefingWeather": False}
    return values


ELEVENLABS = ElevenLabs(ROOT / ".local", online_allowed=online_access_allowed)
GEMINI = Gemini(
    ROOT / ".local",
    online_allowed=online_access_allowed,
    enabled=lambda: data_store().defaults.get("features", {}).get("geminiTts", False),
)
HOME_SETTINGS = ConnectionSettings(ROOT / ".local")
GOOGLE_CONNECTION = GoogleConnection(ROOT / ".local", online_allowed=online_access_allowed)
GOOGLE_SYNC = None
WEB_SEARCH_SETTINGS = SearchSettings(ROOT / ".local")
HOME_CONNECTION = AssistConnectionCache()
OLLAMA = Ollama(
    keep_alive=lambda: data_store().effective_settings()["ollamaKeepAliveSeconds"],
    online_allowed=online_access_allowed,
)
os.environ.setdefault("HF_HOME", str(ROOT / "models" / "huggingface"))
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
DLL_HANDLES = []
if os.name == "nt":
    for package in ("cublas", "cudnn", "cuda_nvrtc"):
        directory = Path(sys.prefix) / "Lib" / "site-packages" / "nvidia" / package / "bin"
        if directory.is_dir():
            DLL_HANDLES.append(os.add_dll_directory(str(directory)))
            os.environ["PATH"] = str(directory) + os.pathsep + os.environ.get("PATH", "")

STATE = {"phase": "idle", "message": "Ready to transcribe.", "result": None, "job_id": None}
STATE_LOCK = threading.Lock()
JOB_LOCK = threading.Lock()
MODEL_LOCK = threading.Lock()
SETTINGS_UPDATE_LOCK = threading.Lock()
MODEL = None
MODEL_KEY = None
RECOGNITION_PREPARATION = {}
MODELS = {"turbo", "large-v3"}
APP_TOKEN = secrets.token_urlsafe(32)
QUEST_SERVICE = MediaProcess(ROOT / ".local" / "quest")
MUSIC_CAPTURE = QUEST_SERVICE.music
WINDOWS_MEDIA = WindowsMedia(ROOT)
WINDOWS_PIXY = WindowsPixy(ROOT)
SPEECH = Speech(
    ROOT / "models" / "piper",
    xtts=XttsBackend(ROOT),
    enabled=lambda: data_store().boolean_setting("speechEnabled"),
    elevenlabs=ELEVENLABS,
    gemini=GEMINI,
    audio_cache=ROOT / ".local",
)
AUTH = None
AUTH_INIT_LOCK = threading.Lock()
CHAT_LOCK = threading.Lock()
MESSAGE_TRANSLATION = None
MESSAGE_TRANSLATION_LOCK = threading.Lock()
CHAT_STATE_LOCK = threading.Lock()
CHAT_CANCEL = threading.Event()
SUMMARY_CANCEL = threading.Event()
AUTO_SUMMARY_CANCEL = None
LOCAL_ACTIONS = {}
CHAT = {
    "phase": "idle",
    "text": "",
    "question": "",
    "history": [],
    "message": "",
    "turn": 0,
    "speakRequested": None,
}
DATA = None
DATA_LOCK = threading.Lock()
QUEST_RELAY = QuestRelay()
MUSIC_INDEXES = {}
MUSIC_INDEX_LOCK = threading.Lock()
CHAT_INIT_LOCK = threading.Lock()
REMINDERS = None
TOPICS = None
TOPICS_LOCK = threading.Lock()
RESOURCES = None
NATIVE_REMINDERS = None
RECOGNITION = RecognitionBackend(ROOT)
RECOGNITION_DIAGNOSTICS = RecognitionDiagnostics(ROOT)
RECOGNITION_REFERENCES = RecognitionReferenceStore(ROOT / ".local" / "recognition-references")
COMPONENTS = None
COMPONENTS_LOCK = threading.Lock()
CODEX_LIMITS = None
CODEX_LIMITS_LOCK = threading.Lock()
ELEVENLABS_LIMITS = None
ELEVENLABS_LIMITS_LOCK = threading.Lock()
DEVELOPMENT_TASKS = DevelopmentTasks()
MOBILE = None
MOBILE_LOCK = threading.Lock()
MOBILE_TLS = None
MOBILE_TLS_LOCK = threading.Lock()
MOBILE_MUSIC_ALLOWED = threading.Event()
PHONE_RHYTHM = PhoneRhythm()


def mobile_gateway():
    global MOBILE
    with MOBILE_LOCK:
        if MOBILE is None:
            MOBILE = MobileGateway(ROOT / ".local")
        return MOBILE


def mobile_tls_service(local_port):
    global MOBILE_TLS
    with MOBILE_TLS_LOCK:
        if MOBILE_TLS is None:
            MOBILE_TLS = MobileTLSService(ROOT / ".local" / "mobile-certs", local_port)
        return MOBILE_TLS


def record_codex_limit_notifications(alerts):
    record_limit_notifications(alerts, "Codex")


def record_limit_notifications(alerts, service):
    language = data_store().effective_settings()["uiLanguage"]
    messages = json.loads((ROOT / "web/locales" / (language + ".json")).read_text(encoding="utf-8"))
    items = []
    for alert in alerts:
        key = {
            "monthly": "Monthly credit limit",
            "primary": "Five-hour limit",
            "secondary": "Weekly limit",
        }[alert["window"]]
        remaining = f"{alert['remainingPercent']:g}"
        if language == "cs":
            remaining = remaining.replace(".", ",")
        text = f"{service} · {messages.get(key, key)} · {messages.get('Remaining', 'Remaining')}: {remaining} %"
        items.append({"id": alert["id"], "text": text})
    reminder_scheduler().notifications.record(items)


def codex_limit_monitor():
    global CODEX_LIMITS
    with CODEX_LIMITS_LOCK:
        if CODEX_LIMITS is None:
            CODEX_LIMITS = CodexLimitMonitor(
                ROOT / ".local", record_alerts=record_codex_limit_notifications
            )
        CODEX_LIMITS.configure(data_store().effective_settings()["codexLimitsEnabled"])
        return CODEX_LIMITS


def elevenlabs_limit_monitor(*, refresh=False):
    global ELEVENLABS_LIMITS
    with ELEVENLABS_LIMITS_LOCK:
        if ELEVENLABS_LIMITS is None:
            ELEVENLABS_LIMITS = ElevenLabsLimitMonitor(
                ROOT / ".local",
                read=ELEVENLABS.limits,
                record_alerts=lambda alerts: record_limit_notifications(alerts, "ElevenLabs"),
            )
        ELEVENLABS_LIMITS.configure(
            data_store().boolean_setting("elevenLabsLimitsEnabled"), refresh=refresh
        )
        return ELEVENLABS_LIMITS


@contextmanager
def component_lease():
    """Prevent model loading and local synthesis while changing a runtime."""
    global MODEL, MODEL_KEY
    locks = (JOB_LOCK, MODEL_LOCK, SPEECH.cache.lock, SPEECH.lock, SPEECH.library.operation_lock)
    acquired = []
    try:
        for lock in locks:
            if not lock.acquire(blocking=False):
                raise ComponentBusy(
                    "Wait for voice processing or model downloads to finish and retry."
                )
            acquired.append(lock)
        RECOGNITION.close()
        MODEL = None
        MODEL_KEY = None
        SPEECH.xtts.shutdown()
        SPEECH.voice = None
        SPEECH.voice_id = None
        yield
    finally:
        for lock in reversed(acquired):
            lock.release()


def component_manager():
    global COMPONENTS
    with COMPONENTS_LOCK:
        if COMPONENTS is None:
            COMPONENTS = Components(
                ROOT,
                lease=component_lease,
                configure_enabled=lambda identifier, enabled: data_store().set_component_enabled(
                    identifier, enabled
                ),
            )
        return COMPONENTS


def resources_active():
    return RESOURCES is not None and RESOURCES.active


def resource_failure(error):
    if RESOURCES is not None:
        RESOURCES.memory_failure(error)


def unload_recognition():
    global MODEL, MODEL_KEY
    # Stop a worker in flight before waiting for the caller to release the model lock.
    RECOGNITION.close()
    with MODEL_LOCK:
        if RECOGNITION.process is not None:
            RECOGNITION.close()
        if MODEL is not None and MODEL is not RECOGNITION:
            MODEL.model.unload_model()
            gc.collect()
        MODEL = None
        MODEL_KEY = None
        with STATE_LOCK:
            RECOGNITION_PREPARATION.clear()


def release_resources():
    global MODEL, MODEL_KEY
    SPEECH.suspended = True
    RECOGNITION.suspended = True
    RECOGNITION.close()
    speech_released = SPEECH.release_resources()
    MUSIC_CAPTURE.pause()
    if TOPICS is not None:
        TOPICS.cancel.set()
    with CHAT_STATE_LOCK:
        if AUTO_SUMMARY_CANCEL is not None:
            AUTO_SUMMARY_CANCEL.set()
    if not MODEL_LOCK.acquire(blocking=False):
        return False
    try:
        if MODEL is not None and MODEL is not RECOGNITION:
            MODEL.model.unload_model()
        MODEL = None
        MODEL_KEY = None
        gc.collect()
    finally:
        MODEL_LOCK.release()
    return speech_released


def resume_resources():
    SPEECH.suspended = False
    SPEECH.xtts.suspended = False
    RECOGNITION.suspended = False
    if TOPICS is not None:
        TOPICS.wake.set()


def reminder_voice_enabled():
    return not resources_active() and data_store().boolean_setting("speechEnabled")


def start_resource_services(port):
    global RESOURCES, NATIVE_REMINDERS
    options = merge_defaults(
        load_defaults()["resourceMonitor"], data_store().settings().get("resourceMonitor", {})
    )
    RESOURCES = ResourcePolicy(
        lambda: data_store().effective_settings(),
        WindowsResources(options["ignoredProcesses"]),
        release_resources,
        resume_resources,
        options,
        event_log=ResourceLog(ROOT / "logs" / "resource-saving.jsonl"),
    )
    RESOURCES.tick()
    RESOURCES.start()
    if os.name == "nt":
        notifier = WindowsNotifications(ROOT, f"http://127.0.0.1:{port}/")
        NATIVE_REMINDERS = ReminderDelivery(
            reminder_scheduler(), reminder_voice_enabled, notifier.send
        )
        NATIVE_REMINDERS.start()


def topic_organizer():
    global TOPICS
    with TOPICS_LOCK:
        store = data_store()
        if TOPICS is None or TOPICS.store is not store:
            if TOPICS is not None:
                TOPICS.stop()
            TOPICS = TopicOrganizer(
                store,
                auth,
                lambda: CHAT_LOCK.locked() or resources_active(),
                ollama=OLLAMA,
                background_allowed=background_allowed,
            )
        return TOPICS


def chat_updates():
    """Serialize under the state lock so nested collections cannot change mid-copy."""
    ensure_chat()
    try:
        connection = auth().public_status()
    except ChatGPTError as exc:
        connection = {"connected": False, "accounts": [], "message": str(exc)}
    with CHAT_STATE_LOCK:
        payload = json.dumps(
            {"csrf": APP_TOKEN, "auth": connection, "chat": CHAT}, ensure_ascii=False
        )
    return payload, hashlib.sha256(payload.encode()).hexdigest()


def wait_chat_updates(revision, timeout=25):
    """Coalesce updates and keep unchanged history off the wire, including on timeout."""
    deadline = time.monotonic() + timeout
    while True:
        payload, current = chat_updates()
        if current != revision:
            return {**json.loads(payload), "revision": current}
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return {"revision": current}
        time.sleep(min(1 if resources_active() else 0.15, remaining))


def resource_status():
    status = (
        RESOURCES.status()
        if RESOURCES is not None
        else {
            "active": False,
            "released": False,
            "reason": "",
            "error": "",
            "supported": os.name == "nt",
            "metrics": {},
        }
    )
    return {
        **status,
        "notificationError": NATIVE_REMINDERS.error if NATIVE_REMINDERS is not None else "",
    }


def resource_summary():
    # Changing performance counters must not wake idle clients.
    status = resource_status()
    return {
        key: status.get(key, "") for key in ("active", "released", "error", "notificationError")
    }


def wait_reminder_events(scheduler, timeout=25):
    """Preserve unacknowledged delivery while waiting through idle periods."""
    deadline = time.monotonic() + timeout
    initial = scheduler.list()
    initial_schedules = scheduler.schedules.list()
    initial_notifications = scheduler.notifications.summary()
    initial_resources = resource_summary()
    while True:
        events = scheduler.drain_events(include_due=not resources_active())
        items = scheduler.list()
        schedules = scheduler.schedules.list()
        notifications = scheduler.notifications.summary()
        resources = resource_summary()
        remaining = deadline - time.monotonic()
        if (
            events
            or items != initial
            or schedules != initial_schedules
            or notifications != initial_notifications
            or resources != initial_resources
            or remaining <= 0
        ):
            return {
                "events": events,
                "items": items,
                "schedules": schedules,
                "csrf": APP_TOKEN,
                "notifications": notifications,
                "resources": resources,
            }
        time.sleep(min(1 if resources_active() else 0.15, remaining))


def data_store():
    global DATA
    with DATA_LOCK:
        if DATA is None:
            DATA = Store(ROOT / ".local")
    return DATA


def watch_chat_context(settings):
    """Only add numeric daily aggregates to the current model request after opt-in."""
    if settings.get("watchSummariesInChat") is not True:
        return {}
    days = mobile_gateway().watch_days()
    return {"watchDailySummaries": days} if days else {}


def mobile_dance_command(settings):
    language = settings["communicationLanguage"]
    address = (
        settings["languageProfiles"]
        .get(language, {})
        .get("assistantAddress", settings["assistantAddress"])
    )
    dance_phrases = [
        phrase
        for reaction in settings["eventReactions"]
        if reaction["event"] == "dance-start" and reaction["enabled"]
        for phrase in reaction["phrases"][language]
    ]
    return {"address": address, "phrases": dance_phrases}


def mobile_avatar(store, settings):
    language = settings["communicationLanguage"]
    definitions = settings["eventReactions"]
    reactions = [
        item
        for item in definitions
        if item["enabled"] and item["animations"] and item["phrases"][language]
    ]
    touches = [
        item
        for item in definitions
        if item["enabled"]
        and item["clickParts"]
        and item["event"]
        not in {
            "daily-briefing",
            "development-draft",
            "development-start",
            "knowledge-changed",
            "reminder-created",
            "reminder-cancelled",
            "reminder-fired",
        }
    ]
    catalog = AnimationLibrary(store).catalog
    identifiers = {key for item in reactions + touches for key in item["animations"]}
    runtime = animation_settings(settings, definitions, catalog, extra_ids=identifiers)
    motions = {item["id"] for item in runtime["motions"]}
    commands = []
    for item in reactions:
        clips = [key for key in item["animations"] if key in motions]
        if clips:
            commands.append(
                {
                    "id": item["id"],
                    "animations": clips,
                    "selection": item["selection"],
                    "phrases": item["phrases"][language],
                    "text": item["text"][language],
                }
            )
    avatar = {
        "model": AvatarLibrary(store).selection()["selectedAvatar"],
        "pcMusic": MOBILE_MUSIC_ALLOWED.is_set(),
        "performance": runtime,
        "danceCommand": mobile_dance_command(settings),
        "commands": commands,
        "touches": [
            {
                "id": item["id"],
                "animations": [key for key in item["animations"] if key in motions],
                "selection": item["selection"],
                "text": item["text"][language],
                "rules": {"clickEnabled": True, "clickParts": item["clickParts"]},
            }
            for item in touches
        ],
    }
    avatar["version"] = hashlib.sha256(json.dumps(avatar, sort_keys=True).encode()).hexdigest()
    # Previously paired APKs read these fields from the original wire format.
    avatar.update(
        moving=runtime["idle"],
        randomIdle=runtime["enabled"],
        min=runtime["min"],
        max=runtime["max"],
        idle=runtime["events"].get("idle"),
        animations={
            item["id"]: (
                {"kind": item["id"][7:], **item["rules"]}
                if item["id"].startswith("system-")
                else item["rules"]
            )
            for item in runtime["motions"]
        },
    )
    return avatar


def mobile_asset(store, identifier):
    avatar = mobile_avatar(store, store.effective_settings())
    if identifier == avatar["model"]:
        for item in bundled_avatars():
            if item["id"] == identifier:
                return (ROOT / "web/assets/avatars" / item["file"]).read_bytes()
        return AvatarLibrary(store).read(identifier)
    if not identifier.startswith("system-") and any(
        item["id"] == identifier for item in avatar["performance"]["motions"]
    ):
        return AnimationLibrary(store).read(identifier)
    raise ValueError("Unknown mobile avatar asset.")


def mobile_voice(settings, *, store=None):
    language = settings["communicationLanguage"]
    recognition = settings["recognitionLanguage"]
    if recognition == "communication":
        recognition = language
    model = settings["model"]
    cloud = model == ELEVENLABS_MODEL
    available = (
        settings["recognitionEnabled"] and not RECOGNITION.suspended and not resources_active()
    )
    try:
        if cloud:
            available = available and online_allowed(settings) and ELEVENLABS.configured()
        elif available:
            RECOGNITION.python_path()
    except (RuntimeError, OSError, ValueError):
        available = False
    profile = settings.get("languageProfiles", {}).get(language, {})
    voice = settings["speechVoice"]
    if not voice and store is not None and "speechVoice" not in store.settings()["values"]:
        voice = profile.get("speechVoice", "")
    engine = profile.get("speechEngine")
    if engine:
        voice = profile.get("speechVoices", {}).get(engine, voice)
    tts = (
        settings["speechEnabled"]
        and not SPEECH.suspended
        and bool(voice)
        and not resources_active()
    )
    provider = "piper"
    try:
        if voice:
            item = SPEECH._item(voice)
            provider = item["engine"]
            tts = tts and item["language"] == language and (not engine or engine == provider)
            if provider == "piper":
                tts = tts and SPEECH.library.installed(voice)
            elif provider == "xtts":
                tts = tts and SPEECH.xtts.available()
            elif provider == "gemini":
                tts = tts and online_allowed(settings) and GEMINI.enabled() and bool(GEMINI.key())
            elif provider == ELEVENLABS_MODEL:
                tts = tts and online_allowed(settings) and ELEVENLABS.configured()
    except (ValueError, RuntimeError, OSError):
        tts = False
    result = {
        "language": language,
        "recognitionLanguage": recognition,
        "stt": {
            "enabled": available,
            "cloud": cloud,
        },
        "tts": {
            "enabled": tts,
            "cloud": provider in ("gemini", ELEVENLABS_MODEL),
            "voice": voice,
            "speed": float(settings["speechSpeed"]),
            "volume": settings["speechVolume"],
        },
    }
    result["version"] = hashlib.sha256(json.dumps(result, sort_keys=True).encode()).hexdigest()
    return result


def mobile_transcription(pcm, settings, language):
    recording = io.BytesIO()
    with wave.open(recording, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(pcm)
    tuning = data_store().recognition_settings()
    if not JOB_LOCK.acquire(blocking=False):
        raise ValueError("A transcription is already running.")
    return transcribe(
        recording.getvalue(),
        settings["model"],
        settings["device"],
        settings["vad"],
        quality=settings["sttStrictness"],
        language=language,
        tuning=tuning,
        mobile=True,
    )


def mobile_synthesis(text, settings, voice):
    options = (
        {"elevenlabs_model": settings["elevenLabsTtsModel"]} if is_elevenlabs_voice(voice) else {}
    )
    data, _ = SPEECH.synthesize(
        text,
        voice,
        float(settings["speechSpeed"]),
        lead_in_ms=settings["speechLeadInMs"],
        **options,
    )
    with wave.open(io.BytesIO(data), "rb") as audio:
        if audio.getsampwidth() != 2 or audio.getnchannels() != 1:
            raise ValueError("Unsupported speech format.")
        return audio.getframerate().to_bytes(4, "big") + audio.readframes(audio.getnframes())


def mobile_chat_status(turn_id):
    """Track one accepted phone request even if the active conversation changes."""
    with CHAT_STATE_LOCK:
        if CHAT.get("db_turn") == turn_id:
            if CHAT["phase"] == "answering":
                return {"status": "streaming"}
            if CHAT["phase"] in ("error", "cancelled"):
                return {"status": "error"}
            if CHAT["phase"] == "done" and CHAT.get("reaction"):
                return {
                    "status": "complete",
                    "conversationId": CHAT["conversation_id"],
                    "content": CHAT["reaction"].get("text", ""),
                }
    with data_store().connection() as db:
        row = db.execute(
            "SELECT conversation_id, status, content FROM messages "
            "WHERE turn_id=? AND role='assistant' AND deleted_at IS NULL",
            (turn_id,),
        ).fetchone()
    if not row:
        return {"status": "unavailable"}
    return {
        "status": row["status"],
        "conversationId": row["conversation_id"],
        "content": row["content"] if row["status"] == "complete" else "",
    }


def mobile_snapshot(user_id, *, store=None, gateway=None, scheduler=None):
    if user_id != "default":
        raise PermissionError("Unknown mobile pairing.")
    store = store or data_store()
    gateway = gateway or mobile_gateway()
    scheduler = scheduler or reminder_scheduler()
    settings = store.effective_settings()

    with store.connection() as db:
        conversations = []
        rows = db.execute(
            "SELECT id, title, updated_at FROM conversations WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 50"
        ).fetchall()
        for row in rows:
            messages = db.execute(
                "SELECT id, role, content, created_at, status FROM messages "
                "WHERE conversation_id=? AND deleted_at IS NULL ORDER BY id DESC LIMIT 20",
                (row["id"],),
            ).fetchall()
            conversations.append(
                {
                    "id": row["id"],
                    "title": row["title"],
                    "updatedAt": row["updated_at"],
                    "lastMessages": [
                        {
                            "id": message["id"],
                            "role": message["role"],
                            "content": message["content"],
                            "createdAt": message["created_at"],
                            "status": message["status"],
                        }
                        for message in reversed(messages)
                    ],
                }
            )

    try:
        notifications = scheduler.notifications.browse().get("items", [])
    except (OSError, ValueError):
        notifications = []

    mappings = gateway.reminder_mappings(user_id)
    reverse = {pc_id: phone_id for phone_id, pc_id in mappings.items()}
    reminder_items = {}
    for reminder in scheduler.list():
        if reminder["status"] == "cancelled" or not reminder["dueAt"]:
            continue
        identifier = reverse.get(reminder["id"], reminder["id"])
        reminder_items[identifier] = {
            "id": identifier,
            "title": reminder["text"],
            "dueAt": reminder["dueAt"],
            "status": "done" if reminder["status"] == "completed" else reminder["status"],
        }
    for entry in gateway.inbox(user_id, "reminder"):
        payload = entry["payload"]
        if not isinstance(payload, dict) or not all(
            field in payload for field in ("id", "title", "dueAt", "status")
        ):
            continue
        identifier = payload["id"]
        if payload["status"] == "done":
            reminder_items.pop(identifier, None)

    projects = []
    with store.connection() as db:
        for project in db.execute(
            "SELECT id, title, summary FROM knowledge_projects ORDER BY title COLLATE NOCASE, id"
        ):
            conversation_ids = [
                link["target_id"]
                for link in db.execute(
                    "SELECT target_id FROM knowledge_project_links "
                    "WHERE project_id=? AND kind='conversation' ORDER BY target_id",
                    (project["id"],),
                )
            ]
            projects.append(
                {
                    "id": project["id"],
                    "title": project["title"],
                    "summary": project["summary"],
                    "conversationIds": conversation_ids,
                }
            )

    results = []
    for task in scheduler.schedules.list():
        if task["kind"] != "ai" or not task.get("lastResult"):
            continue
        results.append(
            {
                "id": task["id"],
                "title": task["title"],
                "at": task["lastStartedAt"],
                "text": task["lastResult"],
                "state": task["lastState"],
            }
        )
    results.sort(key=lambda result: result["at"] or "", reverse=True)

    calendar = {"available": False, "events": []}
    tasks = {"available": False, "items": []}
    weather = {
        "available": bool(settings["weatherEnabled"] and online_allowed(settings)),
        "data": None,
    }

    if weather["available"] and settings.get("staticLocation"):
        try:
            weather_data = current_weather(
                {"mode": "static", "text": settings["staticLocation"]},
                settings["uiLanguage"],
                settings["weatherProvider"],
                int(settings["weatherRefreshMinutes"]),
            )
            if weather_data:
                temperature = weather_data["temperature"]
                place = weather_data.get("place", "")
                summary = f"{place}: {temperature:g} °C" if place else f"{temperature:g} °C"
                weather["data"] = {**weather_data, "summary": summary}
        except WeatherUnavailable:
            weather["unavailable"] = True

    connection_status = GOOGLE_CONNECTION.status()
    selection = settings["googleAgendaSources"]
    selected_calendars = selection.get("calendarIds", [])
    selected_task_lists = selection.get("taskListIds", [])
    if connection_status["connected"] and (selected_calendars or selected_task_lists):
        try:
            agenda = GOOGLE_CONNECTION.agenda()
            now = datetime.now().astimezone()
            result = sidebar_agenda(
                agenda,
                selection,
                now,
                now.date(),
                now.tzinfo,
            )
            calendar = {
                "available": bool(selected_calendars),
                "events": result.get("events", []),
                "unavailable": result.get("unavailable", 0),
            }
            tasks = {
                "available": bool(selected_task_lists),
                "items": result.get("tasks", []),
                "unavailable": result.get("unavailableTaskLists", 0),
            }
        except (GoogleAgendaError, OSError, ValueError):
            calendar["unavailable"] = bool(selected_calendars)
            tasks["unavailable"] = bool(selected_task_lists)
    avatar = mobile_avatar(store, settings)
    return {
        "serverId": gateway.server_id(),
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "userId": user_id,
        "avatar": avatar,
        "voice": mobile_voice(settings, store=store),
        "appearance": {"mode": settings["themeMode"], "color": settings["themeColor"]},
        "danceCommand": avatar["danceCommand"],
        "conversations": conversations,
        "projects": projects,
        "reminders": sorted(reminder_items.values(), key=lambda item: (item["title"], item["id"])),
        "notes": gateway.inbox(user_id, "note"),
        "health": gateway.inbox(user_id, "health"),
        "notifications": notifications,
        "results": results,
        "calendar": calendar,
        "tasks": tasks,
        "weather": weather,
    }


def sync_mobile_reminders(gateway, scheduler, user_id, incoming):
    changed_ids = {
        item["payload"]["id"]
        for item in incoming
        if item.get("type") == "reminder"
        and isinstance(item.get("payload"), dict)
        and isinstance(item["payload"].get("id"), str)
    }
    if not changed_ids:
        return

    with gateway.lock:
        latest = {}
        for entry in gateway.inbox(user_id, "reminder"):
            payload = entry["payload"]
            if isinstance(payload, dict) and payload.get("id") in changed_ids:
                latest[payload["id"]] = payload

        for mobile_id, reminder in latest.items():
            pc_id = gateway.reminder_pc_id(user_id, mobile_id)
            schedules = {entry["id"]: entry for entry in scheduler.list()}
            if not pc_id and mobile_id in schedules:
                pc_id = mobile_id
            existing = schedules.get(pc_id)
            if reminder["status"] == "done":
                if existing:
                    scheduler.delete_schedule(pc_id)
                continue

            due = datetime.fromisoformat(reminder["dueAt"].replace("Z", "+00:00"))
            now = datetime.now(timezone.utc)
            if pc_id and not existing:
                # The desktop has already removed this occurrence.
                continue
            if existing and existing["dueAt"]:
                previous = datetime.fromisoformat(existing["dueAt"].replace("Z", "+00:00"))
                if previous == due and existing["text"] == reminder["title"]:
                    continue
            if due < now:
                # Deliveries that expired on the phone must never fire again on the PC.
                continue
            schedule = {
                "id": pc_id if existing else None,
                "title": reminder["title"],
                "prompt": reminder["title"],
                "anchor": due.astimezone(timezone.utc).replace(tzinfo=None).isoformat(),
                "zone": "UTC",
                "repeat": "once",
                "kind": "reminder",
                "historyDays": 0,
                "webSearch": False,
            }
            schedule_id = scheduler.save_schedule(schedule, now)
            if not pc_id:
                gateway.bind_reminder_pc_id(user_id, mobile_id, schedule_id)


def music_index(directory):
    with MUSIC_INDEX_LOCK:
        if directory not in MUSIC_INDEXES:
            MUSIC_INDEXES[directory] = MusicIndex(directory / "music-index.sqlite3")
        return MUSIC_INDEXES[directory]


def refresh_music_index(store):
    directory = store.effective_settings()["musicDirectory"]
    if directory:
        try:
            music_index(store.directory).status(music_root(directory))
        except (OSError, sqlite3.Error, ValueError, RuntimeError) as error:
            print(f"Could not start the music index: {error}", file=sys.stderr)


def watch_music_index(stop):
    while not stop.is_set():
        refresh_music_index(data_store())
        stop.wait(60)


def reminder_scheduler():
    global REMINDERS
    if REMINDERS is None:
        REMINDERS = ReminderScheduler(ROOT / ".local")
    return REMINDERS


def scheduled_answer(item, stop):
    if item["kind"] == "reminder":
        return item["prompt"] or item["title"]
    store = data_store()
    values = store.effective_settings()
    provider = values["llmProvider"]
    if not values["llmEnabled"]:
        raise ValueError(LLM_DISABLED)
    if not background_allowed(values, provider):
        raise ValueError("Background AI requests are disabled in settings.")
    client = model_provider(provider)
    model = values["chatModel" if provider == "chatgpt" else "ollamaModel"]
    if not model:
        raise ValueError("Load and select a model first.")
    if not any(entry["id"] == model for entry in client.catalog):
        client.models()
    reference = {}
    if item["historyDays"]:
        upper = datetime.fromisoformat(item["next_due"]).astimezone(ZoneInfo(item["zone"]))
        upper = upper.replace(hour=0, minute=0, second=0, microsecond=0)
        lower = upper - timedelta(days=item["historyDays"])
        lower = lower.astimezone(timezone.utc)
        upper = upper.astimezone(timezone.utc)
        with store.connection() as db:
            projects = db.execute(
                """SELECT p.title, p.summary, p.updated_at FROM knowledge_projects p
                WHERE (p.updated_at>=? AND p.updated_at<?) OR EXISTS (
                    SELECT 1 FROM knowledge_project_links l JOIN messages m
                    ON l.kind='conversation' AND l.target_id=m.conversation_id
                    JOIN conversations c ON c.id=m.conversation_id
                    WHERE l.project_id=p.id AND m.created_at>=? AND m.created_at<?
                    AND m.deleted_at IS NULL AND c.deleted_at IS NULL AND m.status='complete')
                ORDER BY p.updated_at DESC LIMIT 100""",
                (lower.isoformat(), upper.isoformat(), lower.isoformat(), upper.isoformat()),
            ).fetchall()
            rows = db.execute(
                """SELECT c.title, m.role, m.content, m.created_at
                FROM messages m JOIN conversations c ON c.id=m.conversation_id
                WHERE m.created_at>=? AND m.created_at<? AND m.deleted_at IS NULL
                AND c.deleted_at IS NULL AND m.status='complete'
                ORDER BY m.created_at DESC, m.id DESC LIMIT 1000""",
                (lower.isoformat(), upper.isoformat()),
            ).fetchall()
        reference["scheduled_projects"] = [
            {**dict(project), "summary": project["summary"][:1000]} for project in projects
        ]
        messages = []
        budget = 100000
        for row in rows:
            if budget <= 0:
                break
            message = dict(row)
            message["content"] = message["content"][:budget]
            budget -= len(message["content"])
            messages.append(message)
        reference["scheduled_history"] = {
            "from": lower.isoformat(),
            "until": upper.isoformat(),
            "messages": list(reversed(messages)),
            "possibly_truncated": len(rows) == 1000 or budget <= 0,
        }
    options = {
        "profile": profile_from_settings(values),
        "persona": assistant_from_settings(values),
        "network_timeout": values["chatTimeoutSeconds"],
        "reference_context": reference,
    }
    sources = {}

    def web_update(event):
        for annotation in event.get("annotations", []):
            citation = annotation.get("url_citation", annotation)
            url = citation.get("url")
            if not isinstance(url, str) or len(url) > 4096:
                continue
            try:
                parsed = urlparse(url)
            except ValueError:
                continue
            if (
                parsed.scheme in ("http", "https")
                and parsed.hostname
                and not parsed.username
                and not parsed.password
            ):
                sources[url] = citation.get("title") or parsed.hostname

    if item["webSearch"]:
        options["on_web"] = web_update
        if not online_allowed(values):
            raise ValueError(ONLINE_DISABLED)
        if provider == "chatgpt":
            options["web_search"] = True
        else:
            if not client.supports_home_tools(model):
                raise ValueError("The selected Ollama model does not support web search tools.")
            search = web_search_preferences(store)
            if search["provider"] == "none":
                raise ValueError("Configure web search for Ollama first.")
            if search["provider"] == "ollama":
                search["key"] = WEB_SEARCH_SETTINGS.snapshot()["key"]
            if search["region"] == "auto":
                search["region"] = "cz-cs" if values["communicationLanguage"] == "cs" else "wt-wt"
            options["web_search"] = search
    if provider == "ollama":
        options["num_gpu"] = values["ollamaNumGpu"]
    question = (
        item["prompt"]
        + "\n\nAnswer concisely in the following language: "
        + values["communicationLanguage"]
        + ". State when information is missing."
    )
    text, _ = client.answer(
        model, [{"role": "user", "content": question}], lambda _: None, cancel_event=stop, **options
    )
    if not isinstance(text, str) or not text.strip():
        raise ValueError("The scheduled task did not return a text response.")
    if sources:
        text += "\n\n" + "\n".join(f"- {url}" for url in list(sources)[:15])
    return text


def watch_schedules(stop):
    schedules = reminder_scheduler().schedules
    schedules.recover()
    while not stop.is_set():
        if CHAT_LOCK.acquire(blocking=False):
            try:
                item = schedules.claim(
                    datetime.now(timezone.utc), allow_ai=not resources_active(), kind="ai"
                )
                if item:
                    try:
                        result = scheduled_answer(item, stop)
                    except Exception as error:
                        schedules.finish(item, f"{item['title']}: {error}", failed=True)
                    else:
                        schedules.finish(item, result)
            except (OSError, ValueError) as error:
                print(f"Scheduled task processing failed: {error}", file=sys.stderr)
            finally:
                CHAT_LOCK.release()
        stop.wait(1)


def mika_mcp(cancel_event=None, clock=None):
    query = CalendarQuery(
        GOOGLE_CONNECTION, lambda: data_store().effective_settings(), cancel_event
    )
    tools = [
        (CALENDAR_TOOL, query),
        (CALENDAR_RANGE_TOOL, query),
        (
            RELATIVE_CALENDAR_TOOL,
            lambda arguments: relative_calendar_events(arguments, query, clock),
        ),
    ]
    values = data_store().effective_settings()
    if values.get("last30daysEnabled") and online_allowed(values) and RECENT_RESEARCH.available():
        tools.append(
            (
                RECENT_RESEARCH.definition(),
                lambda arguments: RECENT_RESEARCH.run(arguments, cancel_event),
            )
        )
    return McpToolServer(tools)


def validate_visual_context(value):
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValueError("Invalid visual context.")
    kind = value.get("type")
    if kind == "world":
        place = value.get("place", "")
        lat, lon = value.get("latitude"), value.get("longitude")
        if not isinstance(place, str) or len(place) > 300:
            raise ValueError("Invalid visual place.")
        for coordinate, limit in ((lat, 90), (lon, 180)):
            if coordinate is not None and (
                type(coordinate) not in (int, float)
                or not math.isfinite(coordinate)
                or abs(coordinate) > limit
            ):
                raise ValueError("Invalid visual coordinates.")
        layers = value.get("layers", [])
        layers = validate_world_layers(layers)
        return {"type": kind, "place": place, "latitude": lat, "longitude": lon, "layers": layers}
    if kind == "knowledge":
        branch, item = value.get("branch", ""), value.get("item", "")
        if (
            branch not in ("", "topic", "memory", "project")
            or not isinstance(item, str)
            or len(item) > 120
        ):
            raise ValueError("Invalid knowledge map context.")
        result = {"type": kind, "branch": branch, "item": item}
        if branch and item:
            try:
                result["title"] = data_store().knowledge_detail(branch, item)["title"]
            except ValueError:
                result["item"] = ""
        return result
    if kind == "astronomy" and value.get("mode") in ("earth", "magnetic", "satellites", "solar"):
        result = {"type": kind, "mode": value["mode"]}
        if value["mode"] == "earth":
            for layer in ("magnetic", "satellites", "solarSystem"):
                if layer in value:
                    if type(value[layer]) is not bool:
                        raise ValueError("Invalid astronomy layer.")
                    result[layer] = value[layer]
        return result
    raise ValueError("Invalid visualization type.")


def resolve_world_context(data, port):
    identifier = data.get("requestId")
    segment = data.get("segment")
    context = data.get("context", "")
    current_place = data.get("currentPlace", "")
    next_place = data.get("next", False)
    if (
        not isinstance(current_place, str)
        or len(current_place) > 300
        or type(next_place) is not bool
    ):
        raise ValueError("Invalid map navigation context.")
    if (
        not isinstance(identifier, str)
        or not re.fullmatch(r"[a-f0-9-]{36}", identifier)
        or not isinstance(segment, str)
        or len(segment) > 4000
        or not isinstance(context, str)
        or len(context) > 4000
    ):
        raise ValueError("Invalid visual context request.")
    if not segment.strip():
        raise ValueError("No current answer is available. Enter a place name.")
    cancel = threading.Event()
    with WORLD_CONTEXT_LOCK:
        for previous in WORLD_CONTEXT_JOBS.values():
            previous.set()
        WORLD_CONTEXT_JOBS[identifier] = cancel
    try:
        values = data_store().effective_settings()
        if not values["llmEnabled"]:
            raise ValueError(LLM_DISABLED)
        provider = values["llmProvider"]
        model = values["chatModel" if provider == "chatgpt" else "ollamaModel"]
        if not model:
            raise ValueError("Select a model first.")
        client = model_provider(provider)
        if not any(item["id"] == model for item in client.catalog):
            client.models()
        instructions = json.loads(
            (ROOT / "data/visual_workspace.json").read_text(encoding="utf-8-sig")
        )["context_instructions"]
        text, _usage = client.answer(
            model,
            [
                {
                    "role": "user",
                    "content": json.dumps(
                        {
                            "segment": segment,
                            "context": context,
                            "current_place": current_place,
                            "next_place": next_place,
                        },
                        ensure_ascii=False,
                    ),
                }
            ],
            lambda _text: None,
            cancel_event=cancel,
            task_instructions=instructions + world_layer_description(),
            text_format={
                "type": "json_schema",
                "name": "map_place",
                "strict": True,
                "schema": {
                    "type": "object",
                    "properties": {
                        "place": {"type": "string"},
                        "placeType": {"type": "string", "enum": list(PLACE_TYPES)},
                        "layers": {
                            "type": "array",
                            "items": {"type": "string", "enum": world_layer_ids()},
                        },
                    },
                    "required": ["place", "placeType", "layers"],
                    "additionalProperties": False,
                },
            },
            max_output_tokens=1500,
            network_timeout=values["chatTimeoutSeconds"],
            **({"num_gpu": values["ollamaNumGpu"]} if provider == "ollama" else {}),
        )
        if cancel.is_set():
            raise RequestCancelled("The map request was interrupted.")
        try:
            resolved = json.loads(text)
            place = resolved["place"]
            layers = validate_world_layers(resolved.get("layers", []))
        except (ValueError, KeyError, TypeError) as error:
            raise ValueError("The answer's location could not be determined.") from error
        if not isinstance(place, str) or not place.strip():
            raise ValueError("No single location is clear. Enter a place name.")
        if (
            not next_place
            and current_place
            and place.casefold().strip() == current_place.casefold().strip()
        ):
            return {"unchanged": True, "place": current_place, "layers": layers}
        result = WORLD_MAP.locate(place, port, kind=resolved.get("placeType", "auto"))
        if cancel.is_set():
            raise RequestCancelled("The map request was interrupted.")
        return {**result, "layers": layers}
    finally:
        with WORLD_CONTEXT_LOCK:
            WORLD_CONTEXT_JOBS.pop(identifier, None)


def load_conversation(identifier, *, explicit_resume=False):
    store = data_store()
    limit = max(200, store.effective_settings()["contextMaxMessages"]) + 2
    messages = store.messages(identifier, limit)
    history = store.history(identifier, limit)
    store.select(identifier)
    with CHAT_STATE_LOCK:
        CHAT.update(
            phase="idle",
            text="",
            question="",
            history=history,
            saved_messages=messages,
            db_turn=None,
            pending_attachments=[],
            question_created_at=None,
            answer_created_at=None,
            conversation_id=identifier,
            explicit_conversation_resume=explicit_resume,
            automatic_conversation_from=None,
            message="",
            summary_updated_at=None,
            summary_warning="",
            ollama_progress=None,
            response_kind=None,
            reaction=None,
            pending_local_action=None,
            local_error_kind="error",
            sources=[],
            web_state="",
            turn=CHAT["turn"] + 1,
            first_token_seconds=None,
            total_seconds=None,
        )


def ensure_chat():
    with CHAT_INIT_LOCK:
        if not CHAT.get("conversation_id"):
            load_conversation(data_store().active())


def auth():
    global AUTH
    with AUTH_INIT_LOCK:
        if AUTH is None:
            AUTH = ChatGPT(ROOT / ".local", online_allowed=online_access_allowed)
    return AUTH


def model_provider(provider):
    if provider == "chatgpt":
        return auth()
    if provider == "ollama":
        return OLLAMA
    raise ValueError("Unknown AI provider.")


def web_search_preferences(store):
    values = store.settings()["values"]
    defaults = store.defaults["settings"]
    provider = values.get("localWebSearchProvider")
    if provider is None:
        provider = (
            "ollama"
            if WEB_SEARCH_SETTINGS.snapshot()["enabled"]
            else defaults["localWebSearchProvider"]
        )
    return {
        "provider": provider,
        "region": values.get("ddgsSearchRegion", defaults["ddgsSearchRegion"]),
    }


def web_search_status(store):
    return {**web_search_preferences(store), "has_key": WEB_SEARCH_SETTINGS.path.is_file()}


def save_web_search_settings(store, body):
    if not isinstance(body, dict) or set(body) - {"provider", "region", "key"}:
        raise ValueError("Invalid web search settings.")
    provider, region = body.get("provider"), body.get("region")
    patch = validated_settings({"localWebSearchProvider": provider, "ddgsSearchRegion": region})
    with WEB_SEARCH_SETTINGS.lock:
        if provider == "ollama":
            key = body["key"] if "key" in body else WEB_SEARCH_SETTINGS.snapshot()["key"]
            if key == "":
                raise ValueError("Enter an Ollama API key to enable web search.")
        if "key" in body and body["key"] != "":
            WEB_SEARCH_SETTINGS.save_key(body["key"])
        store.patch_settings(patch)
        if body.get("key") == "":
            WEB_SEARCH_SETTINGS.save_key("")
        return web_search_status(store)


def reset_chat():
    load_conversation(data_store().new_conversation())


def message_translation():
    global MESSAGE_TRANSLATION
    with MESSAGE_TRANSLATION_LOCK:
        if MESSAGE_TRANSLATION is None:
            MESSAGE_TRANSLATION = MessageTranslation(data_store(), auth, CHAT_LOCK)
        return MESSAGE_TRANSLATION


def prepare_home_connection(force=False):
    values = data_store().effective_settings()
    settings = home_connection_settings(values)
    HOME_CONNECTION.prepare(settings, force=force)


def home_connection_settings(values):
    settings = {**HOME_SETTINGS.snapshot(), "timeoutSeconds": values["homeTimeoutSeconds"]}
    if not online_allowed(values) and not local_network_url(settings["url"]):
        settings["enabled"] = False
    return settings


def wait_browser_action(action, identifier, timeout, *, draft=None):
    token = secrets.token_urlsafe(24)
    state = {"done": threading.Event(), "claimed": False, "result": None}
    knowledge_id = (
        data_store().find_knowledge_map_item(action.visual_kind, action.visual_title)
        if action.visual_kind is not None
        else None
    )
    with CHAT_STATE_LOCK:
        public = {
            "token": token,
            "event_id": action.event_id,
            "event": action.event,
            "conversation_id": identifier,
            "turn": CHAT["turn"],
        }
        if action.visual_place is not None:
            public["place"] = action.visual_place
            public["placeType"] = action.place_type
            public["nearView"] = action.near_view
            public["layers"] = list(action.visual_layers)
        if action.visual_kind is not None:
            public["knowledgeKind"] = action.visual_kind
            public["knowledgeId"] = knowledge_id
        if draft is not None:
            state["draft"] = draft
            state["agent"] = action.development_agent
        LOCAL_ACTIONS[token] = state
        CHAT["pending_local_action"] = public
    try:
        deadline = time.monotonic() + timeout
        while not state["done"].wait(0.1):
            if CHAT_CANCEL.is_set():
                raise RequestCancelled(
                    "The local action was interrupted. An action already submitted may still finish."
                )
            if time.monotonic() >= deadline:
                raise ValueError(
                    "The local action was not confirmed by the requesting page. It will not be retried automatically."
                )
        if CHAT_CANCEL.is_set():
            raise RequestCancelled("The local action was interrupted.")
        if not state["result"]["ok"]:
            error = ValueError(
                state["result"].get("error") or "The local action could not be completed."
            )
            error.kind = state["result"].get("kind", "error")
            raise error
    finally:
        with CHAT_STATE_LOCK:
            LOCAL_ACTIONS.pop(token, None)
            CHAT["pending_local_action"] = None


def refresh_conversation_summary(store, identifier, db_turn, model, client, cancel, llm_log):
    global AUTO_SUMMARY_CANCEL
    failed = False
    summary = None

    def log_request(kind, payload):
        llm_log(f"summary_{kind}", payload)

    try:
        if cancel.is_set() or resources_active():
            return
        values = store.effective_settings()
        if not values["llmEnabled"] or not values["summaryEnabled"] or values["topicsEnabled"]:
            return
        if not background_allowed(values, values["llmProvider"]):
            return
        summary = update_summary(
            store,
            identifier,
            model,
            client,
            values,
            cancel,
            background=True,
            on_llm_log=log_request if llm_log else None,
        )
        if llm_log and not cancel.is_set():
            llm_log("summary_result", {"summary": summary})
    except RequestCancelled:
        pass
    except Exception:
        failed = not cancel.is_set()
        if failed and llm_log:
            llm_log("summary_error", {"error": "Summary generation failed."})
    finally:
        with CHAT_STATE_LOCK:
            if AUTO_SUMMARY_CANCEL is cancel:
                AUTO_SUMMARY_CANCEL = None
                if not cancel.is_set() and CHAT.get("db_turn") == db_turn:
                    if failed:
                        CHAT["summary_warning"] = (
                            "Summary update failed. The response uses recent messages and available saved context."
                        )
                    elif summary:
                        CHAT["summary_updated_at"] = summary["updated_at"]


def answer(
    question,
    model,
    web_search=False,
    location=None,
    client_clock=None,
    local_event_ids=None,
    provider="chatgpt",
    calendar_args=None,
    local_only=False,
    message_reference=None,
    idle_conversation=False,
    daily_command=None,
    search_saved_memory=False,
    visual_context=None,
    browser_actions=True,
):
    global AUTO_SUMMARY_CANCEL
    started = time.perf_counter()
    first_token = None
    checkpoint_at = 0
    sources = []
    db_turn = None
    llm_log = None
    summary_cancel = None
    home_client = None
    home_entry = None
    home_failed = True
    try:
        with CHAT_STATE_LOCK:
            history = [dict(item) for item in CHAT["history"]]
            identifier = CHAT.get("conversation_id")
            db_turn = CHAT.get("db_turn")
            attached = CHAT.get("pending_attachments", [])
        user_message = {"role": "user", "content": question}
        if attached:
            user_message["attachments"] = attached
        history.append(user_message)

        def delta(text):
            nonlocal first_token, checkpoint_at
            if first_token is None:
                first_token = time.perf_counter() - started
            with CHAT_STATE_LOCK:
                if CHAT_CANCEL.is_set():
                    raise RequestCancelled("The response was interrupted.")
                CHAT["text"] += text
                CHAT["first_token_seconds"] = round(first_token, 2)
                partial = CHAT["text"]
            if db_turn and time.monotonic() - checkpoint_at >= 0.8:
                data_store().checkpoint(db_turn, partial, sources)
                checkpoint_at = time.monotonic()

        def web_update(event):
            if CHAT_CANCEL.is_set():
                raise RequestCancelled("The response was interrupted.")
            with CHAT_STATE_LOCK:
                if event.get("state"):
                    CHAT["web_state"] = event["state"]
                for annotation in event.get("annotations", []):
                    citation = annotation.get("url_citation", annotation)
                    url = citation.get("url")
                    if not isinstance(url, str) or len(url) > 4096:
                        continue
                    try:
                        parsed = urlparse(url)
                    except ValueError:
                        continue
                    if parsed.scheme not in ("http", "https") or not parsed.hostname:
                        continue
                    if parsed.username or parsed.password:
                        continue
                    if any(source["url"] == url for source in sources) or len(sources) >= 30:
                        continue
                    title = citation.get("title")
                    sources.append(
                        {
                            "url": url,
                            "title": title[:300] if isinstance(title, str) else parsed.hostname,
                        }
                    )
                CHAT["sources"] = list(sources)

        def ollama_update(message, thinking="", *, tools=None, selected_tools=None):
            with CHAT_STATE_LOCK:
                if CHAT_CANCEL.is_set():
                    raise RequestCancelled("The response was interrupted.")
                previous = CHAT["ollama_progress"] or {}
                selections = previous.get("selected_tools", [])
                if selected_tools:
                    selections = sorted(set(selections).union(selected_tools))
                CHAT["ollama_progress"] = {
                    "message": message,
                    "thinking": (previous.get("thinking", "") + thinking)[-8000:],
                    "summary": False,
                    "tools": previous.get("tools") if tools is None else tools,
                    "selected_tools": selections,
                }

        # Display-only source metadata must not become extra API input fields.
        store = data_store()
        values = store.effective_settings()
        llm_log = create_llm_logger(
            values["llmRequestLogging"], provider, model, identifier, db_turn
        )
        allow_local_shortcut = not (attached or message_reference or search_saved_memory)
        memory_text = remember_command(question, values) if allow_local_shortcut else None
        forget_id = (
            forget_command(question, values, data_store().memories())
            if allow_local_shortcut and memory_command(question, values, "memory-forget")
            else None
        )
        action = None
        model_action = False
        if memory_text or forget_id:
            kind = "memory-save" if memory_text else "memory-forget"
            action = LocalAction(
                "knowledge-changed", kind, memory_text=memory_text, memory_id=forget_id
            )
        uses_model = not action and calendar_args is None and daily_command is None
        if uses_model and (local_only or CHAT_CANCEL.is_set() or not values["llmEnabled"]):
            raise RequestCancelled(LLM_DISABLED)
        topics = (
            store.topic_context(question, explicit_only=not values["topicsEnabled"])
            if uses_model
            else []
        )
        split_conversation = (
            idle_conversation
            and uses_model
            and not any(topic["explicit_resume"] for topic in topics)
        )
        context = (
            []
            if split_conversation
            else recent_context(
                history[:-1], values["contextMaxMessages"], values["contextMaxChars"]
            )
        ) + [user_message]
        prompt_history = (
            model_input(context, data_store().attachment, limits=values) if uses_model else []
        )
        client = model_provider(provider) if uses_model else None
        options = (
            {"web_search": True, "on_web": web_update}
            if web_search and provider == "chatgpt"
            else {}
        )
        if provider == "ollama":
            options["on_progress"] = ollama_update
            options["num_gpu"] = values["ollamaNumGpu"]
            if uses_model and client.supports_home_tools(model):
                with WEB_SEARCH_SETTINGS.lock:
                    web_settings = web_search_preferences(data_store())
                    if web_settings["provider"] == "ollama":
                        web_settings["key"] = WEB_SEARCH_SETTINGS.snapshot()["key"]
                if web_settings["provider"] != "none":
                    if web_settings["region"] == "auto":
                        web_settings["region"] = (
                            "cz-cs" if values["communicationLanguage"] == "cs" else "wt-wt"
                        )
                    options.update(web_search=web_settings, on_web=web_update)

        reference = {}
        if uses_model:
            reference.update(watch_chat_context(values))
            if visual_context:
                reference["visual_context"] = visual_context
            if message_reference:
                reference["selected_message"] = message_reference
            calendar_enabled = bool(values["googleAgendaSources"]["calendarIds"])
            research_enabled = (
                values.get("last30daysEnabled")
                and online_allowed(values)
                and RECENT_RESEARCH.available()
            )
            if research_enabled:
                options["on_web"] = web_update
            if (calendar_enabled or research_enabled) and (
                provider == "chatgpt" or client.supports_home_tools(model)
            ):

                def mcp_update(message):
                    with CHAT_STATE_LOCK:
                        CHAT["message"] = message

                options.update(
                    mcp_tools=McpToolClient(mika_mcp(CHAT_CANCEL, client_clock).rpc),
                    on_mcp=mcp_update,
                )

            if values["localCommandsLLM"]:
                tools = LocalTools(
                    values,
                    data_store().candidate_memories(question),
                    local_event_ids,
                    reminder_scheduler().list(),
                    allow_development_draft=browser_actions,
                )
                if tools.tools:
                    options["local_tools"] = tools
            if topics:
                reference["topics"] = topics
            if (
                not split_conversation
                and values["summaryEnabled"]
                and not values["topicsEnabled"]
                and values["contextMaxMessages"]
                and values["contextMaxChars"]
                and (summary := store.summary(identifier, recent_count=len(context) - 1))
            ):
                reference["summary"] = summary
            if values["memoryEnabled"]:
                memories = memory_context(store.candidate_memories(question), question)
                if memories:
                    reference["memories"] = memories
            if search_saved_memory:
                reference["on_demand_memories"] = memory_context(
                    store.candidate_memories(question, on_demand=True),
                    question,
                    include_recent=False,
                )
            if reference:
                options["reference_context"] = reference
        if location is not None:
            options["location"] = location
        if values["chatTimeoutSeconds"] != 120:
            options["network_timeout"] = values["chatTimeoutSeconds"]
        if uses_model and (provider == "chatgpt" or client.supports_home_tools(model)):
            try:
                home = home_connection_settings(values)
            except ChatGPTError:
                options["home_unavailable"] = True
            else:
                home_entry = HOME_CONNECTION.acquire(home, CHAT_CANCEL)
                if home["enabled"] and not home_entry:
                    options["home_unavailable"] = True
            if home_entry:
                home_client = home_entry["client"]
                options.update(home_client=home_client, home_tools=home_entry["tools"])

                def home_update(message):
                    with CHAT_STATE_LOCK:
                        CHAT["message"] = message

                options["on_home"] = home_update
        profile = profile_from_settings(values)
        if profile:
            options["profile"] = profile
        persona = assistant_from_settings(values)
        if persona:
            options["persona"] = persona
        if client_clock:
            options["client_clock"] = client_clock
        if daily_command:
            text = compose_briefing(
                GOOGLE_CONNECTION,
                briefing_settings,
                client_clock,
                location,
                kind=daily_command,
                markdown=True,
                cancel_event=CHAT_CANCEL,
            )["text"]
            delta(text)
        elif calendar_args is not None:
            with CHAT_STATE_LOCK:
                CHAT["message"] = "Reading Google Calendar…"
            calendar_tools = McpToolClient(mika_mcp(CHAT_CANCEL, client_clock).rpc)
            result = json.loads(
                calendar_tools.execute(
                    {
                        "name": RELATIVE_CALENDAR_TOOL["name"],
                        "arguments": json.dumps(calendar_args),
                    }
                )
            )
            if llm_log:
                periods = result.get("periods", (result,))
                llm_log(
                    "calendar_lookup",
                    {
                        "request": calendar_args,
                        "periods": [
                            {
                                "date": period.get("date"),
                                "end_date": period.get("endDate"),
                                "event_count": len(period.get("events", [])),
                                "unavailable_calendars": period.get("unavailableCalendars"),
                                "failed": bool(period.get("isError")),
                            }
                            for period in periods
                        ],
                    },
                )
            text = calendar_answer(result, values["communicationLanguage"])
            delta(text)
        elif uses_model:
            if llm_log:
                options["on_llm_log"] = llm_log
            text, _usage = client.answer(
                model, prompt_history, delta, cancel_event=CHAT_CANCEL, **options
            )
            if llm_log:
                llm_log("turn_result", {"result": text})
            if isinstance(text, LocalAction):
                action = text
                model_action = True
        reaction = None
        knowledge_events = ("knowledge-change", "memory-save", "memory-forget")
        knowledge_action = action and action.event in knowledge_events
        knowledge_command = None
        if knowledge_action:
            current = store.effective_settings()
            if model_action and (
                not current["localCommandsLLM"]
                or (action.event == "memory-forget" and not current["memoryEnabled"])
            ):
                raise ValueError("The requested local tool is not available.")
            if action.event == "knowledge-change":
                text = ""
                knowledge_command = (action.knowledge, identifier, current["communicationLanguage"])
            else:
                memory_text, forget_id = action.memory_text, action.memory_id
                text = memory_confirmation(action.event, current)
            with CHAT_STATE_LOCK:
                CHAT["response_kind"] = "knowledge-command"
        elif action and action.event == "development-draft":
            current = data_store().effective_settings()
            if not current["localCommandsLLM"] or not development_draft_available(current):
                raise ValueError("The requested local event is no longer available.")
            with CHAT_STATE_LOCK:
                CHAT["response_kind"] = "development-draft"
            wait_browser_action(action, identifier, values["chatTimeoutSeconds"], draft=question)
            text = ""
        elif action:
            current = data_store().effective_settings()
            definition = next(
                (
                    item
                    for item in current["eventReactions"]
                    if item["id"] == action.event_id
                    and item["event"] == action.event
                    and item["enabled"]
                    and (
                        action.event.startswith("reminder-")
                        or not model_action
                        or item.get("modelCallable", item["event"] == "custom")
                    )
                    and (
                        action.event.startswith("reminder-")
                        or item["phrases"][current["communicationLanguage"]]
                    )
                ),
                None,
            )
            if action.event == "reminder-list" and definition is None:
                definition = next(
                    (
                        item
                        for item in current["eventReactions"]
                        if item["event"] == "reminder-created" and item["enabled"]
                    ),
                    None,
                )
            if not definition and not action.event.startswith("reminder-"):
                raise ValueError("The requested local event is no longer available.")
            with CHAT_STATE_LOCK:
                if CHAT_CANCEL.is_set():
                    raise RequestCancelled("The response was interrupted.")
                CHAT["response_kind"] = None if action.event == "reminder-list" else "local-event"
            if action.event == "reminder-created":
                reminder_scheduler().create(
                    action.reminder_text, action.reminder_due_at, notify=False
                )
            elif action.event == "reminder-cancelled":
                reminder_scheduler().delete(action.reminder_id, notify=False)
            elif action.event == "reminder-list":
                pending = [
                    item for item in reminder_scheduler().list() if item["status"] == "pending"
                ]
                text = (
                    "No reminders are scheduled."
                    if not pending
                    else "Scheduled reminders:\n"
                    + "\n".join(f"{item['text']} — {item['dueAt']}" for item in pending)
                )
            else:
                wait_browser_action(action, identifier, values["chatTimeoutSeconds"])
            variants = definition["text"][values["communicationLanguage"]] if definition else []
            reaction_text = format_message(secrets.choice(variants), values) if variants else ""
            if action.event != "reminder-list":
                text = reaction_text
            memory_text, forget_id = action.memory_text, action.memory_id
            if action.event != "reminder-list":
                reaction = {"event": action.event, "id": action.event_id, "text": reaction_text}
        home_failed = False
        outputs = generated_files(text) if uses_model else []
        assistant = {"role": "assistant", "content": text}
        if sources:
            assistant["sources"] = list(sources)
        transient_command = bool(
            action and action.event not in (*knowledge_events, "reminder-list") and not attached
        )
        new_conversation_id = uuid.uuid4().hex if split_conversation and not action else None
        if transient_command:
            history.pop()
        else:
            history.append(assistant)
        with CHAT_STATE_LOCK:
            if CHAT_CANCEL.is_set():
                raise RequestCancelled("The response was interrupted.")
            saved_after = None
            if db_turn and transient_command:
                data_store().discard_command_turn(db_turn)
                saved_after = data_store().messages(
                    identifier, max(200, values["contextMaxMessages"]) + 2
                )
            elif db_turn:
                saved_after = data_store().messages(
                    identifier, max(200, values["contextMaxMessages"]) + 2
                )
                result = store.finish_turn(
                    db_turn,
                    text,
                    sources,
                    outputs=outputs,
                    memory_text=memory_text,
                    forget_memory_id=forget_id,
                    knowledge_command=knowledge_command,
                    new_conversation_id=new_conversation_id,
                    record_exchange=uses_model and not action,
                )
                if knowledge_action:
                    text, changed, generated = result
                    assistant["content"] = text
                    if changed:
                        reaction = {"event": "knowledge-changed", "text": text}
                else:
                    generated = result
                if generated:
                    assistant["attachments"] = generated
                if new_conversation_id:
                    saved_after = [m for m in saved_after if m["turn_id"] == db_turn]
                    history = [user_message, assistant]
                for saved_message in saved_after:
                    if saved_message["turn_id"] == db_turn:
                        saved_message["status"] = "complete"
                        if new_conversation_id:
                            saved_message["conversation_id"] = new_conversation_id
                        if saved_message["role"] == "assistant":
                            saved_message.update(content=text, sources=list(sources))
                            if generated:
                                saved_message["attachments"] = generated
            if new_conversation_id:
                CHAT["automatic_conversation_from"] = identifier
                CHAT["conversation_id"] = identifier = new_conversation_id
                CHAT["summary_updated_at"] = None
            if uses_model and not action:
                CHAT["explicit_conversation_resume"] = False
            CHAT.update(
                phase="done",
                history=history[-max(200, values["contextMaxMessages"]) :],
                text="",
                question="",
                message="Response complete.",
                reaction=reaction,
                ollama_progress=None,
                total_seconds=round(time.perf_counter() - started, 2),
            )
            if saved_after is not None:
                CHAT["saved_messages"] = saved_after
            if (
                uses_model
                and db_turn
                and not transient_command
                and values["summaryEnabled"]
                and not values["topicsEnabled"]
                and background_allowed(values, provider)
            ):
                summary_cancel = AUTO_SUMMARY_CANCEL = threading.Event()
    except Exception as exc:
        if llm_log:
            llm_log(
                "turn_error",
                {"error_type": type(exc).__name__, "error": str(exc)[:1000]},
            )
        message = (
            str(exc)
            if isinstance(exc, (ChatGPTError, StorageError, ValueError))
            else "Could not complete the response. Check your connection and try again."
        )
        if db_turn:
            try:
                data_store().finish_turn(
                    db_turn,
                    CHAT.get("text", ""),
                    sources,
                    "interrupted" if CHAT_CANCEL.is_set() else "error",
                )
            except StorageError as storage_error:
                message = str(storage_error)
        with CHAT_STATE_LOCK:
            CHAT["ollama_progress"] = None
            if CHAT_CANCEL.is_set():
                CHAT.update(
                    phase="cancelled",
                    message="The previous response was interrupted; it was saved as incomplete and is not sent as context.",
                )
            else:
                CHAT.update(
                    phase="error", message=message, local_error_kind=getattr(exc, "kind", "error")
                )
    finally:
        if home_entry is not None:
            HOME_CONNECTION.release(home_entry, failed=home_failed)
        CHAT_LOCK.release()
        if TOPICS is not None and TOPICS.store is data_store():
            TOPICS.wake.set()
    if summary_cancel is not None:
        refresh_conversation_summary(
            store, identifier, db_turn, model, client, summary_cancel, llm_log
        )


def update(**values):
    with STATE_LOCK:
        STATE.update(values)


def validate_wav(data):
    try:
        with wave.open(io.BytesIO(data), "rb") as audio:
            if (
                audio.getnchannels() != 1
                or audio.getsampwidth() != 2
                or audio.getframerate() != 16000
            ):
                raise ValueError("The recording must be mono WAV, 16 kHz, 16-bit PCM.")
            duration = audio.getnframes() / 16000
            pcm = audio.readframes(audio.getnframes())
            if len(pcm) != audio.getnframes() * 2:
                raise ValueError("The recording is incomplete.")
            if not 0.3 <= duration <= 65:
                raise ValueError("Recording duration must be between 0.3 and 65 seconds.")
            return duration
    except (wave.Error, EOFError) as exc:
        raise ValueError("The file is not a valid PCM WAV recording.") from exc


def load_recognition_model(model_name, device, cached_only=False, *, isolated=True):
    """Load under MODEL_LOCK; optional preloading never downloads weights."""
    global MODEL, MODEL_KEY
    if not data_store().effective_settings()["recognitionEnabled"]:
        raise ValueError("Speech recognition is disabled.")
    if resources_active() or RECOGNITION.suspended:
        raise ValueError("Speech recognition is paused to save resources.")
    if MODEL_KEY == (model_name, device) and MODEL is not None:
        return
    if isolated:
        if MODEL_KEY == (model_name, device) and MODEL is RECOGNITION:
            return
        if MODEL is not None and MODEL is not RECOGNITION:
            MODEL.model.unload_model()
            MODEL = None
            MODEL_KEY = None
            gc.collect()
        if RECOGNITION.prepare(model_name, device, cached_only):
            MODEL = RECOGNITION
            MODEL_KEY = (model_name, device)
        return
    from mika.recognition_model import model_path as resolve_model, create_model

    key = (model_name, device)
    if MODEL_KEY == key:
        return
    model_path = resolve_model(model_name, cached_only)
    if model_path is None:
        return
    MODEL = None
    MODEL_KEY = None
    gc.collect()
    MODEL = create_model(model_path, device)
    MODEL_KEY = key


def prepare_recognition(model_name, device):
    """Best-effort preload; the HTTP handler has already acquired MODEL_LOCK."""
    try:
        load_recognition_model(model_name, device, cached_only=True)
    except Exception:
        with STATE_LOCK:
            RECOGNITION_PREPARATION[(model_name, device)] = "error"
    finally:
        MODEL_LOCK.release()


def transcribe(
    data,
    model_name,
    device,
    vad,
    automatic=False,
    quality="strict",
    hints=None,
    language="cs",
    tuning=None,
    context=None,
    diagnostic_id=None,
    reference=None,
    archive_id=None,
    mobile=False,
):
    def progress(**values):
        if not mobile:
            update(**values)

    created_at = datetime.now(timezone.utc).isoformat() if archive_id else None
    started = time.perf_counter()
    online = model_name == ELEVENLABS_MODEL
    if not online:
        MODEL_LOCK.acquire()
    try:
        tuning = tuning if tuning is not None else load_defaults()["speechRecognition"]
        duration = validate_wav(data)
        target_duration = reference["target_seconds"] if reference else duration
        diagnostic_error = None
        if diagnostic_id:
            try:
                RECOGNITION_DIAGNOSTICS.start(
                    diagnostic_id,
                    data,
                    {
                        "model": model_name,
                        "device": device,
                        "vad": vad,
                        "automatic": automatic,
                        "quality": quality,
                        "language": language,
                        "tuning": tuning,
                        "hints": hints,
                        "context": context,
                        "reference": reference,
                    },
                    tuning["diagnosticMaxRecords"],
                )
            except OSError as exc:
                diagnostic_error = str(exc)
        use_context = bool(
            not online
            and automatic
            and tuning["commandContext"]
            and target_duration <= tuning["commandContextMaxSeconds"]
            and context
            and language in ("cs", "en")
        )
        if online:
            if not mobile:
                check_online_recognition()
            load_seconds = 0
            started = time.perf_counter()
            progress(phase="transcribing", message="Transcribing recording with ElevenLabs…")
            raw_text, detected_language = ELEVENLABS.transcribe(data, language)
            if not mobile:
                check_online_recognition()
            parts, quality_warning = [], None
        else:
            if MODEL_KEY != (model_name, device):
                progress(
                    phase="loading",
                    message="Loading model. First use downloads it from Hugging Face; progress is shown in the server window.",
                )
            load_recognition_model(model_name, device)
            load_seconds = time.perf_counter() - started
            progress(phase="transcribing", message="Transcribing recording…")
            started = time.perf_counter()
            segments, info = MODEL.transcribe(
                io.BytesIO(data),
                language=None if language == "auto" else language,
                task="transcribe",
                beam_size=tuning["beamSize"],
                temperature=tuning["temperature"],
                **({"hotwords": hints} if automatic and hints and not use_context else {}),
                **({"initial_prompt": context} if use_context else {}),
                condition_on_previous_text=tuning["conditionOnPreviousText"],
                vad_filter=vad,
                **({"word_timestamps": True} if reference else {}),
                vad_parameters={
                    "threshold": tuning["vadThreshold"],
                    "min_speech_duration_ms": tuning["vadMinSpeechMs"],
                    "min_silence_duration_ms": tuning["vadSilenceMs"],
                    "speech_pad_ms": tuning["vadSpeechPadMs"],
                },
            )
            boundary_ambiguous = False
            if reference:
                segments, boundary_ambiguous = target_segments(segments, target_duration)
            parts, quality_warning = transcription_quality(
                segments, quality, tuning["qualityLevels"]
            )
            if boundary_ambiguous:
                quality_warning = "reference_boundary_overlap"
            raw_text = " ".join(p["text"] for p in parts)
            detected_language = getattr(info, "language", None) or language
        rejected = automatic and quality_warning is not None
        elapsed = time.perf_counter() - started
        result = {
            "model": model_name,
            "device": device,
            "vad": vad,
            "text": "" if rejected else raw_text,
            "segments": parts,
            "raw_text": raw_text,
            "rejected": rejected,
            "quality_warning": quality_warning,
            "quality_level": quality,
            "command_context_applied": use_context,
            "audio_seconds": round(target_duration, 2),
            "load_seconds": round(load_seconds, 2),
            "transcribe_seconds": round(elapsed, 2),
            "rtf": round(elapsed / target_duration, 3),
            "language": detected_language,
            "compute_type": "online" if online else "int8_float16" if device == "cuda" else "int8",
        }
        if reference:
            result["reference_audio"] = reference
            result["input_audio_seconds"] = round(duration, 2)
        if diagnostic_id:
            result["diagnostic_id"] = diagnostic_id
            try:
                if not diagnostic_error:
                    RECOGNITION_DIAGNOSTICS.update(diagnostic_id, phase="done", result=result)
            except OSError as exc:
                diagnostic_error = str(exc)
            if diagnostic_error:
                result["diagnostic_error"] = diagnostic_error
                print("Recognition diagnostics failed: " + diagnostic_error, file=sys.stderr)
        if archive_id and result["text"].strip():
            result["question_archive_id"] = archive_id
            RECOGNITION_DIAGNOSTICS.stage_question(
                archive_id, data, result, created_at, tuning["questionArchiveMaxRecords"]
            )
        if mobile:
            return result["text"]
        update(phase="done", message="Transcription complete.", result=result)
    except Exception as exc:
        # Do not auto-fallback: a CPU result must not be mistaken for a GPU benchmark.
        resource_failure(exc)
        if mobile:
            raise
        message = str(exc)
        if diagnostic_id:
            try:
                RECOGNITION_DIAGNOSTICS.update(diagnostic_id, phase="error", error=message)
            except OSError:
                pass
        if "cublas" in message.lower() or "cudnn" in message.lower():
            message += " | NVIDIA library missing. Run setup.cmd and restart the server."
        update(phase="error", message=message, result=None)
    finally:
        if not online:
            MODEL_LOCK.release()
        JOB_LOCK.release()


def check_online_recognition():
    settings = data_store().effective_settings()
    if RECOGNITION.suspended or not settings["recognitionEnabled"]:
        raise ValueError("Speech recognition is disabled or paused.")
    if settings["model"] != ELEVENLABS_MODEL:
        raise ValueError("ElevenLabs speech recognition is not selected.")


class LocalHTTPServer(ThreadingHTTPServer):
    """Keep a single listener; Windows address reuse can hide an older instance."""

    allow_reuse_address = False

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    def music_stream(self):
        session = self.headers.get("X-Music-Session", "")
        after = self.headers.get("X-Music-After", "0")
        # Validate ownership before committing streaming response headers.
        packet = MUSIC_CAPTURE.snapshot(session, after)
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        self.connection.settimeout(2)
        try:
            while True:
                self.wfile.write((json.dumps(packet, separators=(",", ":")) + "\n").encode())
                self.wfile.flush()
                if packet.get("error"):
                    break
                if packet["frames"]:
                    after = packet["frames"][-1]["sequence"]
                time.sleep(0.04)
                try:
                    packet = MUSIC_CAPTURE.snapshot(session, after)
                except (MusicCaptureError, ValueError) as exc:
                    packet = {"error": str(exc)}
        except (OSError, TimeoutError):
            pass  # A closed or stalled reader releases capture immediately.
        finally:
            MUSIC_CAPTURE.stop(session)

    def log_message(self, fmt, *args):
        """Keep HTTP request logging silent, including sensitive callback URLs."""
        pass

    def local_request(self):
        port = self.server.server_port
        if self.headers.get("Host") not in (f"127.0.0.1:{port}", f"localhost:{port}"):
            self.reply(403, {"error": "This app is only accessible locally."})
            return False
        return True

    def local_mcp_request(self, header, token):
        origin = self.headers.get("Origin")
        if origin and origin not in (
            f"http://127.0.0.1:{self.server.server_port}",
            f"http://localhost:{self.server.server_port}",
        ):
            self.reply(403, {"error": "Request origin is not allowed."})
            return False
        authorization = self.headers.get(header, "").encode()
        if not secrets.compare_digest(authorization, token.encode()):
            self.reply(401, {"error": "A local MCP access token is required."})
            return False
        version = self.headers.get("MCP-Protocol-Version")
        if version is not None and version != PROTOCOL_VERSION:
            self.reply(400, {"error": "Unsupported MCP protocol version."})
            return False
        return True

    def json_body(self, maximum=160_000):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= maximum:
            raise ValueError("Invalid request size.")
        self.connection.settimeout(15)
        body = json.loads(self.rfile.read(size))
        if not isinstance(body, dict):
            raise ValueError("Invalid request.")
        return body

    def redirect(self, location):
        self.send_response(303)
        self.send_header("Location", location)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def reply(self, code, payload, kind="application/json; charset=utf-8", extra_headers=None):
        body = (
            json.dumps(payload, ensure_ascii=False).encode()
            if isinstance(payload, dict)
            else payload
        )
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        for key, value in (extra_headers or {}).items():
            self.send_header(key, str(value))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' blob:; frame-src http://127.0.0.1:4173; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        )
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass  # Playback was cancelled while local synthesis finished.

    def windows_media(self, control=False):
        if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
            self.reply(403, {"error": "Reload the page and try again."})
            return
        try:
            result = (
                WINDOWS_MEDIA.control(self.json_body(1024)) if control else WINDOWS_MEDIA.list()
            )
            self.reply(200, result)
        except MediaSessionError as error:
            self.reply(error.status, {"error": str(error)})
        except ValueError:
            self.reply(400, {"error": "Invalid Windows media command."})

    def windows_pixy(self, control=False):
        if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
            self.reply(403, {"error": "Reload the page and try again."})
            return
        try:
            if control:
                result = WINDOWS_PIXY.control(self.json_body(1024))
            else:
                query = parse_qs(urlparse(self.path).query)
                result = WINDOWS_PIXY.status(mode=query.get("mode") == ["1"])
            self.reply(200, result)
        except PixyControlError as error:
            self.reply(503, {"error": str(error)})
        except ValueError:
            self.reply(400, {"error": "Invalid EMEET PIXY command."})

    def music_library(self, route, refresh=False):
        query = parse_qs(urlparse(self.path).query, keep_blank_values=True)
        if route == "/api/music/library/audio":
            try:
                root = music_root(data_store().effective_settings()["musicDirectory"])
                path = track_path(
                    root, query.get("id", [""])[0], query.get("signature", [""])[0], APP_TOKEN
                )
                audio = path.open("rb")
            except (OSError, ValueError, RuntimeError):
                self.reply(404, {"error": "The requested music file is unavailable."})
                return
            with audio:
                self.music_file(audio)
            return
        if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
            self.reply(403, {"error": "Reload the page and try again."})
            return
        try:
            store = data_store()
            root = music_root(store.effective_settings()["musicDirectory"])
            directory = query.get("folder", [""])[0]
            if route == "/api/music/library/folders":
                self.reply(
                    200, {"name": root.name or root.anchor, "folders": folders(root, directory)}
                )
            elif route == "/api/music/library/tracks":
                self.reply(200, {"tracks": tracks(root, directory, APP_TOKEN)})
            elif route == "/api/music/library/index":
                if refresh and self.json_body(1024) != {}:
                    raise MusicLibraryError("Invalid music index request.")
                self.reply(200, music_index(store.directory).status(root, refresh=refresh))
            elif route == "/api/music/library/search":
                index = music_index(store.directory)
                state = index.status(root)
                self.reply(
                    200,
                    {
                        "name": root.name or root.anchor,
                        "folders": index.search(root, query.get("search", [""])[0][:512]),
                        "index": state,
                    },
                )
            elif route == "/api/music/library/artist":
                name = query.get("name", [""])[0].strip()
                if not name or len(name) > 160:
                    raise MusicLibraryError("Enter an artist name.")
                index = music_index(store.directory)
                state = index.status(root)
                self.reply(200, {"index": state, **index.pick_artist(root, name, APP_TOKEN)})
            elif route == "/api/music/library/metadata":
                folder, files = metadata_request(root, self.json_body(262144))
                index = music_index(store.directory)
                state = index.status(root)
                self.reply(200, {"metadata": index.metadata(root, folder, files), "index": state})
        except MusicLibraryError as error:
            self.reply(400, {"error": str(error)})
        except (OSError, sqlite3.Error, ValueError, RuntimeError):
            self.reply(400, {"error": "The music directory could not be read."})

    def music_file(self, audio):
        size = os.fstat(audio.fileno()).st_size
        range_header = self.headers.get("Range")
        try:
            start, end = byte_range(range_header, size)
        except ValueError:
            self.reply(416, b"", extra_headers={"Content-Range": f"bytes */{size}"})
            return
        self.send_response(206 if range_header else 200)
        self.send_header("Accept-Ranges", "bytes")
        if range_header:
            self.send_header("Content-Range", f"bytes {start}-{end - 1}/{size}")
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(end - start))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        try:
            audio.seek(start)
            remaining = end - start
            while remaining and (chunk := audio.read(min(remaining, 64 * 1024))):
                self.wfile.write(chunk)
                remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass  # Seeking or switching tracks cancels the previous media request.

    def mobile_attachment(self, user_id):
        query = parse_qs(urlparse(self.path).query)
        attachment = mobile_gateway().note_attachment(user_id, query.get("id", [""])[0])
        if not isinstance(attachment, dict) or not isinstance(attachment.get("data"), str):
            self.reply(404, {"error": "Attachment not found."})
            return
        self.reply(200, {"attachment": attachment})

    def do_GET(self):
        route = urlparse(self.path).path
        if route.startswith("/api/mobile/"):
            if route == "/api/mobile/pairing":
                if not self.local_request():
                    return
                if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                    self.reply(403, {"error": "Reload the page and try again."})
                    return
                query = parse_qs(urlparse(self.path).query)
                service = mobile_tls_service(self.server.server_port)
                address = query.get("address", [""])[0]
                try:
                    vpn = query.get("vpn", [None])[0]
                    listener = service.start(address, vpn) if address else service.status()
                except (OSError, ValueError) as error:
                    self.reply(400, {"error": str(error), **service.status()})
                    return
                response = {
                    "serverId": mobile_gateway().server_id(),
                    "addresses": listener.get("addresses", []),
                    "listener": listener,
                    "music": MOBILE_MUSIC_ALLOWED.is_set(),
                    "devices": mobile_gateway().devices("default"),
                }
                if address and listener.get("running"):
                    pairing = mobile_gateway().create_pairing()
                    response.update(pairing)
                    response["qr"] = {
                        "v": 1,
                        "url": listener["url"],
                        "vpn": listener.get("vpn", ""),
                        "fingerprint": listener["fingerprint"],
                        "code": pairing["code"],
                        "expiresAt": pairing["expiresAt"],
                    }
                    try:
                        import segno

                        response["qrImage"] = segno.make(
                            json.dumps(response["qr"], separators=(",", ":")), micro=False
                        ).png_data_uri(scale=5)
                    except (ImportError, ValueError):
                        self.reply(503, {"error": "The local QR code encoder is unavailable."})
                        return
                self.reply(200, response)
                return
            if route in ("/api/mobile/inbox", "/api/mobile/watch"):
                if not self.local_request():
                    return
                if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                    self.reply(403, {"error": "Reload the page and try again."})
                    return
                if route == "/api/mobile/watch":
                    self.reply(200, {"days": mobile_gateway().watch_days()})
                    return
                if "id" in parse_qs(urlparse(self.path).query, keep_blank_values=True):
                    self.mobile_attachment("default")
                    return
                self.reply(
                    200,
                    {
                        "notes": mobile_gateway().inbox("default", "note"),
                    },
                )
                return
            authorization = self.headers.get("Authorization", "")
            token = authorization[7:] if authorization.startswith("Bearer ") else ""
            device = mobile_gateway().authenticate(token)
            if device is None:
                self.reply(401, {"error": "A valid mobile pairing token is required."})
                return
            if route == "/api/mobile/voice":
                store = data_store()
                self.reply(200, mobile_voice(store.effective_settings(), store=store))
                return
            if route == "/api/mobile/chat":
                turn_id = parse_qs(urlparse(self.path).query).get("turnId", [""])[0]
                if not re.fullmatch(r"[a-f0-9]{32}", turn_id):
                    self.reply(400, {"error": "Invalid mobile turn ID."})
                    return
                self.reply(200, mobile_chat_status(turn_id))
                return
            if route == "/api/mobile/scene":
                store = data_store()
                settings = store.effective_settings()
                avatar = mobile_avatar(store, settings)
                query = parse_qs(urlparse(self.path).query)
                result = {} if query.get("version") == [avatar["version"]] else {"avatar": avatar}
                if "voice" in query:
                    voice = mobile_voice(settings, store=store)
                    if query["voice"] != [voice["version"]]:
                        result["voice"] = voice
                self.reply(200, result)
                return
            if route == "/api/mobile/avatar":
                identifier = parse_qs(urlparse(self.path).query).get("id", [""])[0]
                try:
                    self.reply(200, mobile_asset(data_store(), identifier), "model/gltf-binary")
                except ValueError as error:
                    self.reply(404, {"error": str(error)})
                except (OSError, StorageError):
                    self.reply(500, {"error": "Could not read the avatar asset."})
                return
            if route == "/api/mobile/rhythm":
                if not MOBILE_MUSIC_ALLOWED.is_set():
                    self.reply(
                        403, {"error": "Enable rhythm sharing in Android phone settings on the PC."}
                    )
                    return
                try:
                    frame = PHONE_RHYTHM.read()
                    self.reply(200, {"frame": frame} if frame else MUSIC_CAPTURE.mobile_features())
                except (OSError, MusicCaptureError) as error:
                    self.reply(503, {"error": str(error)})
                return
            if route == "/api/mobile/attachment":
                self.mobile_attachment(device["user_id"])
                return
            if route == "/api/mobile/snapshot":
                if parse_qs(urlparse(self.path).query).get("identity") == ["1"]:
                    self.reply(
                        200, {"serverId": mobile_gateway().server_id(), "userId": device["user_id"]}
                    )
                    return
                self.reply(200, mobile_snapshot(device["user_id"]))
            elif route == "/api/mobile/devices":
                self.reply(200, {"devices": mobile_gateway().devices(device["user_id"])})
            else:
                self.reply(404, {"error": "Mobile endpoint not found."})
            return
        if not self.local_request():
            return
        if route == "/api/visual/world":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            self.reply(200, {"available": WORLD_MAP.available() and online_access_allowed()})
            return
        if route == "/api/music/windows-media":
            self.windows_media()
            return
        if route == "/api/camera/pixy":
            self.windows_pixy()
            return
        if route in (
            "/api/music/library/folders",
            "/api/music/library/search",
            "/api/music/library/index",
            "/api/music/library/artist",
            "/api/music/library/tracks",
            "/api/music/library/audio",
        ):
            self.music_library(route)
            return
        if route == "/api/jarvis/satellites":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                catalog = SATELLITE_CATALOG.read()
            except (OSError, SatelliteCatalogUnavailable):
                self.reply(503, {"error": "The satellite catalog is unavailable."})
            else:
                self.reply(200, catalog, extra_headers={"Content-Encoding": "gzip"})
            return
        if route == "/api/chat/knowledge":
            self.knowledge_request()
            return
        if route in ("/api/vocal-library/audio", "/api/vocal-reactions/audio"):
            if not data_store().boolean_setting("speechEnabled"):
                self.reply(409, {"error": SPEECH_DISABLED})
                return
        if route == "/mcp":
            if self.local_mcp_request("Authorization", f"Bearer {APP_TOKEN}"):
                self.reply(405, b"", extra_headers={"Allow": "POST"})
            return
        if route in ("/api/codex-limits/events", "/api/elevenlabs-limits/events"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            waiting = parse_qs(urlparse(self.path).query).get("wait") == ["1"]
            monitor = (
                codex_limit_monitor()
                if route.startswith("/api/codex-")
                else elevenlabs_limit_monitor()
            )
            self.reply(200, monitor.snapshot(wait=25 if waiting else 0))
            return
        if route == "/api/development-tasks":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            self.reply(200, DEVELOPMENT_TASKS.snapshot())
            return
        if route == "/api/recognition/reference":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                query = parse_qs(urlparse(self.path).query)
                reference = RECOGNITION_REFERENCES.load(
                    query.get("microphone", [""])[0],
                    query.get("language", [""])[0],
                    data_store().recognition_settings(),
                )
                self.reply(200, {"reference": reference})
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not load the saved recognition reference."})
            return
        if route == "/api/resources":
            self.reply(200, resource_status())
            return
        if route in ("/api/chat/topics", "/api/chat/messages", "/api/chat/topics/status"):
            try:
                query = parse_qs(urlparse(self.path).query)
                if route.endswith("/status"):
                    result = topic_organizer().status()
                elif route.endswith("/topics"):
                    result = {
                        "topics": data_store().list_topics(
                            query.get("q", [""])[0], int(query.get("offset", ["0"])[0])
                        ),
                        "status": topic_organizer().status(),
                    }
                else:
                    result = data_store().browse_messages(
                        before=int(query["before"][0]) if "before" in query else None,
                        topic=query.get("topic", [None])[0],
                        conversation=query.get("conversation", [None])[0],
                        query=query.get("q", [""])[0],
                    )
                self.reply(200, result)
            except (ValueError, StorageError) as exc:
                self.reply(400, {"error": str(exc)})
            return
        if route == "/api/notifications":
            try:
                query = parse_qs(urlparse(self.path).query)
                before = int(query["before"][0]) if "before" in query else None
                result = reminder_scheduler().notifications.browse(before)
                self.reply(200, {**result, "csrf": APP_TOKEN})
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except OSError:
                self.reply(500, {"error": "Could not load notifications."})
            return
        if route == "/api/reminders":
            try:
                scheduler = reminder_scheduler()
                self.reply(
                    200,
                    {
                        "items": scheduler.list(),
                        "schedules": scheduler.schedules.list(),
                        "csrf": APP_TOKEN,
                    },
                )
            except (OSError, ValueError):
                self.reply(500, {"error": "Could not load reminders."})
            return
        if route == "/api/reminders/events":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            scheduler = reminder_scheduler()
            waiting = parse_qs(urlparse(self.path).query).get("wait") == ["1"]
            self.reply(200, wait_reminder_events(scheduler, 25 if waiting else 0))
            return
        if route == "/api/chat/memory":
            try:
                query = parse_qs(urlparse(self.path).query)
                identifier = query.get("id", [data_store().active()])[0]
                summary = data_store().summary(identifier)
                sources = summary["message_ids"][:100] if summary else []
                with data_store().lock, data_store().connection() as db:
                    messages = (
                        [
                            dict(r)
                            for r in db.execute(
                                "SELECT id,role,content,created_at FROM messages WHERE deleted_at IS NULL AND id IN ("
                                + ",".join("?" for _ in sources)
                                + ") ORDER BY id",
                                sources,
                            )
                        ]
                        if sources
                        else []
                    )
                result = {
                    "conversation_id": identifier,
                    "summary": summary,
                    "sources": messages,
                    "sources_truncated": bool(summary and len(summary["message_ids"]) > 100),
                }
                if query.get("summary_only") != ["1"]:
                    result.update(
                        data_store().browse_memories(
                            query.get("q", [""])[0], int(query.get("memory_offset", ["0"])[0])
                        )
                    )
                self.reply(200, result)
            except (ValueError, StorageError) as exc:
                self.reply(400, {"error": str(exc)})
            return
        if route in ("/api/music/sources", "/api/music/frame", "/api/music/stream"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                if route.endswith("/stream"):
                    self.music_stream()
                    return
                result = (
                    MUSIC_CAPTURE.sources()
                    if route.endswith("/sources")
                    else MUSIC_CAPTURE.snapshot(
                        self.headers.get("X-Music-Session", ""), self.headers.get("X-Music-After")
                    )
                )
                self.reply(200, result)
            except (MusicCaptureError, ValueError) as exc:
                self.reply(400, {"error": str(exc)})
            except Exception:
                self.reply(
                    500,
                    {"error": "Native music capture failed. Stop and start the analysis again."},
                )
            return
        if route == "/api/last30days":
            try:
                self.reply(200, RECENT_RESEARCH.status())
            except (ChatGPTError, OSError, ValueError):
                self.reply(400, {"error": "Could not open the Last30days connection."})
            return
        if route == "/api/ollama/web-search":
            try:
                with WEB_SEARCH_SETTINGS.lock:
                    self.reply(200, web_search_status(data_store()))
            except (ChatGPTError, OSError, StorageError, ValueError):
                self.reply(400, {"error": "Could not open the Ollama web search settings."})
            return
        if route == "/api/daily-briefing":
            try:
                selection = briefing_selection(GOOGLE_CONNECTION, data_store().effective_settings())
                self.reply(
                    200,
                    {
                        "commands": briefing_resources()["commands"],
                        "calendar": bool(selection.get("calendarIds")),
                        "tasks": bool(selection.get("taskListIds")),
                    },
                )
            except (OSError, StorageError, ValueError):
                self.reply(500, {"error": "Could not load daily briefing settings."})
            return
        if route == "/api/google-agenda":
            try:
                self.reply(
                    200,
                    {
                        **GOOGLE_CONNECTION.status(),
                        "csrf": APP_TOKEN,
                        "syncSeconds": data_store().effective_settings()[
                            "googleCalendarSyncSeconds"
                        ],
                    },
                )
            except (ChatGPTError, OSError, StorageError, ValueError):
                self.reply(400, {"error": "Could not open the Google connection."})
            return
        if route == "/api/home-assistant":
            try:
                self.reply(200, {**HOME_SETTINGS.public_status(), "csrf": APP_TOKEN})
            except ChatGPTError as exc:
                self.reply(400, {"error": str(exc)})
            return
        if route in ("/api/animations", "/api/animations/file"):
            try:
                library = AnimationLibrary(data_store())
                if route == "/api/animations":
                    self.reply(200, library.catalog())
                else:
                    identifier = parse_qs(urlparse(self.path).query).get("id", [""])[0]
                    self.reply(200, library.read(identifier), "model/gltf-binary")
            except ValueError as exc:
                self.reply(404, {"error": str(exc)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not load animation library."})
            return
        if route in ("/api/ground", "/api/ground/model"):
            try:
                library = GroundLibrary(data_store())
                if route == "/api/ground":
                    self.reply(200, library.catalog())
                else:
                    identifier = parse_qs(urlparse(self.path).query).get("id", [""])[0]
                    self.reply(200, library.read(identifier), "model/gltf-binary")
            except ValueError as exc:
                self.reply(404, {"error": str(exc)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not load custom pedestals."})
            return
        if route in ("/api/display/images", "/api/display/image"):
            try:
                library = DisplayImages(data_store())
                if route.endswith("/images"):
                    self.reply(200, library.catalog())
                else:
                    identifier = parse_qs(urlparse(self.path).query).get("id", [""])[0]
                    data, mime = library.read(identifier)
                    self.reply(200, data, mime)
            except ValueError as exc:
                self.reply(404, {"error": str(exc)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not load background images."})
            return
        if route in ("/api/avatars", "/api/avatars/model", "/api/avatars/thumbnail"):
            try:
                library = AvatarLibrary(data_store())
                query = parse_qs(urlparse(self.path).query)
                if route == "/api/avatars" and query.get("selection") == ["1"]:
                    self.reply(200, library.selection())
                elif route == "/api/avatars":
                    self.reply(200, {**library.catalog(), "csrf": APP_TOKEN})
                elif route == "/api/avatars/thumbnail":
                    thumbnail = library.thumbnail(query.get("id", [""])[0])
                    if thumbnail:
                        self.reply(200, *thumbnail)
                    else:
                        self.reply(204, b"", "application/octet-stream")
                else:
                    identifier = query.get("id", [""])[0]
                    self.reply(200, library.read(identifier), "model/gltf-binary")
            except ValueError as exc:
                self.reply(404, {"error": str(exc)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not load avatar library."})
            return
        if route in ("/api/vocal-library", "/api/vocal-library/audio"):
            try:
                library = VocalLibrary(ROOT)
                query = parse_qs(urlparse(self.path).query)
                voice = query.get("voice", [""])[0]
                if route.endswith("/audio"):
                    data, duration = library.read(query.get("id", [""])[0])
                    self.reply(200, data, "audio/wav", {"X-Audio-Seconds": str(duration)})
                else:
                    model = query.get("model", [""])[0]
                    catalog = library.catalog(voice, model=model)
                    self.reply(
                        200,
                        {
                            **catalog,
                            "csrf": APP_TOKEN,
                            "generationError": generation_error(ELEVENLABS, voice, model),
                            "generationModel": reaction_model(model),
                        },
                    )
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except OSError:
                self.reply(500, {"error": "Could not load the vocal reaction library."})
            return
        if route == "/api/components":
            try:
                refresh = parse_qs(urlparse(self.path).query).get("refresh", [""])[0] == "1"
                self.reply(200, component_manager().catalog(refresh=refresh))
            except (OSError, ValueError, KeyError) as error:
                self.reply(500, {"error": "Could not inspect optional components: " + str(error)})
            return
        if route == "/api/settings":
            try:
                self.reply(
                    200,
                    {
                        **data_store().public_settings(),
                        "csrf": APP_TOKEN,
                        "warning": data_store().warning,
                    },
                )
            except (StorageError, OSError) as exc:
                self.reply(
                    500,
                    {
                        "error": str(exc)
                        if isinstance(exc, StorageError)
                        else "Storage unavailable."
                    },
                )
            return
        if route == "/api/settings/translation":
            self.reply(200, message_translation().status())
            return
        if route == "/api/app":
            try:
                connection = auth().public_status()
                self.reply(
                    200,
                    {"csrf": APP_TOKEN, "auth": connection, "memory_commands": memory_phrases()},
                )
            except ChatGPTError as exc:
                self.reply(
                    200,
                    {
                        "csrf": APP_TOKEN,
                        "memory_commands": memory_phrases(),
                        "auth": {"connected": False, "accounts": [], "message": str(exc)},
                    },
                )
        elif route == "/api/speech/library":
            self.reply(200, SPEECH.library.catalog())
        elif route == "/api/speech/cache":
            self.reply(200, SPEECH.cache.catalog())
        elif route == "/api/speech/voices":
            self.reply(200, {"voices": SPEECH.cache.catalog()["voices"]})
        elif route in ("/api/vocal-reactions", "/api/vocal-reactions/audio"):
            try:
                query = parse_qs(urlparse(self.path).query)
                voice = query.get("voice", [""])[0]
                library = VocalReactions(ROOT)
                if route.endswith("/audio"):
                    data, duration = library.read(query.get("id", [""])[0])
                    self.reply(200, data, "audio/wav", {"X-Audio-Seconds": str(duration)})
                else:
                    self.reply(200, library.catalog(voice))
            except ValueError as error:
                self.reply(404, {"error": str(error)})
            except OSError:
                self.reply(500, {"error": "Could not read the saved vocal reactions."})
        elif route == "/api/chat/updates":
            revision = parse_qs(urlparse(self.path).query).get("revision", [""])[0]
            self.reply(200, wait_chat_updates(revision))
        elif route == "/api/chat/status":
            ensure_chat()
            with CHAT_STATE_LOCK:
                snapshot = dict(CHAT)
            self.reply(200, snapshot)
        elif route == "/api/chat/conversations":
            ensure_chat()
            self.reply(
                200,
                {
                    "conversations": data_store().list_conversations(),
                    "active": CHAT["conversation_id"],
                    "warning": data_store().warning,
                },
            )
        elif route == "/api/chat/attachment":
            try:
                query = parse_qs(urlparse(self.path).query)
                item = data_store().attachment(query.get("id", [""])[0])
                self.reply(
                    200,
                    item["data"],
                    "application/octet-stream",
                    {
                        "Content-Disposition": "attachment; filename=attachment; filename*=UTF-8''"
                        + quote(item["name"])
                    },
                )
            except (ValueError, StorageError) as exc:
                self.reply(404, {"error": str(exc)})
        elif route == "/api/chat/export":
            try:
                query = parse_qs(urlparse(self.path).query)
                format = query.get("format", ["json"])[0]
                name, content = data_store().export(query.get("id", [""])[0], format)
                self.reply(
                    200,
                    content,
                    "application/json; charset=utf-8"
                    if format == "json"
                    else "text/markdown; charset=utf-8",
                    {"Content-Disposition": 'attachment; filename="' + name + '"'},
                )
            except (ValueError, StorageError):
                self.reply(400, {"error": "Could not export conversation."})
        elif route == "/api/chat/models":
            try:
                if not data_store().effective_settings()["llmEnabled"]:
                    raise ValueError(LLM_DISABLED)
                provider = parse_qs(urlparse(self.path).query).get("provider", ["chatgpt"])[0]
                self.reply(200, {"models": model_provider(provider).models()})
            except (ChatGPTError, ValueError) as exc:
                self.reply(400, {"error": str(exc)})
            except Exception:
                self.reply(502, {"error": "Could not load model list."})
        elif route == "/auth/launch":
            try:
                ticket = parse_qs(urlparse(self.path).query).get("ticket", [""])[0]
                self.redirect(auth().launch(ticket))
            except ChatGPTError as exc:
                self.reply(400, str(exc).encode(), "text/plain; charset=utf-8")
        elif route == "/auth/callback":
            try:
                auth().callback(parse_qs(urlparse(self.path).query))
                reset_chat()
            except Exception as exc:
                if AUTH is not None:
                    AUTH.message = (
                        str(exc)
                        if isinstance(exc, ChatGPTError)
                        else "Could not complete sign-in. Try again."
                    )
            self.redirect("/?auth=returned")
        elif route == "/conversation":
            query = urlparse(self.path).query
            self.redirect("/" + ("?" + query if query else ""))
        elif route == "/api/recognition/status":
            query = parse_qs(urlparse(self.path).query)
            key = (query.get("model", [""])[0], query.get("device", [""])[0])
            if key[0] == ELEVENLABS_MODEL:
                settings = data_store().effective_settings()
                phase = "disabled"
                if settings["recognitionEnabled"] and settings["model"] == ELEVENLABS_MODEL:
                    try:
                        phase = "ready" if ELEVENLABS.configured() else "unavailable"
                    except ValueError:
                        phase = "error"
                    if RECOGNITION.suspended:
                        phase = "paused"
                self.reply(200, {"phase": phase})
                return
            if key[0] not in MODELS or key[1] not in ("cpu", "cuda"):
                self.reply(400, {"error": "Unknown recognition model or device."})
                return
            with STATE_LOCK:
                failed = RECOGNITION_PREPARATION.get(key) == "error"
            if not data_store().effective_settings()["recognitionEnabled"]:
                phase = "disabled"
            elif RECOGNITION.suspended:
                phase = "paused"
            elif MODEL is not None and MODEL_KEY == key:
                phase = "ready"
            elif MODEL_LOCK.locked():
                phase = "loading"
            elif failed:
                phase = "error"
            else:
                phase = "unavailable"
            self.reply(200, {"phase": phase})
        elif route == "/api/status":
            with STATE_LOCK:
                state = dict(STATE)
            self.reply(200, state)
        elif re.fullmatch(r"/(?:README|FUTURE_WORK|docs/[a-zA-Z0-9_-]+)(?:\.cs)?\.md", route):
            try:
                self.reply(200, (ROOT / route[1:]).read_bytes(), "text/markdown; charset=utf-8")
            except OSError:
                self.reply(404, {"error": "Help could not be loaded."})
        elif route in (
            "/vendor/vad/ort.wasm.min.mjs",
            "/vendor/vad/ort-wasm-simd-threaded.mjs",
            "/vendor/vad/ort-wasm-simd-threaded.wasm",
            "/vendor/vad/silero_vad_v5.onnx",
        ):
            name = Path(route).name
            package = "@ricky0123/vad-web" if name.endswith(".onnx") else "onnxruntime-web"
            kind = {
                ".mjs": "text/javascript; charset=utf-8",
                ".wasm": "application/wasm",
                ".onnx": "application/octet-stream",
            }[Path(name).suffix]
            try:
                content = (ROOT / "node_modules" / package / "dist" / name).read_bytes()
            except OSError:
                self.reply(404, {"error": "Speech detection is unavailable. Run npm ci."})
                return
            self.reply(200, content, kind)
        elif route in (
            "/vendor/camera/camera.worker.js",
            "/vendor/camera/wasm/vision_wasm_internal.js",
            "/vendor/camera/wasm/vision_wasm_internal.wasm",
            "/vendor/camera/wasm/vision_wasm_module_internal.js",
            "/vendor/camera/wasm/vision_wasm_module_internal.wasm",
            "/vendor/camera/person.tflite",
            "/vendor/camera/face.tflite",
        ):
            kind = {
                ".js": "text/javascript; charset=utf-8",
                ".wasm": "application/wasm",
                ".tflite": "application/octet-stream",
            }[Path(route).suffix]
            try:
                self.reply(200, (ROOT / "web" / route[1:]).read_bytes(), kind)
            except OSError:
                self.reply(
                    404, {"error": "Camera detection is unavailable. Run npm run setup:camera."}
                )
        elif route == "/vendor/phosphor/light/Phosphor-Light.woff2":
            self.reply(200, (ROOT / "web" / route[1:]).read_bytes(), "font/woff2")
        elif route == "/breakpoints.mjs":
            content = f"export const BREAKPOINTS = Object.freeze({json.dumps(BREAKPOINTS)});\n"
            self.reply(200, content.encode(), "text/javascript; charset=utf-8")
        elif route in (
            "/codex-limits.mjs",
            "/elevenlabs-limits.mjs",
            "/development-tasks.mjs",
            "/confirm-deletion.mjs",
            "/library-order.mjs",
            "/camera-presence.mjs",
            "/camera-stream.mjs",
            "/camera-pixy.mjs",
            "/camera-photo.mjs",
            "/dictation.mjs",
            "/work-popup.mjs",
            "/camera-state.mjs",
            "/avatar-clicks.mjs",
            "/reactions.mjs",
            "/reaction-runner.mjs",
            "/states.mjs",
            "/state-runtime.mjs",
            "/music-ui.mjs",
            "/music-player.mjs",
            "/music-folders.mjs",
            "/music-queue.mjs",
            "/music-effects.mjs",
            "/windows-media.mjs",
            "/music-input.mjs",
            "/music-analysis.mjs",
            "/music-native.mjs",
            "/music-sources.mjs",
            "/music-tempo.mjs",
            "/music-periodicity.mjs",
            "/music-continuous-tempo.mjs",
            "/music-timing.mjs",
            "/avatar-commands.mjs",
            "/visual-workspace.mjs",
            "/knowledge-map.mjs",
            "/world-map.mjs",
            "/astronomy-workspace.mjs",
        ):
            self.reply(
                200, (ROOT / "web" / route[1:]).read_bytes(), "text/javascript; charset=utf-8"
            )
        elif route == "/assets/states/catalog.json":
            self.reply(200, {"states": bundled_states()})
        elif any(route.startswith("/assets/" + kind + "/") for kind in KINDS):
            kind = route.split("/")[2]
            try:
                items = asset_catalog(kind)
                if route == "/assets/" + kind + "/catalog.json":
                    self.reply(
                        200,
                        {
                            kind: [
                                {
                                    key: value
                                    for key, value in item.items()
                                    if key not in ("builtin", "url")
                                }
                                for item in items
                            ]
                        },
                    )
                else:
                    item = next((item for item in items if item["url"] == route), None)
                    if item is None:
                        self.reply(404, {"error": "Not found"})
                    else:
                        path = asset_path(kind, item["file"])
                        self.reply(200, path.read_bytes(), KINDS[kind][path.suffix.lower()])
            except (OSError, ValueError):
                self.reply(404, {"error": "Bundled asset is unavailable."})
        elif route in (
            "/assets/favicon/favicon-avatar.ico",
            "/assets/favicon/favicon-avatar.png",
            "/assets/favicon/favicon-jarvis.ico",
            "/assets/favicon/favicon-jarvis.png",
        ):
            content_type = "image/png" if route.endswith(".png") else "image/vnd.microsoft.icon"
            self.reply(200, (ROOT / "web" / route[1:]).read_bytes(), content_type)
        elif route.startswith("/assets/frames/"):
            root = (ROOT / "web/assets/frames").resolve()
            path = (ROOT / "web" / route.lstrip("/")).resolve()
            if (
                not path.is_relative_to(root)
                or not path.is_file()
                or not (path.suffix.lower() == ".png" or path == root / "catalog.json")
            ):
                self.reply(404, {"error": "Not found"})
            else:
                kind = (
                    "image/png"
                    if path.suffix.lower() == ".png"
                    else "application/json; charset=utf-8"
                )
                self.reply(200, path.read_bytes(), kind)
        elif route.startswith("/assets/avatars/"):
            if route == "/assets/avatars/catalog.json":
                self.reply(
                    200,
                    (ROOT / "web/assets/avatars/catalog.json").read_bytes(),
                    "application/json; charset=utf-8",
                )
            else:
                item = next((item for item in bundled_avatars() if item["url"] == route), None)
                if item is None:
                    self.reply(404, {"error": "Not found"})
                else:
                    self.reply(
                        200,
                        (ROOT / "web/assets/avatars" / item["file"]).read_bytes(),
                        "model/gltf-binary",
                    )
        elif route in (
            "/",
            "/app.js",
            "/chat.js",
            "/conversation-vocals.js",
            "/elevenlabs.js",
            "/gemini.js",
            "/speech.js",
            "/voice-readiness.js",
            "/vocal-library.js",
            "/speech-stream.js",
            "/remarks.js",
            "/quest-link.js",
            "/quest-ice.js",
            "/quest-desktop.js",
            "/mobile-desktop.js",
            "/quest-output.js",
            "/quest-stream.js",
            "/music-clock.js",
            "/remarks-scheduler.js",
            "/voice-library.js",
            "/speech-chunks.js",
            "/listen.js",
            "/speech-detector.js",
            "/message-format.js",
            "/message-translation.js",
            "/microphone-indicator.js",
            "/voice-routing.js",
            "/styles/style.css",
            "/styles/theme.css",
            "/theme.js",
            "/recorder.js",
            "/lip-sync.js",
            "/vendor/avatar.bundle.js",
            "/vendor/markdown.bundle.js",
            "/vendor/phosphor/light/style.css",
            "/settings.html",
            "/settings.js",
            "/resources.js",
            "/components.js",
            "/styles/components.css",
            "/styles/desktop.css",
            "/desktop.js",
            "/dialogs.js",
            "/display.js",
            "/jarvis-astronomy.js",
            "/jarvis-map-labels.js",
            "/jarvis-satellites.js",
            "/jarvis-scene.js",
            "/jarvis-webgl.js",
            "/jarvis.js",
            "/jarvis-assistant.js",
            "/assets/jarvis/bright-stars.json",
            "/assets/jarvis/earth-borders.json",
            "/assets/jarvis/earth-capitals.json",
            "/assets/jarvis/earth-coastlines-detail.json",
            "/assets/jarvis/earth-coastlines.json",
            "/assets/jarvis/earth-countries.json",
            "/assets/jarvis/earth-magnetic-field.json",
            "/vendor/astronomy.browser.min.js",
            "/vendor/satellite.min.js",
            "/i18n.js",
            "/locales/en.json",
            "/locales/cs.json",
            "/conversation.js",
            "/google-agenda.js",
            "/daily-briefing.js",
            "/home-assistant.js",
            "/help.js",
            "/expressions.js",
            "/emoji-editor.js",
            "/location.js",
            "/boot.js",
            "/library.js",
            "/topics.js",
            "/knowledge.js",
            "/memory.js",
            "/reminders.js",
            "/notifications.js",
            "/time.js",
            "/attachments.js",
            "/weather.js",
        ):
            name = "index.html" if route == "/" else route[1:]
            kind = {
                "html": "text/html",
                "js": "text/javascript",
                "css": "text/css",
                "json": "application/json",
            }[name.rsplit(".", 1)[1]]
            content = (ROOT / "web" / name).read_bytes()
            if name.startswith("styles/"):
                # Expand breakpoint names only in media query conditions.
                content = re.sub(
                    rb"(?m)^[ \t]*@media\b[^{]*",
                    lambda query: re.sub(
                        rb"--breakpoint-([a-z][a-z0-9-]*)\b",
                        lambda token: f"{BREAKPOINTS[token[1].decode()]}px".encode(),
                        query[0],
                    ),
                    content,
                )
            self.reply(200, content, kind + "; charset=utf-8")
        else:
            self.reply(404, {"error": "Not found"})

    def knowledge_request(self, *, change=False):
        if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
            self.reply(403, {"error": "Reload the page and try again."})
            return
        try:
            store = data_store()
            if change:
                result = store.change_knowledge(self.json_body(32768))
                store.backup_safe()
            else:
                query = parse_qs(urlparse(self.path).query)
                kind = query.get("kind", [""])[0]
                identifier = query.get("id", [""])[0]
                offset = int(query.get("offset", ["0"])[0])
                if "message" in query:
                    result = {"source": store.knowledge_source(query["message"][0])}
                elif identifier:
                    result = store.knowledge_detail(kind, identifier, offset)
                elif kind:
                    result = store.browse_knowledge(kind, query.get("query", [""])[0], offset)
                elif query.get("map") == ["1"]:
                    result = {"branches": store.knowledge_map()}
                elif query.get("overview") == ["1"]:
                    result = {"counts": store.knowledge_counts()}
                else:
                    result = {"pins": store.knowledge_pins()}
            self.reply(200, result)
        except ValueError as exc:
            self.reply(400, {"error": str(exc)})
        except StorageError as exc:
            self.reply(500, {"error": str(exc)})

    def do_POST(self):
        self._handle_post(urlparse(self.path).path)

    def _handle_post(self, route, *, mobile_chat=None):
        if route.startswith("/api/mobile/"):
            try:
                if route == "/api/mobile/music":
                    if not self.local_request():
                        return
                    if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                        self.reply(403, {"error": "Reload the page and try again."})
                        return
                    enabled = self.json_body(512).get("enabled")
                    if type(enabled) is not bool:
                        raise ValueError("Invalid rhythm sharing preference.")
                    if enabled:
                        MOBILE_MUSIC_ALLOWED.set()
                    else:
                        MOBILE_MUSIC_ALLOWED.clear()
                    PHONE_RHYTHM.reset()
                    self.reply(200, {"enabled": enabled})
                    return
                if route == "/api/mobile/stop":
                    if not self.local_request():
                        return
                    if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                        self.reply(403, {"error": "Reload the page and try again."})
                        return
                    mobile_tls_service(self.server.server_port).stop(clear_saved=True)
                    MOBILE_MUSIC_ALLOWED.clear()
                    PHONE_RHYTHM.reset()
                    self.reply(200, {"stopped": True})
                    return
                if route == "/api/mobile/pair":
                    data = self.json_body(8192)
                    result = mobile_gateway().pair(data.get("code"), data.get("deviceName"))
                    try:
                        result["snapshot"] = mobile_snapshot(result["userId"])
                    except Exception:
                        mobile_gateway().revoke(result["userId"], result["deviceId"])
                        raise
                    self.reply(200, result)
                    return
                if route == "/api/mobile/revoke":
                    if not self.local_request():
                        return
                    if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                        self.reply(403, {"error": "Reload the page and try again."})
                        return
                    data = self.json_body(4096)
                    revoked = mobile_gateway().revoke("default", data.get("deviceId"))
                    self.reply(200 if revoked else 404, {"revoked": revoked})
                    return
                authorization = self.headers.get("Authorization", "")
                token = authorization[7:] if authorization.startswith("Bearer ") else ""
                device = mobile_gateway().authenticate(token)
                if device is None:
                    self.reply(401, {"error": "A valid mobile pairing token is required."})
                    return
                if route in ("/api/mobile/stt", "/api/mobile/tts"):
                    store = data_store()
                    settings = store.effective_settings()
                    voice = mobile_voice(settings, store=store)
                    kind = route.rsplit("/", 1)[1]
                    selected = voice[kind]
                    if not selected["enabled"]:
                        self.reply(409, {"error": "Speech service unavailable."})
                        return
                    if kind == "stt":
                        size = int(self.headers.get("Content-Length", "0"))
                        if not 9600 <= size <= 2_080_000 or size % 2:
                            raise ValueError("Invalid recording size.")
                        pcm = self.rfile.read(size)
                        if len(pcm) != size:
                            raise ValueError("Incomplete recording.")
                    else:
                        payload = self.json_body(120_000)
                        text = payload.get("text") if isinstance(payload, dict) else None
                        if not isinstance(text, str) or not 1 <= len(text.strip()) <= 16000:
                            raise ValueError("Invalid speech text.")
                    try:
                        if kind == "stt":
                            text = mobile_transcription(pcm, settings, voice["recognitionLanguage"])
                            self.reply(200, {"text": text})
                        else:
                            audio = mobile_synthesis(text, settings, selected["voice"])
                            self.reply(200, audio, "application/octet-stream")
                    except Exception as error:
                        if kind == "tts":
                            resource_failure(error)
                        self.reply(503, {"error": "The selected speech service failed."})
                    return
                if route == "/api/mobile/sync":
                    data = self.json_body(15_000_000)
                    items = data.get("items")
                    if not isinstance(items, list):
                        raise ValueError("Offline items must be a list.")
                    for item in items:
                        if isinstance(item, dict) and item.get("type") == "read":
                            payload = item.get("payload")
                            if (
                                not isinstance(payload, dict)
                                or set(payload) != {"id"}
                                or type(payload["id"]) is not int
                                or payload["id"] < 1
                            ):
                                raise ValueError("Invalid mobile notification read fields.")
                            with reminder_scheduler().notifications.connection() as db:
                                exists = db.execute(
                                    "SELECT 1 FROM notifications WHERE id=?", (payload["id"],)
                                ).fetchone()
                            if not exists:
                                raise ValueError("The notification was not found.")
                        if isinstance(item, dict) and item.get("type") == "reminder":
                            reminder = item.get("payload")
                            if (
                                not isinstance(reminder, dict)
                                or set(reminder) != {"id", "title", "dueAt", "status"}
                                or reminder["status"] not in ("pending", "done")
                                or not isinstance(reminder["id"], str)
                                or not reminder["id"]
                                or not isinstance(reminder["title"], str)
                                or not reminder["title"].strip()
                                or len(reminder["title"]) > 120
                            ):
                                raise ValueError("Invalid mobile reminder fields.")
                            try:
                                due_at = datetime.fromisoformat(
                                    reminder["dueAt"].replace("Z", "+00:00")
                                )
                                if due_at.tzinfo is None or due_at.year > 2100:
                                    raise ValueError
                            except (AttributeError, ValueError):
                                raise ValueError(
                                    "Mobile reminder time must include a timezone."
                                ) from None
                    results = mobile_gateway().accept_items(device, items)
                    accepted = [item["id"] for item in results]
                    sync_mobile_reminders(
                        mobile_gateway(), reminder_scheduler(), device["user_id"], items
                    )
                    for item in items:
                        if item["type"] == "read":
                            reminder_scheduler().notifications.mark_read(item["payload"]["id"])
                    self.reply(200, {"accepted": accepted})
                    return
                if route == "/api/mobile/chat":
                    data = self.json_body(15_000_000)
                    values = data_store().effective_settings()
                    provider = values["llmProvider"]
                    model = (
                        data.get("model")
                        or values["chatModel" if provider == "chatgpt" else "ollamaModel"]
                    )
                    conversation_id = data.get("conversationId")
                    if conversation_id is not None and (
                        not isinstance(conversation_id, str) or not conversation_id
                    ):
                        raise ValueError("Invalid mobile conversation ID.")
                    coordinates = data.get("coordinates")
                    if "coordinates" not in data:
                        location = {"mode": "static", "text": values["staticLocation"]}
                    elif coordinates is None:
                        # The phone has permission but no fresh position for this question.
                        location = None
                    elif isinstance(coordinates, dict):
                        location = {**coordinates, "mode": "browser"}
                        location.pop("timezone", None)
                    else:
                        raise ValueError("Invalid phone location.")
                    payload = {
                        "question": data.get("question", ""),
                        "conversation_id": conversation_id,
                        "model": model,
                        "provider": provider,
                        "web_search": provider == "chatgpt" and values["webSearch"],
                        "client_clock": data.get("clientClock"),
                        "location": location,
                        "attachments": data.get("attachments", []),
                        "local_event_ids": [],
                        "speak": data.get("speak") is True,
                    }
                    return self._handle_post("/api/chat/send", mobile_chat=payload)
                self.reply(404, {"error": "Mobile endpoint not found."})
            except PermissionError as error:
                self.reply(401, {"error": str(error)})
            except (ValueError, KeyError, TypeError) as error:
                self.reply(400, {"error": str(error)})
            return
        if not self.local_request():
            return
        # Only this local web app may submit recordings.
        origin = self.headers.get("Origin")
        if origin and origin not in (
            f"http://127.0.0.1:{self.server.server_port}",
            f"http://localhost:{self.server.server_port}",
        ):
            self.reply(403, {"error": "Request origin is not allowed."})
            return
        if route in ("/api/quest/link", "/api/quest/settings", "/api/quest/pcm"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                if route == "/api/quest/pcm":
                    return QUEST_SERVICE.stream(self, self.headers.get("X-Quest-Page"))
                payload = self.json_body(48000)
                if route == "/api/quest/settings":
                    return self.reply(200, QUEST_SERVICE.settings(payload, self.server.server_port))
                if payload.get("role") == "headset":
                    result = QUEST_RELAY.headset(payload["key"], payload)
                else:
                    result = QUEST_RELAY.desktop(payload)
                    if MOBILE_MUSIC_ALLOWED.is_set():
                        sample = payload.get("phoneFeatures")
                        if sample is None:
                            sample = payload.get("features")
                        result["phoneMusic"] = PHONE_RHYTHM.desktop(
                            sample, payload.get("running") is True, page=payload.get("page")
                        )
                    if result["owner"] and "audio" in payload:
                        result["audio"] = (
                            QUEST_SERVICE.desktop(
                                payload["page"],
                                payload["audio"],
                                data_store().vr_audio_settings(),
                            )
                            if QUEST_SERVICE.server
                            else None
                        )
                self.reply(200, result)
            except (ValueError, KeyError, TypeError, AttributeError):
                self.reply(400, {"error": "Invalid room update."})
            except MusicCaptureError as error:
                self.reply(503, {"error": str(error)})
            return
        if route == "/api/visual/world":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                data = self.json_body(40000)
                if data.get("action") != "cancel" and not online_allowed(
                    data_store().effective_settings()
                ):
                    raise ValueError(ONLINE_DISABLED)
                if data.get("action") == "cancel":
                    request_id = data.get("requestId")
                    if not isinstance(request_id, str) or not re.fullmatch(
                        r"[a-f0-9-]{36}", request_id
                    ):
                        raise ValueError("Invalid map request identifier.")
                    with WORLD_CONTEXT_LOCK:
                        cancel = WORLD_CONTEXT_JOBS.get(request_id)
                        if cancel:
                            cancel.set()
                    result = {"cancelled": bool(cancel)}
                elif data.get("action") == "settings":
                    result = WORLD_MAP.key_settings(self.server.server_port)
                elif data.get("action") == "keys":
                    result = WORLD_MAP.save_keys(data.get("keys"), self.server.server_port)
                elif data.get("action") == "context":
                    result = resolve_world_context(data, self.server.server_port)
                elif "selection" in data:
                    result = WORLD_MAP.select(data["selection"], self.server.server_port)
                elif "place" in data:
                    result = WORLD_MAP.locate(
                        data["place"],
                        self.server.server_port,
                        near=data.get("near"),
                        kind=data.get("placeType", "auto"),
                    )
                else:
                    result = {
                        "origin": WORLD_MAP.start(self.server.server_port),
                        "settings": WORLD_MAP.key_settings(self.server.server_port),
                    }
                self.reply(200, result)
            except (OSError, ValueError, ChatGPTError, RequestCancelled) as error:
                self.reply(503, {"error": str(error)})
            return
        if route == "/api/music/library/metadata":
            self.music_library(route)
            return
        if route == "/api/music/library/index":
            self.music_library(route, refresh=True)
            return
        if route == "/api/music/windows-media":
            self.windows_media(control=True)
            return
        if route == "/api/camera/pixy":
            self.windows_pixy(control=True)
            return
        if route == "/api/chat/knowledge":
            self.knowledge_request(change=True)
            return
        if route == "/api/gemini":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                discard_small_request_body(self)
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(4096)
                GEMINI.require_enabled()
                action = body.get("action")
                if action == "voices":
                    result = {"voices": GEMINI.voices(body.get("language"))}
                elif action in ("status", "key"):
                    if action == "key":
                        key = body.get("key")
                        if key and body.get("freeTier") is not True:
                            raise ValueError(
                                "Confirm that billing is disabled for this Gemini project."
                            )
                        GEMINI.save_key(key)
                    result = {"configured": bool(GEMINI.key())}
                else:
                    raise ValueError("Invalid Gemini settings request.")
                self.reply(200, result)
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except OSError:
                self.reply(500, {"error": "Could not save the Gemini API key."})
            return
        if route == "/api/elevenlabs":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(4096)
                action = body.get("action")
                if action == "voices":
                    result = {"voices": ELEVENLABS.voices(body.get("language"))}
                elif action == "credits":
                    result = ELEVENLABS.credits()
                elif action == "permissions":
                    result = ELEVENLABS.check_permissions()
                elif action in ("status", "key"):
                    if action == "key":
                        ELEVENLABS.save_key(body.get("key"))
                        if ELEVENLABS_LIMITS is not None:
                            elevenlabs_limit_monitor(refresh=True)
                    result = {
                        "configured": ELEVENLABS.configured(),
                        "saved": ELEVENLABS.path.is_file(),
                    }
                else:
                    raise ValueError("Invalid ElevenLabs settings request.")
                self.reply(200, result)
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except OSError:
                self.reply(500, {"error": "Could not save the ElevenLabs API key."})
            return
        if route in (
            "/api/development-tasks/start",
            "/api/development-tasks/approval",
            "/api/development-tasks/open",
            "/api/development-tasks/stop",
        ):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body()
                action = route.rsplit("/", 1)[1]
                if action == "start":
                    if not online_access_allowed():
                        raise ValueError(ONLINE_DISABLED)
                    result = DEVELOPMENT_TASKS.start(
                        body.get("project"), body.get("prompt"), body.get("agent", "codex")
                    )
                else:
                    result = DEVELOPMENT_TASKS.action(action, body)
                self.reply(202 if action == "start" else 200, result)
            except TaskConflict as error:
                self.reply(409, {"error": str(error)})
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except OSError:
                self.reply(500, {"error": "The local development action could not be completed."})
            return
        if route == "/api/location/geocode":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(maximum=4096)
                if not online_access_allowed():
                    raise ValueError(ONLINE_DISABLED)
                location = validate_location(body.get("location"))
                if location and location["mode"] != "static":
                    raise ValueError("A static location is required.")
            except (ValueError, OverflowError) as error:
                self.reply(400, {"error": str(error)})
                return
            try:
                language = "en" if body.get("language") == "en" else "cs"
                place = resolve_static_place(location["text"], language) if location else None
                coordinates = {"latitude": place[0], "longitude": place[1]} if place else None
                self.reply(200, {"location": coordinates})
            except WeatherUnavailable:
                self.reply(502, {"error": "Location lookup is temporarily unavailable."})
            return
        if route == "/api/daily-briefing":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(maximum=4096)
                store = data_store()
                action = body.get("action", "prepare")
                if action in ("played", "release", "renew"):
                    updated = update_automatic_briefing(
                        store, body.get("date"), body.get("token"), action
                    )
                    self.reply(200, {"updated": updated})
                    return
                if action != "prepare":
                    raise ValueError("Invalid daily briefing action.")
                location = validate_location(body.get("location"))
                clock = validate_clock(body.get("client_clock"))
                day = briefing_now(clock).date().isoformat()
                state = automatic_briefing_state(store, day)
                values = store.effective_settings()
                if (
                    state != "available"
                    or not values["dailyBriefingAuto"]
                    or briefing_now(clock).strftime("%H:%M") < values["dailyBriefingTime"]
                ):
                    self.reply(200, {"date": day, "played": state == "played"})
                    return
                briefing = compose_briefing(GOOGLE_CONNECTION, briefing_settings, clock, location)
                claim = (
                    claim_automatic_briefing(store, briefing["date"])
                    if briefing["hasContent"]
                    else None
                )
                self.reply(200, {**briefing, "claim": claim} if claim else {"date": day})
            except (ValueError, OverflowError) as error:
                self.reply(400, {"error": str(error)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not read the daily briefing."})
            return
        if route == "/api/weather":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            settings = data_store().effective_settings()
            if not settings["weatherEnabled"] or not online_allowed(settings):
                self.reply(200, {"enabled": False})
                return
            try:
                body = self.json_body(maximum=4096)
                location = validate_location(body.get("location"))
            except (ValueError, OverflowError) as error:
                self.reply(400, {"error": str(error)})
                return
            try:
                language = "en" if body.get("language") == "en" else "cs"
                provider = settings["weatherProvider"]
                weather = current_weather(
                    location, language, provider, int(settings["weatherRefreshMinutes"])
                )
                self.reply(200, {"provider": provider, "weather": weather})
            except WeatherUnavailable:
                self.reply(502, {"error": "Weather is temporarily unavailable."})
            return
        if route == "/mcp":
            if self.local_mcp_request("Authorization", f"Bearer {APP_TOKEN}"):
                try:
                    response = mika_mcp().rpc(self.json_body(maximum=32_000))
                    if response is None:
                        self.reply(202, b"")
                    else:
                        self.reply(200, response)
                except ValueError:
                    self.reply(400, {"error": "Invalid MCP request."})
            return
        if route in (
            "/api/google-agenda/client",
            "/api/google-agenda/connect",
            "/api/google-agenda/cancel",
            "/api/google-agenda/disconnect",
            "/api/google-agenda/sources",
            "/api/google-agenda/selection",
            "/api/google-agenda/interval",
            "/api/google-agenda/events",
        ):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                if route.endswith("/client"):
                    result = GOOGLE_CONNECTION.import_client(self.json_body(maximum=16_000))
                elif route.endswith("/connect"):
                    url = GOOGLE_CONNECTION.start()
                    result = {**GOOGLE_CONNECTION.status(), "authorizationUrl": url}
                elif route.endswith("/cancel"):
                    result = GOOGLE_CONNECTION.cancel()
                elif route.endswith("/disconnect"):
                    with GOOGLE_CONNECTION.lock:
                        if GOOGLE_SYNC is not None:
                            GOOGLE_SYNC.refresh()
                        result = GOOGLE_CONNECTION.disconnect()
                elif route.endswith("/selection"):
                    result = self.json_body()
                    with GOOGLE_CONNECTION.lock:
                        if result.get("connectionId") != GOOGLE_CONNECTION.connection_id():
                            raise ValueError(
                                "The Google connection changed. Check Google access again."
                            )
                        data_store().patch_settings({"googleAgendaSources": result})
                        if GOOGLE_SYNC is not None:
                            GOOGLE_SYNC.refresh()
                elif route.endswith("/interval"):
                    body = self.json_body(2048)
                    seconds = body.get("syncSeconds")
                    data_store().patch_settings({"googleCalendarSyncSeconds": seconds})
                    result = {"syncSeconds": seconds}
                    if GOOGLE_SYNC is not None:
                        GOOGLE_SYNC.refresh(invalidate=False)
                elif route.endswith("/events"):
                    body = self.json_body(2048)
                    local_date = body.get("today")
                    if not isinstance(local_date, str):
                        raise ValueError("A local calendar date is required.")
                    today = date.fromisoformat(local_date)
                    sidebar = body.get("sidebar") is True
                    zone = timezone.utc
                    if sidebar:
                        zone_name = body.get("timeZone", "UTC")
                        if not isinstance(zone_name, str) or not 2000 <= today.year <= 2200:
                            raise ValueError("Invalid local time data.")
                        zone = calendar_zone(zone_name)
                    store = data_store()
                    with GOOGLE_CONNECTION.lock:
                        connection_id = GOOGLE_CONNECTION.connection_id()
                        saved_selection = store.effective_settings()["googleAgendaSources"]
                        selection = (
                            saved_selection
                            if saved_selection["connectionId"] == connection_id
                            else store.defaults["settings"]["googleAgendaSources"]
                        )
                        calendars = selection["calendarIds"]
                        keys = (
                            (*CALENDAR_SOURCE_KEYS, "taskListIds") if sidebar else ("calendarIds",)
                        )
                        has_sources = any(selection.get(key) for key in keys)
                        agenda = GOOGLE_CONNECTION.agenda() if has_sources else None
                    now = datetime.now(timezone.utc)
                    if sidebar:
                        result = sidebar_agenda(agenda, selection, now, today, zone)
                    else:
                        result = upcoming_events(agenda, calendars, now, today)
                        result["hasCalendars"] = bool(calendars)
                    with GOOGLE_CONNECTION.lock:
                        if (
                            GOOGLE_CONNECTION.connection_id() != connection_id
                            or store.effective_settings()["googleAgendaSources"] != saved_selection
                        ):
                            raise ValueError(
                                "The Google connection changed. Check Google access again."
                            )
                else:
                    with GOOGLE_CONNECTION.lock:
                        agenda = GOOGLE_CONNECTION.agenda()
                        connection_id = GOOGLE_CONNECTION.connection_id()
                    calendars, task_lists = agenda.calendars(), agenda.task_lists()
                    with GOOGLE_CONNECTION.lock:
                        if GOOGLE_CONNECTION.connection_id() != connection_id:
                            raise ValueError(
                                "The Google connection changed. Check Google access again."
                            )
                        store = data_store()
                        selection = store.effective_settings()["googleAgendaSources"]
                        if selection["connectionId"] != connection_id:
                            selection = {
                                **store.defaults["settings"]["googleAgendaSources"],
                                "connectionId": connection_id,
                            }
                    result = {
                        "calendars": calendars,
                        "taskLists": task_lists,
                        "selection": selection,
                    }
                self.reply(200, result)
            except GoogleAgendaError as error:
                message = (
                    "Check that Google Calendar API and Google Tasks API are enabled and allowed."
                    if error.status == 403
                    else str(error)
                )
                self.reply(400, {"error": message})
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except (ChatGPTError, OSError, StorageError):
                self.reply(400, {"error": "Could not update the Google connection."})
            return
        if route == "/api/last30days":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                self.reply(200, RECENT_RESEARCH.save_credentials(self.json_body()))
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except (ChatGPTError, OSError):
                self.reply(400, {"error": "Could not save the Last30days connection."})
            return
        if route == "/api/ollama/web-search":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                self.reply(200, save_web_search_settings(data_store(), self.json_body()))
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except (ChatGPTError, OSError, StorageError):
                self.reply(400, {"error": "Could not save the Ollama web search settings."})
            return
        if route == "/api/recognition/reference":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                encoded = self.headers.get("X-STT-Reference-Sample", "")
                if not 0 < len(encoded) <= 16000:
                    raise ValueError("Invalid reference sample metadata.")
                metadata = json.loads(unquote(encoded, errors="strict"))
                size = int(self.headers.get("Content-Length", "0"))
                if not 44 < size <= 500000:
                    raise ValueError("Invalid reference recording size.")
                self.connection.settimeout(15)
                audio = self.rfile.read(size)
                validate_wav(audio)
                reference = RECOGNITION_REFERENCES.save(
                    metadata, audio, data_store().recognition_settings()
                )
                self.reply(200, {"reference": reference})
            except (ValueError, UnicodeError) as error:
                self.reply(400, {"error": str(error)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not save the recognition reference."})
            return
        if route == "/api/recognition/diagnostics":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                report = self.json_body(maximum=24000)
                identifier = report.pop("id", None)
                saved = RECOGNITION_DIAGNOSTICS.route(identifier, report)
                self.reply(200 if saved else 404, {"saved": saved})
            except (ValueError, TypeError) as exc:
                self.reply(400, {"error": str(exc)})
            except OSError:
                self.reply(500, {"error": "Could not save recognition diagnostics."})
            return
        if route == "/api/components":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(4096)
                if set(body) != {"component", "action"}:
                    raise ValueError("Invalid component request.")
                self.reply(202, component_manager().start(body["component"], body["action"]))
            except ComponentBusy as error:
                self.reply(409, {"error": str(error)})
            except (ValueError, TypeError) as error:
                self.reply(400, {"error": str(error)})
            except OSError:
                self.reply(500, {"error": "Could not start the component operation."})
            return
        if route == "/api/resources/notification-test":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                language = data_store().effective_settings()["uiLanguage"]
                messages = json.loads(
                    (ROOT / "web/locales" / (language + ".json")).read_text(encoding="utf-8")
                )
                WindowsNotifications(ROOT, f"http://127.0.0.1:{self.server.server_port}/").send(
                    {
                        "id": "test",
                        "text": messages.get("Mika notification test", "Mika notification test"),
                    }
                )
                self.reply(200, {"ok": True})
            except (OSError, subprocess.TimeoutExpired):
                self.reply(
                    503,
                    {
                        "error": "Windows could not accept the reminder. Check notification permissions."
                    },
                )
            return
        if resources_active() and route in {
            "/api/transcribe",
            "/api/recognition/prepare",
            "/api/speech/prepare",
            "/api/speech/finish-answer",
            "/api/speech/synthesize",
            "/api/speech/stream",
            "/api/speech/ensure",
            "/api/vocal-library/generate",
            "/api/music/start",
        }:
            discard_small_request_body(self)
            self.reply(
                409,
                {"error": "Voice processing is paused to save resources.", "resourcePaused": True},
            )
            return
        if route in {
            "/api/vocal-library/create",
            "/api/vocal-library/delete",
            "/api/vocal-library/generate",
            "/api/vocal-library/rename",
        }:
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                library = VocalLibrary(ROOT)
                body = self.json_body(4096)
                identifier = body.get("id")
                if route == "/api/vocal-library/create":
                    identifier = library.create(body.get("name"))
                elif route == "/api/vocal-library/rename":
                    library.rename(identifier, body.get("name"))
                elif route == "/api/vocal-library/delete":
                    library.delete(identifier)
                elif route == "/api/vocal-library/generate":
                    identifier = library.generate(
                        identifier,
                        body.get("prompt"),
                        body.get("voice"),
                        body.get("model"),
                        ELEVENLABS,
                    )
                self.reply(200, {"id": identifier})
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except OSError:
                self.reply(500, {"error": "Could not save the vocal reaction library."})
            return
        if route == "/api/notifications":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(4096)
                if set(body) != {"action", "id"} or body["action"] != "read":
                    raise ValueError("Invalid notification request.")
                summary = reminder_scheduler().notifications.mark_read(body["id"])
                self.reply(200, {"summary": summary})
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except OSError:
                self.reply(500, {"error": "Could not update notifications."})
            return
        if route == "/api/reminders":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(65536)
                scheduler = reminder_scheduler()
                if body.get("action") == "schedule-save":
                    scheduler.save_schedule(body, datetime.now(timezone.utc))
                    self.reply(200, {"schedules": scheduler.schedules.list()})
                elif body.get("action") == "schedule-enable":
                    scheduler.schedules.enable(
                        body.get("id"), body.get("enabled"), datetime.now(timezone.utc)
                    )
                    self.reply(200, {"schedules": scheduler.schedules.list()})
                elif body.get("action") == "schedule-delete":
                    scheduler.delete_schedule(body.get("id"))
                    self.reply(200, {"schedules": scheduler.schedules.list()})
                elif body.get("action") == "delete" and set(body) == {"action", "id"}:
                    self.reply(200, {"item": scheduler.delete(body["id"])})
                elif body.get("action") == "claim-voice" and set(body) == {"action", "id"}:
                    claim = scheduler.claim_voice(body["id"]) if reminder_voice_enabled() else None
                    self.reply(200, {"claim": claim})
                elif body.get("action") == "finish-voice" and set(body) == {
                    "action",
                    "id",
                    "token",
                    "played",
                }:
                    if not isinstance(body["id"], str) or type(body["played"]) is not bool:
                        raise ValueError("Invalid reminder request.")
                    self.reply(
                        200,
                        {
                            "item": scheduler.finish_voice(
                                body["id"],
                                body["token"],
                                body["played"],
                                native_fallback=NATIVE_REMINDERS is not None,
                            )
                        },
                    )
                elif body.get("action") == "create" and set(body) == {"action", "text", "dueAt"}:
                    self.reply(200, {"item": scheduler.create(body["text"], body["dueAt"])})
                else:
                    raise ValueError("Invalid reminder request.")
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except OSError:
                self.reply(500, {"error": "Could not save reminders."})
            return
        if route in ("/api/music/start", "/api/music/stop"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body(2048)
                result = (
                    MUSIC_CAPTURE.stop(body.get("session"))
                    if route.endswith("/stop")
                    else MUSIC_CAPTURE.start(
                        body.get("session"), body.get("source"), body.get("deviceId", "")
                    )
                )
                self.reply(200, result)
            except MusicCaptureBusy as exc:
                self.reply(409, {"error": str(exc)})
            except (MusicCaptureError, ValueError) as exc:
                self.reply(400, {"error": str(exc)})
            return
        if route == "/api/recognition/prepare":
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body()
                model, device = body.get("model"), body.get("device")
                settings = data_store().effective_settings()
                if model == ELEVENLABS_MODEL:
                    if not settings["recognitionEnabled"] or settings["model"] != model:
                        raise ValueError("ElevenLabs speech recognition is not selected.")
                    self.reply(200, {"accepted": ELEVENLABS.configured()})
                    return
                if (
                    not isinstance(model, str)
                    or model not in MODELS
                    or device not in ("cpu", "cuda")
                ):
                    raise ValueError("Unknown recognition model or device.")
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
                return
            if not data_store().effective_settings()["recognitionEnabled"]:
                self.reply(409, {"error": "Speech recognition is disabled."})
                return
            if not MODEL_LOCK.acquire(blocking=False):
                self.reply(200, {"accepted": False})
                return
            with STATE_LOCK:
                RECOGNITION_PREPARATION.pop((model, device), None)
            threading.Thread(target=prepare_recognition, args=(model, device), daemon=True).start()
            self.reply(202, {"accepted": True})
            return
        if route.startswith("/api/home-assistant"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body()
                if route == "/api/home-assistant":
                    status = HOME_SETTINGS.save(body)
                    prepare_home_connection(force=True)
                    self.reply(200, status)
                elif route == "/api/home-assistant/test":
                    settings = home_connection_settings(data_store().effective_settings())
                    if not online_access_allowed() and not local_network_url(settings["url"]):
                        raise ValueError(ONLINE_DISABLED)
                    client = AssistClient(settings)
                    try:
                        tools = client.discover()
                    finally:
                        client.close()
                    prepare_home_connection(force=True)
                    self.reply(
                        200,
                        {
                            "tool_count": len(tools[0]["tools"]),
                            "message": "Home Assistant connection verified. No action was executed.",
                        },
                    )
                elif route == "/api/home-assistant/delete":
                    status = HOME_SETTINGS.delete()
                    prepare_home_connection(force=True)
                    self.reply(200, status)
                else:
                    self.reply(404, {"error": "Not found"})
            except (ChatGPTError, ValueError) as exc:
                self.reply(400, {"error": str(exc)})
            except Exception:
                self.reply(500, {"error": "Could not update the Home Assistant connection."})
            return
        if route.startswith("/api/animations/"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                library = AnimationLibrary(data_store())
                if route == "/api/animations/upload":
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 20 <= size <= MAX_ANIMATION_BYTES:
                        raise ValueError("VRMA must not exceed 10 MiB.")
                    self.connection.settimeout(30)
                    name = parse_qs(urlparse(self.path).query).get("name", [""])[0]
                    self.reply(200, {"id": library.upload(name, self.rfile.read(size))})
                elif route == "/api/animations/update":
                    library.update(self.json_body())
                    self.reply(200, library.catalog())
                elif route == "/api/animations/delete":
                    identifier = self.json_body().get("id")
                    if not isinstance(identifier, str):
                        raise ValueError("Invalid animation ID.")
                    library.delete(identifier)
                    self.reply(200, library.catalog())
                else:
                    self.reply(404, {"error": "Not found"})
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not write animation library."})
            return
        if route.startswith("/api/ground/"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                library = GroundLibrary(data_store())
                if route == "/api/ground/upload":
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 1 <= size <= MAX_GROUND_BYTES:
                        raise ValueError("Select a self-contained GLB model up to 50 MiB.")
                    self.connection.settimeout(60)
                    name = parse_qs(urlparse(self.path).query).get("name", [""])[0]
                    self.reply(200, {"id": library.upload(name, self.rfile.read(size))})
                elif route == "/api/ground/delete":
                    library.delete(self.json_body().get("id"))
                    self.reply(200, library.catalog())
                else:
                    self.reply(404, {"error": "Not found"})
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not save custom pedestals."})
            return
        if route.startswith("/api/display/"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                library = DisplayImages(data_store())
                if route == "/api/display/upload":
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 1 <= size <= MAX_IMAGE_BYTES:
                        raise ValueError("Images must not exceed 20 MiB.")
                    self.connection.settimeout(60)
                    name = parse_qs(urlparse(self.path).query).get("name", [""])[0]
                    self.reply(200, {"id": library.upload(name, self.rfile.read(size))})
                elif route == "/api/display/delete":
                    library.delete(self.json_body().get("id"))
                    self.reply(200, library.catalog())
                else:
                    self.reply(404, {"error": "Not found"})
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except (OSError, StorageError):
                self.reply(500, {"error": "Could not save background images."})
            return
        if route.startswith("/api/avatars/"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                library = AvatarLibrary(data_store())
                if route == "/api/avatars/upload":
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 20 <= size <= MAX_AVATAR_BYTES:
                        raise ValueError("VRM must not exceed 100 MiB.")
                    self.connection.settimeout(60)
                    name = parse_qs(urlparse(self.path).query).get("name", [""])[0]
                    identifier = library.upload(name, self.rfile.read(size))
                    self.reply(200, {"id": identifier})
                elif route in ("/api/avatars/select", "/api/avatars/delete", "/api/avatars/view"):
                    body = self.json_body()
                    identifier = body.get("id")
                    if not route.endswith("/view") and not isinstance(identifier, str):
                        raise ValueError("Invalid avatar ID.")
                    if route.endswith("/view"):
                        if "camera" not in body:
                            raise ValueError("Avatar view is missing.")
                        library.save_camera(body["camera"])
                    elif route.endswith("/select"):
                        library.select(
                            identifier, keep_visualization=body.get("keepVisualization") is True
                        )
                    else:
                        library.delete(identifier)
                    self.reply(200, library.catalog())
                else:
                    self.reply(404, {"error": "Not found"})
            except ValueError as exc:
                self.reply(400, {"error": str(exc)})
            except (OSError, StorageError):
                self.reply(
                    500,
                    {
                        "error": "Could not write avatar library. Check free space and the .local folder."
                    },
                )
            return
        if route in ("/api/speech/ensure", "/api/speech/clean"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                discard_small_request_body(self)
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body()
                if route.endswith("/ensure"):
                    if is_gemini_voice(body.get("id")):
                        raise ValueError("Gemini voices do not require a local model.")
                    if is_elevenlabs_voice(body.get("id")):
                        raise ValueError("ElevenLabs voices do not require a local model.")
                    self.reply(202, SPEECH.cache.ensure(body.get("id")))
                else:
                    values = data_store().effective_settings()
                    protected = {values.get("speechVoice", "")}
                    protected.update(
                        profile.get("speechVoice", "")
                        for profile in values.get("languageProfiles", {}).values()
                    )
                    protected.update(
                        voice
                        for profile in values.get("languageProfiles", {}).values()
                        for voice in profile.get("speechVoices", {}).values()
                        if not is_elevenlabs_voice(voice) and not is_gemini_voice(voice)
                    )
                    if body.get("id"):
                        SPEECH._item(body["id"])
                        protected.add(body["id"])
                    self.reply(200, SPEECH.cache.clean(protected))
            except (VoiceLibraryBusy, SpeechBusy) as error:
                self.reply(409, {"error": str(error)})
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except Exception:
                self.reply(
                    500,
                    {
                        "error": "Could not update the voice cache. Check your connection and free disk space."
                    },
                )
            return
        if route in ("/api/speech/download", "/api/speech/delete", "/api/speech/refresh"):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body()
                if route == "/api/speech/download":
                    self.reply(202, SPEECH.library.start_download(body.get("id")))
                elif route == "/api/speech/delete":
                    self.reply(200, SPEECH.delete_voice(body.get("id")))
                else:
                    self.reply(200, SPEECH.library.refresh())
            except (VoiceLibraryBusy, SpeechBusy) as error:
                self.reply(409, {"error": str(error)})
            except ValueError as error:
                self.reply(400, {"error": str(error)})
            except Exception:
                self.reply(
                    500,
                    {
                        "error": "Could not update the voice library. Check your connection and free disk space."
                    },
                )
            return
        if route in (
            "/api/speech/synthesize",
            "/api/speech/prepare",
            "/api/speech/stream",
            "/api/speech/finish-answer",
        ):
            if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                body = self.json_body()
                SPEECH.check_enabled()
                if route == "/api/speech/prepare":
                    self.reply(200, SPEECH.prepare(body.get("voice")))
                    return
                pending = body.get("pendingAnswer")
                if pending is not None and (
                    not isinstance(pending, str) or not 1 <= len(pending) <= 64
                ):
                    raise ValueError("Invalid pending answer identifier.")
                persist = body.get("cacheAudio") is True
                if route == "/api/speech/finish-answer":
                    if not pending:
                        raise ValueError("Missing pending answer identifier.")
                    if SPEECH.audio_cache is not None:
                        with SPEECH.lock:
                            SPEECH.audio_cache.finish_answer(pending, persist)
                    self.reply(200, {"ok": True})
                    return
                values = data_store().effective_settings()
                cache_audio = pending or persist
                if route == "/api/speech/stream":
                    if not values["xttsAudioStreaming"]:
                        raise ValueError("XTTS audio streaming is disabled in settings.")
                    packets = SPEECH.stream(
                        body.get("text"),
                        body.get("voice"),
                        body.get("speed", float(values["speechSpeed"])),
                        lead_in_ms=values["speechLeadInMs"],
                        cache_audio=cache_audio,
                    )
                    try:
                        first = next(packets)
                    except BaseException:
                        packets.close()
                        raise
                    try:
                        self.send_response(200)
                        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
                        self.send_header("Cache-Control", "no-store")
                        self.send_header("X-Content-Type-Options", "nosniff")
                        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
                        self.send_header("Connection", "close")
                        self.end_headers()
                        self.close_connection = True
                        self.wfile.write((json.dumps(first) + "\n").encode())
                        self.wfile.flush()
                        for packet in packets:
                            self.wfile.write((json.dumps(packet) + "\n").encode())
                            self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                        pass
                    except Exception as error:
                        resource_failure(error)
                        try:
                            self.wfile.write(
                                (
                                    json.dumps(
                                        {
                                            "ok": False,
                                            "error": str(error)
                                            or "XTTS could not generate speech.",
                                        }
                                    )
                                    + "\n"
                                ).encode()
                            )
                            self.wfile.flush()
                        except OSError:
                            pass
                    finally:
                        packets.close()
                    return
                voice = body.get("voice")
                cloud_options = (
                    {"elevenlabs_model": body.get("model", values["elevenLabsTtsModel"])}
                    if is_elevenlabs_voice(voice)
                    else {}
                )
                data, metrics = SPEECH.synthesize(
                    body.get("text"),
                    voice,
                    body.get("speed", float(values["speechSpeed"])),
                    lead_in_ms=values["speechLeadInMs"],
                    cache_audio=cache_audio,
                    voice_name=body.get("voiceName"),
                    **cloud_options,
                )
                self.reply(
                    200,
                    data,
                    "audio/wav",
                    {
                        "X-Synthesis-Seconds": metrics["synthesis_seconds"],
                        "X-Voice-Load-Seconds": metrics["load_seconds"],
                        "X-Audio-Seconds": metrics["audio_seconds"],
                    },
                )
            except SpeechBusy as exc:
                self.reply(409, {"error": str(exc), "code": "speech_busy"})
            except ValueError as exc:
                resource_failure(exc)
                self.reply(400, {"error": str(exc)})
            except Exception as exc:
                resource_failure(exc)
                self.reply(
                    500, {"error": "Could not generate speech. Check installation using setup.cmd."}
                )
            return
        if (
            route.startswith("/api/auth/")
            or route.startswith("/api/chat/")
            or route.startswith("/api/settings")
        ):
            if mobile_chat is None and not secrets.compare_digest(
                self.headers.get("X-Local-Token", ""), APP_TOKEN
            ):
                self.reply(403, {"error": "Reload the page and try again."})
                return
            try:
                values = data_store().effective_settings()
                # Base64 expands binary attachments by roughly one third.
                request_limit = max(
                    15_000_000, values["attachmentMaxTotalMiB"] * 1048576 * 4 // 3 + 1000000
                )
                data = mobile_chat or self.json_body(
                    request_limit
                    if route == "/api/chat/send"
                    else 16 * 1024 * 1024
                    if route == "/api/settings"
                    else 160_000
                )
                if route == "/api/settings/translation":
                    service = message_translation()
                    action = data.get("action", "start")
                    if action == "start":
                        provider = data.get("provider", values["llmProvider"])
                        args = (data.get("source"), data.get("model"))
                        if provider == "chatgpt":
                            result = service.start(*args)
                        else:
                            result = service.start(*args, model_provider(provider), provider)
                    elif action == "cancel":
                        result = service.cancel()
                    elif action == "undo":
                        result = service.undo()
                    else:
                        raise ValueError("Unknown translation action.")
                    self.reply(200, result)
                    return
                if route == "/api/settings":
                    changed = data.get("values")
                    with SETTINGS_UPDATE_LOCK:
                        result = data_store().patch_settings(changed)
                        if {
                            "communicationLanguage",
                            "contextMaxChars",
                            "contextMaxMessages",
                            "llmEnabled",
                            "llmProvider",
                            "summaryEnabled",
                            "topicsEnabled",
                            "onlineAccess",
                            "profileAgeGroup",
                            "chatgptBackgroundConsent",
                        } & changed.keys():
                            with CHAT_STATE_LOCK:
                                if AUTO_SUMMARY_CANCEL is not None:
                                    AUTO_SUMMARY_CANCEL.set()
                        if {
                            "onlineAccess",
                            "profileAgeGroup",
                        } & changed.keys() and not online_access_allowed():
                            with CHAT_STATE_LOCK:
                                SUMMARY_CANCEL.set()
                                if CHAT["phase"] == "answering" and (
                                    values["llmProvider"] == "chatgpt"
                                    or str(CHAT.get("model", "")).startswith("ollama-cloud:")
                                ):
                                    CHAT_CANCEL.set()
                            if MESSAGE_TRANSLATION is not None:
                                MESSAGE_TRANSLATION.cancel()
                            HOME_CONNECTION.close()
                        if changed.get("llmEnabled") is False:
                            with CHAT_STATE_LOCK:
                                SUMMARY_CANCEL.set()
                                if CHAT["phase"] == "answering" and CHAT.get("model") not in (
                                    "local-calendar",
                                    "local-daily-briefing",
                                    "local-memory",
                                ):
                                    CHAT_CANCEL.set()
                            if MESSAGE_TRANSLATION is not None:
                                MESSAGE_TRANSLATION.cancel()
                        if (
                            changed.get("recognitionEnabled") is False
                            or changed.get("model") == ELEVENLABS_MODEL
                        ):
                            unload_recognition()
                        if changed.get("speechEnabled") is False:
                            SPEECH.unload_voice()
                        if TOPICS is not None:
                            if {
                                "onlineAccess",
                                "profileAgeGroup",
                                "chatgptBackgroundConsent",
                            } & changed.keys():
                                TOPICS.cancel.set()
                            topic_organizer().settings_changed()
                    google_sources = {
                        "googleAgendaSources",
                        "googleTaskReminders",
                        "googleTaskReminderTime",
                    }
                    if (
                        GOOGLE_SYNC is not None
                        and (
                            google_sources
                            | {"googleCalendarSyncSeconds", "onlineAccess", "profileAgeGroup"}
                        )
                        & changed.keys()
                    ):
                        GOOGLE_SYNC.refresh(invalidate=bool(google_sources & changed.keys()))
                    if "codexLimitsEnabled" in data.get("values", {}):
                        codex_limit_monitor()
                    if "elevenLabsLimitsEnabled" in changed:
                        elevenlabs_limit_monitor()
                    if "musicDirectory" in changed:
                        refresh_music_index(data_store())
                    if RESOURCES is not None:
                        RESOURCES.wake.set()
                    self.reply(200, result)
                    return
                if route in (
                    "/api/chat/topics/change",
                    "/api/chat/topics/assign",
                    "/api/chat/topics/undo",
                    "/api/chat/topics/recompute",
                    "/api/chat/topics/stop",
                    "/api/chat/messages/preview-delete",
                    "/api/chat/messages/delete",
                    "/api/chat/messages/preview-purge",
                    "/api/chat/messages/purge",
                ):
                    if not CHAT_LOCK.acquire(blocking=False):
                        self.reply(409, {"error": "Wait for the response to finish first."})
                        return
                    try:
                        store = data_store()
                        if route.endswith("/preview-delete"):
                            result = store.deletion_preview(data.get("ids"))
                        elif route.endswith("/preview-purge"):
                            result = store.purge_preview()
                        elif route == "/api/chat/messages/purge":
                            if data.get("confirmed") is not True:
                                raise ValueError(
                                    "Confirm permanent removal of deleted messages and attachments first."
                                )
                            result = store.purge_deleted_messages(data.get("token"))
                            if CHAT.get("conversation_id"):
                                load_conversation(store.active())
                        elif route == "/api/chat/messages/delete":
                            result = store.delete_messages(
                                data.get("ids"),
                                data.get("token"),
                                data.get("delete_memories", False),
                            )
                            if CHAT.get("conversation_id"):
                                load_conversation(CHAT["conversation_id"])
                        elif route.endswith("/assign"):
                            result = {
                                "undo": store.assign_topics(
                                    data.get("ids"), data.get("topics", []), data.get("action")
                                )
                            }
                        elif route.endswith("/undo"):
                            store.undo_assignment(data.get("undo"))
                            result = {"ok": True}
                        elif route.endswith("/change"):
                            if data.get("action") == "clear-resume":
                                with store.lock, store.connection() as db:
                                    db.execute("DELETE FROM metadata WHERE key='topics_resume'")
                                result = {"ok": True}
                            else:
                                result = {
                                    "id": store.change_topic(
                                        data.get("action"),
                                        topic=data.get("topic"),
                                        title=data.get("title"),
                                        target=data.get("target"),
                                    )
                                }
                        elif route.endswith("/recompute"):
                            if data.get("confirmed") is not True:
                                raise ValueError(
                                    "Confirm recomputation and its possible ChatGPT usage first."
                                )
                            topic_organizer().recompute(data.get("mode"))
                            result = topic_organizer().status()
                        else:
                            topic_organizer().cancel_job()
                            result = topic_organizer().status()
                        self.reply(200, result)
                    finally:
                        CHAT_LOCK.release()
                    return
                if route == "/api/settings/backup":
                    self.reply(200, {"file": data_store().backup()})
                    return
                if route in ("/api/chat/local-action/claim", "/api/chat/local-action/complete"):
                    token = data.get("token")
                    if not isinstance(token, str):
                        raise ValueError("Invalid local action token.")
                    with CHAT_STATE_LOCK:
                        pending = CHAT.get("pending_local_action")
                        state = LOCAL_ACTIONS.get(token)
                        if (
                            not pending
                            or not state
                            or CHAT_CANCEL.is_set()
                            or CHAT["phase"] != "answering"
                            or token != pending["token"]
                            or data.get("turn") != pending["turn"]
                            or data.get("conversation_id") != pending["conversation_id"]
                        ):
                            raise ValueError("The local action expired or was interrupted.")
                        if route.endswith("/claim"):
                            if state["claimed"]:
                                self.reply(409, {"error": "The local action was already claimed."})
                                return
                            available = (
                                values["localCommandsLLM"] and development_draft_available(values)
                                if pending["event"] == "development-draft"
                                else any(
                                    item["id"] == pending["event_id"]
                                    and item["event"] == pending["event"]
                                    and item["enabled"]
                                    and item.get("modelCallable", item["event"] == "custom")
                                    and item["phrases"][values["communicationLanguage"]]
                                    for item in values["eventReactions"]
                                )
                            )
                            if not available:
                                state["result"] = {
                                    "ok": False,
                                    "kind": "rejection",
                                    "error": "The requested local event is no longer available.",
                                }
                                state["done"].set()
                                raise ValueError(
                                    "The requested local event is no longer available."
                                )
                            state["claimed"] = True
                            self.reply(
                                200,
                                {
                                    **pending,
                                    **(
                                        {"draft": state["draft"], "agent": state["agent"]}
                                        if "draft" in state
                                        else {}
                                    ),
                                },
                            )
                        else:
                            if (
                                not state["claimed"]
                                or state["done"].is_set()
                                or type(data.get("ok")) is not bool
                            ):
                                raise ValueError("Invalid local action result.")
                            if (
                                data.get("kind", "error") not in ("error", "rejection")
                                or not isinstance(data.get("error", ""), str)
                                or len(data.get("error", "")) > 1000
                            ):
                                raise ValueError("Invalid local action failure.")
                            state["result"] = {
                                "ok": data["ok"],
                                "error": data.get("error", ""),
                                "kind": data.get("kind", "error"),
                            }
                            state["done"].set()
                            self.reply(200, {"ok": True})
                    return
                if route in (
                    "/api/chat/memory/save",
                    "/api/chat/memory/delete",
                    "/api/chat/summary/rebuild",
                ):
                    if not CHAT_LOCK.acquire(blocking=False):
                        self.reply(409, {"error": "Wait for the response to finish first."})
                        return
                    try:
                        if route.endswith("/save"):
                            identifier = data_store().save_memory(
                                data.get("id"),
                                data.get("content"),
                                usage_mode=data.get("usage_mode"),
                                title=data.get("title"),
                            )
                            self.reply(200, {"id": identifier})
                        elif route.endswith("/delete"):
                            data_store().delete_memory(data.get("id"))
                            self.reply(200, {"ok": True})
                        else:
                            with CHAT_STATE_LOCK:
                                if not data_store().effective_settings()["llmEnabled"]:
                                    raise ValueError(LLM_DISABLED)
                                if AUTO_SUMMARY_CANCEL is not None:
                                    AUTO_SUMMARY_CANCEL.set()
                                SUMMARY_CANCEL.clear()
                            model = data.get("model")
                            client = model_provider(data.get("provider", values["llmProvider"]))
                            if model not in [m["id"] for m in client.catalog]:
                                raise ValueError("Load and select a model first.")
                            if not values["summaryEnabled"]:
                                raise ValueError("Enable conversation summaries first.")
                            result = update_summary(
                                data_store(),
                                data.get("id"),
                                model,
                                client,
                                values,
                                SUMMARY_CANCEL,
                                rebuild=True,
                            )
                            self.reply(200, {"summary": result})
                    finally:
                        CHAT_LOCK.release()
                    return
                if route == "/api/chat/interrupt":
                    with CHAT_STATE_LOCK:
                        if CHAT["phase"] in ("answering", "cancelling"):
                            CHAT_CANCEL.set()
                            CHAT.update(
                                phase="cancelling",
                                message="Interrupting previous response…",
                                ollama_progress=None,
                            )
                        phase = CHAT["phase"]
                    self.reply(200, {"phase": phase})
                    return
                if route == "/api/chat/send":
                    ensure_chat()
                    question = data.get("question", "")
                    model = data.get("model", "")
                    provider = data.get("provider", values["llmProvider"])
                    web_search = data.get("web_search", False)
                    search_saved_memory = data.get("search_saved_memory", False)
                    location = validate_location(data.get("location"))
                    client_clock = validate_clock(data.get("client_clock"))
                    if (
                        mobile_chat is not None
                        and location
                        and client_clock
                        and client_clock["timezone"]
                    ):
                        location["timezone"] = client_clock["timezone"]
                    visual_context = validate_visual_context(data.get("visual_context"))
                    source_id = data.get("reference_message_id")
                    attachments = decode_attachments(data.get("attachments"), limits=values)
                    if isinstance(question, str) and not question.strip() and attachments:
                        question = "Describe or summarize the attached files."
                    if not isinstance(web_search, bool):
                        raise ValueError("Web search must be on or off.")
                    if not isinstance(search_saved_memory, bool):
                        raise ValueError("Saved memory search must be on or off.")
                    if not isinstance(question, str) or not 0 < len(question.strip()) <= 12000:
                        raise ValueError("The question must contain 1 to 12,000 characters.")
                    allow_local_shortcut = (
                        not attachments and source_id is None and not search_saved_memory
                    )
                    memory_text = (
                        remember_command(question, values) if allow_local_shortcut else None
                    )
                    forget_id = (
                        forget_command(question, values, data_store().memories())
                        if allow_local_shortcut
                        and memory_command(question, values, "memory-forget")
                        else None
                    )
                    local_event_ids = data.get("local_event_ids", [])
                    if (
                        not isinstance(local_event_ids, list)
                        or len(local_event_ids) > 200
                        or any(
                            not isinstance(item, str) or not 0 < len(item) <= 80
                            for item in local_event_ids
                        )
                        or len(set(local_event_ids)) != len(local_event_ids)
                    ):
                        raise ValueError("Invalid local event capabilities.")
                    if memory_text and len(memory_text) > 1000:
                        raise ValueError("A memory must contain 1 to 1,000 characters.")
                    stored_model = "local-memory"
                    daily_command = (
                        briefing_command(question, values)
                        if allow_local_shortcut and not (memory_text or forget_id)
                        else None
                    )
                    calendar_args = (
                        calendar_request(question, client_clock)
                        if allow_local_shortcut and not (memory_text or forget_id or daily_command)
                        else None
                    )
                    if daily_command:
                        stored_model = "local-daily-briefing"
                    elif calendar_args is not None:
                        stored_model = "local-calendar"
                    elif not memory_text and not forget_id:
                        if not values["llmEnabled"] or data.get("local_only") is True:
                            raise ValueError(LLM_DISABLED)
                        client = model_provider(provider)
                        selected = next(
                            (item for item in client.catalog if item["id"] == model), None
                        )
                        if mobile_chat is not None and selected is None:
                            models = client.models()
                            if not models:
                                raise ValueError(
                                    "The selected PC model provider has no available models."
                                )
                            if not model:
                                model = models[0]["id"]
                            selected = next((item for item in models if item["id"] == model), None)
                            if selected is None:
                                raise ValueError("The configured PC model is no longer available.")
                        if selected is None:
                            raise ValueError("Load and select a model first.")
                        stored_model = model
                        if provider == "chatgpt":
                            if client.public_status().get("pending"):
                                raise ValueError("Complete or cancel sign-in first.")
                        else:
                            if any(
                                item["kind"] != "text"
                                and (item["kind"] != "image" or not selected["vision"])
                                for item in attachments
                            ):
                                raise ValueError(
                                    "This Ollama model does not support the selected attachments."
                                )
                            prefix = "ollama-cloud:" if selected["cloud"] else "ollama:"
                            stored_model = prefix + selected["name"]
                    if not CHAT_LOCK.acquire(blocking=False):
                        self.reply(409, {"error": "A response is already in progress."})
                        return
                    try:
                        if mobile_chat is not None:
                            requested = mobile_chat["conversation_id"]
                            if requested is None:
                                reset_chat()
                            elif requested != CHAT.get("conversation_id"):
                                load_conversation(requested, explicit_resume=True)
                        identifier = CHAT["conversation_id"]
                        if data.get("conversation_id") and data["conversation_id"] != identifier:
                            raise ValueError(
                                "The conversation changed in another tab. Reload before sending."
                            )
                        message_reference = (
                            data_store().message_reference(source_id)
                            if source_id is not None
                            else None
                        )
                        idle_conversation = (
                            stored_model
                            not in ("local-calendar", "local-daily-briefing", "local-memory")
                            and message_reference is None
                            and not CHAT.get("explicit_conversation_resume")
                            and data_store().conversation_is_idle(
                                identifier, values["conversationIdleMinutes"]
                            )
                        )
                        saved = data_store().messages(
                            identifier, max(200, values["contextMaxMessages"]) + 2
                        )
                        db_turn = data_store().begin_turn(
                            identifier,
                            question.strip(),
                            stored_model,
                            attachments,
                            defer_activity=idle_conversation,
                        )
                        turn_messages = [
                            m
                            for m in data_store().messages(identifier, 2)
                            if m["turn_id"] == db_turn
                        ]
                        pending = next(
                            m.get("attachments", []) for m in turn_messages if m["role"] == "user"
                        )
                        stamps = {m["role"]: m["created_at"] for m in turn_messages}
                    except Exception:
                        CHAT_LOCK.release()
                        raise
                    with CHAT_STATE_LOCK:
                        if AUTO_SUMMARY_CANCEL is not None:
                            AUTO_SUMMARY_CANCEL.set()
                        CHAT_CANCEL.clear()
                        if (
                            stored_model
                            not in (
                                "local-calendar",
                                "local-daily-briefing",
                                "local-memory",
                            )
                            and not data_store().effective_settings()["llmEnabled"]
                        ):
                            CHAT_CANCEL.set()
                        CHAT.update(
                            phase="answering",
                            question=question.strip(),
                            text="",
                            model=stored_model,
                            saved_messages=saved,
                            db_turn=db_turn,
                            automatic_conversation_from=None,
                            pending_attachments=pending,
                            question_created_at=stamps["user"],
                            answer_created_at=stamps["assistant"],
                            sources=[],
                            web_state="",
                            summary_warning="",
                            ollama_progress=None,
                            response_kind="knowledge-command" if memory_text or forget_id else None,
                            reaction=None,
                            pending_local_action=None,
                            local_error_kind="error",
                            message="Waiting for a response…",
                            first_token_seconds=None,
                            total_seconds=None,
                            turn=CHAT["turn"] + 1,
                            speakRequested=(
                                {"turnId": CHAT["turn"] + 1} if data.get("speak") is True else None
                            ),
                        )
                        turn = CHAT["turn"]
                    threading.Thread(
                        target=answer,
                        args=(
                            question.strip(),
                            model,
                            web_search,
                            location,
                            client_clock,
                            local_event_ids,
                            provider,
                            calendar_args,
                        ),
                        kwargs={
                            "local_only": bool(
                                memory_text or forget_id or calendar_args or daily_command
                            ),
                            "message_reference": message_reference,
                            "idle_conversation": idle_conversation,
                            "daily_command": daily_command,
                            "search_saved_memory": search_saved_memory,
                            "visual_context": visual_context,
                            "browser_actions": mobile_chat is None
                            and data.get("browser_actions", True) is True,
                        },
                        daemon=True,
                    ).start()
                    result = {"accepted": True, "turn": turn}
                    if mobile_chat is not None:
                        result["conversationId"] = identifier
                        result["turnId"] = db_turn
                        result["timeoutSeconds"] = values["chatTimeoutSeconds"]
                    self.reply(202, result)
                    return
                if not CHAT_LOCK.acquire(blocking=False):
                    self.reply(409, {"error": "Wait for the response to finish first."})
                    return
                try:
                    if route == "/api/auth/start":
                        location = auth().begin(
                            f"http://127.0.0.1:{self.server.server_port}/auth/callback",
                            data.get("account") or None,
                        )
                        self.reply(200, {"launch_path": location})
                    elif route == "/api/auth/logout":
                        with CHAT_STATE_LOCK:
                            if AUTO_SUMMARY_CANCEL is not None:
                                AUTO_SUMMARY_CANCEL.set()
                        message = auth().logout()
                        reset_chat()
                        self.reply(200, {"message": message})
                    elif route == "/api/auth/acknowledge":
                        auth().acknowledge()
                        self.reply(200, {"ok": True})
                    elif route == "/api/auth/cancel":
                        with auth().lock:
                            auth().pending = None
                            auth().launches = {}
                            auth().message = "Sign-in cancelled."
                        self.reply(200, {"ok": True})
                    elif route == "/api/chat/reset":
                        reset_chat()
                        self.reply(200, {"ok": True})
                    elif route == "/api/chat/open":
                        load_conversation(data.get("id", ""), explicit_resume=True)
                        self.reply(200, {"ok": True})
                    elif route == "/api/chat/rename":
                        data_store().rename(data.get("id", ""), data.get("title"))
                        self.reply(200, {"ok": True})
                    elif route == "/api/chat/delete":
                        identifier = data.get("id", "")
                        data_store().delete(identifier)
                        if CHAT.get("conversation_id") == identifier:
                            load_conversation(data_store().active())
                        self.reply(200, {"ok": True})
                    else:
                        self.reply(404, {"error": "Not found"})
                finally:
                    CHAT_LOCK.release()
            except (ValueError, ChatGPTError, StorageError) as exc:
                self.reply(400, {"error": str(exc)})
            except Exception:
                self.reply(500, {"error": "Could not complete the request. Try again."})
            return
        if route != "/api/transcribe":
            self.reply(404, {"error": "Not found"})
            return
        try:
            query = parse_qs(urlparse(self.path).query)
            defaults = data_store().effective_settings()
            if not defaults["recognitionEnabled"]:
                self.reply(409, {"error": "Speech recognition is disabled."})
                return
            model = query.get("model", [defaults["model"]])[0]
            online = model == ELEVENLABS_MODEL
            if online:
                if not secrets.compare_digest(self.headers.get("X-Local-Token", ""), APP_TOKEN):
                    self.reply(403, {"error": "Reload the page and try again."})
                    return
                if defaults["model"] != model:
                    raise ValueError("ElevenLabs speech recognition is not selected.")
                if self.headers.get("X-STT-Reference"):
                    raise ValueError("Reference recordings are only available with Whisper.")
                if not ELEVENLABS.configured():
                    raise ValueError(KEY_REQUIRED)
            device = query.get("device", [defaults["device"]])[0]
            vad = query.get("vad", [str(defaults["vad"]).lower()])[0] == "true"
            automatic = query.get("automatic", ["false"])[0] == "true"
            language = query.get(
                "language",
                [
                    defaults["communicationLanguage"]
                    if defaults["recognitionLanguage"] == "communication"
                    else defaults["recognitionLanguage"]
                ],
            )[0]
            if language not in ("cs", "en", "auto"):
                raise ValueError("Invalid transcription language.")
            quality = query.get("quality", [defaults["sttStrictness"]])[0]
            hints = (
                decode_stt_hints(self.headers.get("X-STT-Hints"))
                if automatic and not online
                else None
            )
            if quality not in QUALITY_LEVELS:
                raise ValueError("Invalid transcription strictness.")
            if not online and (model not in MODELS or device not in ("cpu", "cuda")):
                raise ValueError("Invalid model or device.")
            if online:
                device, vad = "online", False
            size = int(self.headers.get("Content-Length", "0"))
            if not 44 < size <= 2_100_000:
                raise ValueError("The recording is empty or too large (maximum 65 seconds).")
            self.connection.settimeout(15)
            data = self.rfile.read(size)
            duration = validate_wav(data)
            tuning = data_store().recognition_settings()
            reference = decode_reference(
                self.headers.get("X-STT-Reference"), duration, tuning, automatic
            )
        except (ValueError, OSError) as exc:
            self.reply(400, {"error": str(exc)})
            return
        if not JOB_LOCK.acquire(blocking=False):
            self.reply(409, {"error": "A transcription is already in progress."})
            return
        job_id = secrets.token_urlsafe(16)
        diagnostic_id = job_id if tuning["diagnosticRecording"] else None
        update(phase="loading", message="Preparing transcription…", result=None, job_id=job_id)
        threading.Thread(
            target=transcribe,
            args=(
                data,
                model,
                device,
                vad,
                automatic,
                quality,
                hints,
                language,
                tuning,
                command_context(defaults, language) if automatic and not online else None,
                diagnostic_id,
                reference,
            ),
            kwargs={"archive_id": job_id if automatic and tuning["questionArchive"] else None},
            daemon=True,
        ).start()
        self.reply(202, {"accepted": True, "job_id": job_id, "diagnostic_id": diagnostic_id})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--desktop-stdio", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--chatgpt-bridge-probe", action="store_true")
    parser.add_argument("--port", type=int, default=load_defaults()["server"]["port"])
    args = parser.parse_args()
    handler = Handler
    if args.chatgpt_bridge_probe:
        from mika.bridge_probe import BridgeProbe, handler_class

        handler = handler_class(Handler, APP_TOKEN)
    try:
        server = LocalHTTPServer(("127.0.0.1", args.port), handler)
        if args.chatgpt_bridge_probe:
            server.bridge_probe = BridgeProbe()
    except OSError as error:
        parser.exit(
            1,
            f"Could not listen on port {args.port}: {error}. Stop the existing server before restarting.\n",
        )
    server.daemon_threads = True
    args.port = server.server_port
    try:
        mobile_tls_service(args.port).restore()
    except (OSError, ValueError) as error:
        print("Could not restore the mobile HTTPS listener:", error)
    music_index_stop = threading.Event()
    schedules_stop = threading.Event()
    threading.Thread(target=watch_music_index, args=(music_index_stop,), daemon=True).start()
    try:
        GOOGLE_SYNC = GoogleCalendarSync(
            reminder_scheduler(), GOOGLE_CONNECTION, data_store().effective_settings
        )
        GOOGLE_SYNC.start()
        codex_limit_monitor()
        elevenlabs_limit_monitor()
        start_resource_services(args.port)
        ensure_chat()
        threading.Thread(target=watch_schedules, args=(schedules_stop,), daemon=True).start()
        topic_organizer().start()
        try:
            prepare_home_connection()
        except ChatGPTError:
            print(
                "Home Assistant preparation failed. Check its saved connection settings.",
                flush=True,
            )
        url = f"http://127.0.0.1:{args.port}/"
        print(
            f"\nLocal voice test: {url}\nStop: Ctrl+C. Audio stays on this computer.\n", flush=True
        )
        if args.open:
            webbrowser.open(url)
        if args.desktop_stdio:

            def desktop_control():
                # EOF also stops the owned server if its desktop parent exits unexpectedly.
                sys.stdin.readline()
                server.shutdown()

            threading.Thread(target=desktop_control, daemon=True).start()
            print(f"MIKA_DESKTOP_READY {url}", flush=True)
        if QUEST_SERVICE.record.exists():
            threading.Thread(target=QUEST_SERVICE.start, args=(args.port,), daemon=True).start()
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        music_index_stop.set()
        schedules_stop.set()
        with CHAT_STATE_LOCK:
            if AUTO_SUMMARY_CANCEL is not None:
                AUTO_SUMMARY_CANCEL.set()
        if CODEX_LIMITS is not None:
            CODEX_LIMITS.close()
        if ELEVENLABS_LIMITS is not None:
            ELEVENLABS_LIMITS.close()
        WORLD_MAP.close()
        DEVELOPMENT_TASKS.close()
        if COMPONENTS is not None:
            COMPONENTS.close()
        if NATIVE_REMINDERS is not None:
            NATIVE_REMINDERS.close()
        if GOOGLE_SYNC is not None:
            GOOGLE_SYNC.close()
        if RESOURCES is not None:
            RESOURCES.close()
        RECOGNITION.suspended = True
        RECOGNITION.close()
        if TOPICS is not None:
            TOPICS.stop()
        HOME_CONNECTION.close()
        if REMINDERS is not None:
            REMINDERS.close()
        if MOBILE_TLS is not None:
            MOBILE_TLS.stop()
        SPEECH.xtts.shutdown()
        QUEST_SERVICE.close()
        WINDOWS_MEDIA.close()
        WINDOWS_PIXY.close()
        server.server_close()
