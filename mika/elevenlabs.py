"""Server-side access to ElevenLabs speech and account information."""

import hashlib
import io
import json
import os
import re
import secrets
import threading
import time
import wave
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException, HTTPSConnection
from pathlib import Path
from urllib.parse import urlencode

from mika.chatgpt import ConnectionError as StorageError, protect, write_atomic
from mika.name_order import name_sort_key
from mika.online_policy import ONLINE_DISABLED

PROVIDER = "elevenlabs"
VOICE_PREFIX = PROVIDER + ":"
TTS_MODEL = "eleven_flash_v2_5"
TTS_MODELS = {
    TTS_MODEL,
    "eleven_multilingual_v2",
    "eleven_v3",
    "eleven_v3_conversational",
    "eleven_v4",
    "eleven_v4_turbo",
}
TTS_SPEED_MODELS = {TTS_MODEL, "eleven_multilingual_v2"}
STT_MODEL = "scribe_v3"
VOICE_ID = re.compile(r"[A-Za-z0-9_-]{1,80}")
VOICE = re.compile(r"elevenlabs:(cs|en):([A-Za-z0-9_-]{1,80})")
MAX_RESPONSE = 24 * 1024 * 1024
KEY_REQUIRED = "Set an ElevenLabs API key in voice settings first."


class ElevenLabsError(ValueError):
    def __init__(self, message, codes=()):
        super().__init__(message)
        self.codes = codes


def is_elevenlabs_voice(voice):
    return isinstance(voice, str) and voice.startswith(VOICE_PREFIX)


def effective_tts_speed(model, speed):
    if not isinstance(model, str) or model not in TTS_MODELS:
        raise ElevenLabsError("Invalid ElevenLabs speech model.")
    return min(1.2, max(0.7, speed)) if model in TTS_SPEED_MODELS else None


def _validate_key(key):
    if (
        not isinstance(key, str)
        or len(key) > 512
        or any(not 33 <= ord(char) <= 126 for char in key)
    ):
        raise ElevenLabsError("Invalid ElevenLabs API key.")
    return key


