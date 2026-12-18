"""Gemini Developer API speech synthesis for free-tier projects."""

import base64
import io
import json
import re
import threading
import wave
from http.client import HTTPException, HTTPSConnection
from pathlib import Path

from mika.chatgpt import ConnectionError as StorageError, protect, write_atomic
from mika.online_policy import ONLINE_DISABLED

MODELS = {
    "flash25": "gemini-2.5-flash-preview-tts",
    "flash31": "gemini-3.1-flash-tts-preview",
    "flash": "gemini-3.8-flash-tts",
    "lite": "gemini-3.8-flash-lite-tts",
}
LEGACY_MODELS = {MODELS["flash25"], MODELS["flash31"]}
VOICE = re.compile(r"gemini:(cs|en):([a-z0-9]+):([A-Za-z0-9_-]{1,80})")
MAX_RESPONSE = 64 * 1024 * 1024
KEY_REQUIRED = "Save a Gemini API key from a free-tier project first."
GEMINI_DISABLED = "Gemini is temporarily disabled for legal reasons."


def rate_limit_message(response, model):
    try:
        message = json.loads(response.read(8192))["error"]["message"]
    except (ValueError, KeyError, TypeError):
        message = ""
    if isinstance(message, str):
        match = re.search(
            r"limit: (\d+) requests per (day|minute) on Free Tier\).*?retry in ([0-9hms]+)",
            message,
            re.IGNORECASE,
        )
        if match:
            limit, period, retry = match.groups()
            if period.lower() == "day":
                return f"Gemini daily limit of {limit} requests for {model} reached. Try again in {retry}."
            return f"Gemini minute limit of {limit} requests for {model} reached. Try again in {retry}."
    return "Gemini free-tier quota reached or service busy. Try a local voice."


def is_gemini_voice(voice):
    return isinstance(voice, str) and voice.startswith("gemini:")