class ElevenLabs:
    def __init__(self, directory, *, online_allowed=lambda: True):
        self.online_allowed = online_allowed
        self.path = Path(directory) / "elevenlabs.dpapi"
        self.lock = threading.RLock()
        self._plan = None

    def key(self):
        with self.lock:
            try:
                key = protect(self.path.read_bytes(), decrypt=True).decode("ascii")
            except FileNotFoundError:
                key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
            except (OSError, StorageError, UnicodeError) as exc:
                raise ElevenLabsError("Could not read the saved ElevenLabs API key.") from exc
        return _validate_key(key)

    def save_key(self, key):
        _validate_key(key)
        with self.lock:
            if key:
                try:
                    write_atomic(self.path, protect(key.encode("ascii")))
                except StorageError as exc:
                    raise ElevenLabsError(
                        "Could not securely save the ElevenLabs API key."
                    ) from exc
            else:
                self.path.unlink(missing_ok=True)

    def configured(self):
        return bool(self.key())

    def _request(self, method, path, body=None, content_type=None, *, key=None):

        if not self.online_allowed():
            raise ElevenLabsError(ONLINE_DISABLED)
        key = self.key() if key is None else key
        if not key:
            raise ElevenLabsError(KEY_REQUIRED)
        headers = {"xi-api-key": key}
        if content_type:
            headers["Content-Type"] = content_type
        connection = HTTPSConnection("api.elevenlabs.io", timeout=20)
        try:
            connection.request(method, path, body, headers)
            response = connection.getresponse()
            if not 200 <= response.status < 300:
                try:
                    detail = json.loads(response.read(8192)).get("detail", {})
                    codes = (detail.get("code"), detail.get("status"))
                except (ValueError, AttributeError):
                    codes = ()
                if "paid_plan_required" in codes:
                    message = "This ElevenLabs feature requires a paid plan."
                elif "quota_exceeded" in codes or response.status == 402:
                    message = "ElevenLabs credits are exhausted. Choose a local voice or Whisper."
                elif "missing_permissions" in codes and path.startswith("/v2/voices?"):
                    message = "The ElevenLabs API key needs Voices Read permission to load voices."
                elif response.status == 429:
                    message = "ElevenLabs is busy. Try again shortly."
                elif response.status in (401, 403):
                    message = "ElevenLabs refused access. Check the API key and its permissions."
                else:
                    message = "ElevenLabs could not complete the request."
                raise ElevenLabsError(message, codes)
            data = response.read(MAX_RESPONSE + 1)
            if len(data) > MAX_RESPONSE:
                raise ElevenLabsError("The ElevenLabs response is too large.")
            return data
        except (OSError, HTTPException) as exc:
            raise ElevenLabsError(
                "Could not reach ElevenLabs. Check your internet connection."
            ) from exc
        finally:
            connection.close()

    def _json(self, *args, **kwargs):
        try:
            result = json.loads(self._request(*args, **kwargs))
        except ElevenLabsError:
            raise
        except ValueError as exc:
            raise ElevenLabsError("ElevenLabs returned an invalid response.") from exc
        if not isinstance(result, dict):
            raise ElevenLabsError("ElevenLabs returned an invalid response.")
        return result

    def _plan_path(self):
        return self.path.with_name("elevenlabs-plan.json")

    def _remember_tier(self, key, tier):
        record = {"key_hash": hashlib.sha256(key.encode("ascii")).hexdigest(), "tier": tier}
        with self.lock:
            if self.key() != key or record == self._plan:
                return
            self._plan = record
            try:
                write_atomic(self._plan_path(), json.dumps(record).encode())
            except OSError:
                pass

    def _tier(self, key):
        with self.lock:
            if self._plan is None:
                try:
                    record = json.loads(self._plan_path().read_bytes())
                except (OSError, ValueError):
                    record = None
                self._plan = record if isinstance(record, dict) else {}
            if self._plan.get("key_hash") == hashlib.sha256(key.encode("ascii")).hexdigest():
                return self._plan.get("tier")
        return None

    def _parse_subscription(self, result, key):
        tier = result.get("tier")
        if not isinstance(tier, str) or not re.fullmatch(r"[a-z][a-z0-9_-]{0,40}", tier):
            tier = None
        if tier:
            self._remember_tier(key, tier)
        used, limit = result.get("character_count"), result.get("character_limit")
        balance = None
        if type(used) is int and type(limit) is int and min(used, limit) >= 0:
            balance = {"remaining": max(0, limit - used), "limit": limit}
            reset = result.get("next_character_count_reset_unix")
            if type(reset) is int and 0 < reset < 253402300800:
                balance["resetsAt"] = reset
        return tier, balance

    def _subscription(self, key):
        return self._parse_subscription(self._json("GET", "/v1/user/subscription", key=key), key)

    def limits(self):
        key = self.key()
        if not key:
            return None, None
        user = self._json("GET", "/v1/user", key=key)
        identity = user.get("workspace_id") or user.get("user_id") or key
        if not isinstance(identity, str):
            identity = key
        account = hashlib.sha256(identity.encode()).hexdigest()
        subscription = user.get("subscription")
        _, balance = self._parse_subscription(
            subscription if isinstance(subscription, dict) else {}, key
        )
        return account, balance

    def credits(self, *, key=None):
        _, balance = self._subscription(self.key() if key is None else key)
        if balance is None:
            raise ElevenLabsError("ElevenLabs did not report a credit balance.")
        return balance

    def check_permissions(self):
        key = self.key()
        if not key:
            raise ElevenLabsError(KEY_REQUIRED)

        def verify(request, expected_error=None):
            try:
                return "available", request()
            except ElevenLabsError as error:
                if "missing_permissions" in error.codes:
                    return "missing", None
                if expected_error and expected_error in error.codes:
                    return "available", None
                return "unverified", None

        # These requests pass endpoint authorization and stop at input validation.
        # Neither request contains audio or text that could be processed and billed.
        stt_fields = f'--mika\r\nContent-Disposition: form-data; name="model_id"\r\n\r\n{STT_MODEL}\r\n--mika--\r\n'
        tts_body = json.dumps({"text": "", "model_id": TTS_MODEL}).encode()
        with ThreadPoolExecutor(max_workers=4) as checks:
            pending = {
                "speech_to_text": checks.submit(
                    verify,
                    lambda: self._request(
                        "POST",
                        "/v1/speech-to-text",
                        stt_fields.encode(),
                        "multipart/form-data; boundary=mika",
                        key=key,
                    ),
                    "invalid_parameters",
                ),
                "text_to_speech": checks.submit(
                    verify,
                    lambda: self._request(
                        "POST",
                        "/v1/text-to-speech/mika" + secrets.token_hex(8),
                        tts_body,
                        "application/json",
                        key=key,
                    ),
                    "voice_not_found",
                ),
                "user_read": checks.submit(verify, lambda: self._subscription(key)),
                "voices_read": checks.submit(
                    verify, lambda: self._json("GET", "/v2/voices?page_size=1", key=key)
                ),
            }
            results = {scope: future.result() for scope, future in pending.items()}
        tier, balance = results["user_read"][1] or (None, None)
        return {
            "permissions": {scope: result[0] for scope, result in results.items()},
            "credits": balance,
            "tier": tier,
        }

    def voices(self, language):
        if language not in ("cs", "en"):
            raise ElevenLabsError("Invalid speech language.")
        key = self.key()
        tier = self._tier(key)
        query = {
            "include_custom_rates": "false",
            "include_live_moderated": "false",
            "page_size": 100,
        }
        voices = {}
        seen = set()
        now = time.time()
        while True:
            result = self._json("GET", "/v2/voices?" + urlencode(query), key=key)
            items = result.get("voices")
            if not isinstance(items, list):
                raise ElevenLabsError("ElevenLabs returned an invalid voice list.")
            for item in items:
                if not isinstance(item, dict):
                    continue
                sharing = item.get("sharing")
                copied = isinstance(sharing, dict) and sharing.get("status") == "copied"
                if copied and item.get("is_bookmarked") is False:
                    continue
                disabled_at = sharing.get("disable_at_unix") if isinstance(sharing, dict) else None
                if type(disabled_at) in (int, float) and 0 < disabled_at <= now:
                    continue
                identifier, name = item.get("voice_id"), item.get("name")
                if (
                    isinstance(identifier, str)
                    and VOICE_ID.fullmatch(identifier)
                    and isinstance(name, str)
                    and name.strip()
                ):
                    voice = {
                        "id": f"{VOICE_PREFIX}{language}:{identifier}",
                        "name": name.strip(),
                        "language": language,
                        "engine": PROVIDER,
                        "installed": True,
                        "system": item.get("category") == "premade",
                    }
                    if copied and tier in (None, "free"):
                        voice["selectable"] = False
                        voice["unavailability"] = (
                            "Requires a paid ElevenLabs plan"
                            if tier == "free"
                            else "Check your ElevenLabs plan in Integrations"
                        )
                    voices[identifier] = voice
            if not result.get("has_more"):
                break
            token = result.get("next_page_token")
            if not isinstance(token, str) or not token or token in seen or len(seen) >= 20:
                raise ElevenLabsError("ElevenLabs returned an incomplete voice list.")
            seen.add(token)
            query["next_page_token"] = token
        return sorted(
            voices.values(),
            key=lambda voice: (not voice["system"], name_sort_key(voice["name"]), voice["id"]),
        )

    def synthesize(self, text, voice, speed, *, model=TTS_MODEL):
        match = VOICE.fullmatch(voice)
        if not match:
            raise ElevenLabsError("Invalid ElevenLabs voice.")
        speed = effective_tts_speed(model, speed)
        language, identifier = match.groups()
        body = {"text": text, "model_id": model}
        if model != "eleven_multilingual_v2":
            body["language_code"] = language
        if speed is not None:
            body["voice_settings"] = {"speed": speed}
        pcm = self._request(
            "POST",
            f"/v1/text-to-speech/{identifier}?output_format=pcm_24000",
            json.dumps(body).encode(),
            "application/json",
        )
        if not pcm or len(pcm) % 2:
            raise ElevenLabsError("ElevenLabs returned invalid audio.")
        output = io.BytesIO()
        with wave.open(output, "wb") as audio:
            audio.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
            audio.writeframes(pcm)
        return output.getvalue()

    def transcribe(self, audio, language):
        result = self.transcribe_details(audio, language)
        text = result.get("text")
        if not isinstance(text, str):
            raise ElevenLabsError("ElevenLabs returned an invalid transcript.")
        detected = result.get("language_code")
        if not isinstance(detected, str) or not detected:
            detected = language
        return text.strip(), {"ces": "cs", "cze": "cs", "eng": "en"}.get(detected, detected)

    def transcribe_details(self, audio, language, *, events=False):
        fields = {"model_id": STT_MODEL, "tag_audio_events": "true" if events else "false"}
        if language in ("cs", "en"):
            fields["language_code"] = language
        boundary = secrets.token_hex(24)
        prefix = "".join(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
            for name, value in fields.items()
        )
        prefix += (
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
            'filename="recording.wav"\r\nContent-Type: audio/wav\r\n\r\n'
        )
        body = prefix.encode() + audio + f"\r\n--{boundary}--\r\n".encode()
        return self._json(
            "POST", "/v1/speech-to-text", body, f"multipart/form-data; boundary={boundary}"
        )