class Gemini:
    def __init__(self, directory, *, online_allowed=lambda: True, enabled=lambda: True):
        self.online_allowed = online_allowed
        self.enabled = enabled
        self.path = Path(directory) / "gemini.dpapi"
        self.lock = threading.RLock()
        self.catalog = json.loads(
            (Path(__file__).resolve().parents[1] / "data/gemini-voices.json").read_text(
                encoding="utf-8"
            )
        )

    def require_enabled(self):
        if not self.enabled():
            raise ValueError(GEMINI_DISABLED)

    def key(self):
        with self.lock:
            try:
                return protect(self.path.read_bytes(), decrypt=True).decode("ascii")
            except FileNotFoundError:
                return ""
            except (OSError, StorageError, UnicodeError) as exc:
                raise ValueError("Could not read the saved Gemini API key.") from exc

    def save_key(self, key):
        self.require_enabled()
        if not isinstance(key, str) or len(key) > 512 or any(not 33 <= ord(c) <= 126 for c in key):
            raise ValueError("Invalid Gemini API key.")
        with self.lock:
            if key:
                try:
                    write_atomic(self.path, protect(key.encode("ascii")))
                except StorageError as exc:
                    raise ValueError("Could not securely save the Gemini API key.") from exc
            else:
                self.path.unlink(missing_ok=True)

    def item(self, identifier):
        self.require_enabled()
        match = VOICE.fullmatch(identifier)
        if not match or match[2] not in MODELS or match[3] not in self.catalog:
            raise ValueError("Invalid Gemini voice.")
        return {
            "engine": "gemini",
            "language": match[1],
            "model": MODELS[match[2]],
            "speaker": match[3],
        }

    def voices(self, language):
        self.require_enabled()
        if language not in ("cs", "en"):
            raise ValueError("Invalid voice language.")
        return [
            {
                "id": f"gemini:{language}:{variant}:{name}",
                "name": f"{name} · {description}",
                "model": model,
                "speaker": name,
                "engine": "gemini",
                "language": language,
                "installed": True,
                "system": True,
            }
            for name, description in self.catalog.items()
            for variant, model in MODELS.items()
        ]

    def synthesize(self, text, voice, speed):
        self.require_enabled()

        if not self.online_allowed():
            raise ValueError(ONLINE_DISABLED)
        item = self.item(voice)
        key = self.key()
        if not key:
            raise ValueError(KEY_REQUIRED)
        style = "Natural conversational delivery."
        if speed != 1:
            style += f" Speak at approximately {speed:g} times normal speed."
        legacy = item["model"] in LEGACY_MODELS
        if legacy:
            path = f"/v1beta/models/{item['model']}:generateContent"
            body = {
                "contents": [
                    {"parts": [{"text": f"{style} Read aloud exactly the following text:\n{text}"}]}
                ],
                "generationConfig": {
                    "responseModalities": ["AUDIO"],
                    "speechConfig": {
                        "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": item["speaker"]}}
                    },
                },
            }
        else:
            path = "/v1beta/interactions"
            body = {
                "model": item["model"],
                "store": False,
                "input": [
                    {
                        "type": "user_input",
                        "content": [
                            {
                                "type": "text",
                                "text": text,
                                "annotations": [{"type": "speech_metadata", "style": style}],
                            }
                        ],
                    }
                ],
                "response_format": {"type": "audio", "mime_type": "audio/wav"},
                "generation_config": {"speech_config": [{"voice": item["speaker"]}]},
            }
        connection = HTTPSConnection("generativelanguage.googleapis.com", timeout=120)
        try:
            connection.request(
                "POST",
                path,
                json.dumps(body).encode(),
                {"x-goog-api-key": key, "Content-Type": "application/json"},
            )
            response = connection.getresponse()
            if response.status == 429:
                raise ValueError(rate_limit_message(response, item["model"]))
            if response.status == 404:
                raise ValueError(f"Gemini model {item['model']} is no longer available.")
            if response.status in (401, 403):
                raise ValueError(
                    "Gemini refused access. Check the API key and project permissions."
                )
            if not 200 <= response.status < 300:
                raise ValueError(f"Gemini speech request failed (HTTP {response.status}).")
            raw = response.read(MAX_RESPONSE + 1)
            if len(raw) > MAX_RESPONSE:
                raise ValueError("The Gemini audio response is too large.")
        except (OSError, HTTPException) as exc:
            raise ValueError("Could not reach Gemini. Check your internet connection.") from exc
        finally:
            connection.close()
        try:
            result = json.loads(raw)
            if legacy:
                for candidate in result.get("candidates", []):
                    for part in candidate.get("content", {}).get("parts", []):
                        inline = part.get("inlineData", {})
                        if inline.get("mimeType", "").lower().startswith("audio/"):
                            audio = base64.b64decode(inline["data"], validate=True)
                            return self.legacy_wav(audio, inline["mimeType"])
            else:
                for step in result.get("steps", []):
                    if step.get("type") != "model_output":
                        continue
                    for content in step.get("content", []):
                        if content.get("type") == "audio":
                            audio = base64.b64decode(content["data"], validate=True)
                            with wave.open(io.BytesIO(audio), "rb") as wav:
                                if not wav.getnframes():
                                    raise ValueError("Empty audio.")
                            return audio
        except (ValueError, KeyError, TypeError, AttributeError, EOFError, wave.Error) as exc:
            raise ValueError("Gemini returned invalid speech audio.") from exc
        raise ValueError("Gemini returned no speech audio.")

    @staticmethod
    def legacy_wav(audio, mime_type):
        if audio.startswith(b"RIFF"):
            with wave.open(io.BytesIO(audio), "rb") as wav:
                if not wav.getnframes():
                    raise ValueError("Empty audio.")
            return audio
        if not mime_type.lower().startswith("audio/l16") or not audio or len(audio) % 2:
            raise ValueError("Invalid PCM audio.")
        rate = re.search(r"(?:^|;)\s*rate=(\d+)", mime_type, re.IGNORECASE)
        sample_rate = int(rate[1]) if rate else 24000
        if not 8000 <= sample_rate <= 48000:
            raise ValueError("Invalid audio sample rate.")
        output = io.BytesIO()
        with wave.open(output, "wb") as wav:
            wav.setparams((1, 2, sample_rate, 0, "NONE", "not compressed"))
            wav.writeframes(audio)
        return output.getvalue()
