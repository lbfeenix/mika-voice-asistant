"""Speech synthesis producing WAV for playback and lip-sync."""

import io
import base64
import contextlib
import json
from pathlib import Path
import re
import threading
import time
import wave
from mika.elevenlabs import (
    KEY_REQUIRED,
    PROVIDER as ELEVENLABS,
    TTS_MODEL,
    VOICE as ELEVENLABS_VOICE,
    effective_tts_speed,
)
from mika.elevenlabs import is_elevenlabs_voice
from mika.gemini import KEY_REQUIRED as GEMINI_KEY_REQUIRED, is_gemini_voice
from mika.voice_library import VoiceLibrary
from mika.voice_cache import VoiceCache
from mika.speech_audio_cache import MAX_AUDIO_BYTES, SpeechAudioCache, join_wav_chunks
from mika.tts_notation import normalize_notation
from mika.tts_abbreviations import normalize_abbreviations

VOICE_NAMES = {
    "cs_CZ-kasandra-medium": "Kasandra · female Czech voice",
    "cs_CZ-jirka-medium": "Jirka · male Czech voice",
    "en_US-lessac-medium": "Lessac · English (US)",
}

SYMBOLS_PATH = Path(__file__).resolve().parents[1] / "data/tts-symbols.json"
SPEECH_DISABLED = "Voice playback is disabled."


class SpeechBusy(ValueError):
    pass


EMOJI = re.compile(
    r"(?:[#*0-9]\ufe0f?\u20e3)|[\U0001f000-\U0001faff\u2600-\u27bf\u200d\ufe0e\ufe0f\u20e3]"
)
EMOTICON = re.compile(r"(?<![\w:/])(?:[:;=][-^']?[)(DPpOo]|<3)(?!\w)")
WEB_ADDRESS = re.compile(
    r"""(?:https?://|www\.)[^\s<>"'“”‘’„‚«»]+|(?:[^\W_](?:[^\W_]|-)*\.)+(?:xn--[a-z0-9-]+|[^\W\d_]{2,63})(?![\w-])(?::\d+)?(?:[/?#][^\s<>"'“”‘’„‚«»]*)?""",
    re.IGNORECASE,
)
FILE_SUFFIX = re.compile(
    r"\.(?:py|js|mjs|cjs|ts|tsx|jsx|json|md|txt|csv|wav|mp3|pdf|docx|xlsx|pptx|onnx|vrm|vrma|html|css|xml|exe|cmd|ps1|log|yaml|yml|toml|ini)$",
    re.IGNORECASE,
)
FENCE_OPENING = re.compile(r"^ {0,3}(?:`{3,}(?=[^`\r\n]*\r?$)|~{3,})", re.MULTILINE)


def speech_links(text, language):
    """Keep descriptive labels and read only the hostname of visible URLs."""
    pattern = re.compile(r"(!?)\[([^\]\n]*)\]\(")
    result, offset = [], 0
    while match := pattern.search(text, offset):
        result.extend((text[offset : match.start()], " " if match[1] else match[2]))
        depth, end = 1, match.end()
        while end < len(text) and depth:
            if text[end] == "\\":
                end += 2
                continue
            if text[end] == "(":
                depth += 1
            elif text[end] == ")":
                depth -= 1
            end += 1
        offset = min(end, len(text))
    result.append(text[offset:])
    text = re.sub(r"<(https?://[^\s<>]+)>", r"\1", "".join(result), flags=re.IGNORECASE)

    def shorten(match):
        value = match[0]
        previous = text[match.start() - 1 : match.start()] if match.start() else ""
        if previous and (previous.isalnum() or previous in "_@/\\"):
            return value
        explicit = re.match(r"(?:https?://|www\.)", value, re.IGNORECASE)
        if not explicit and not re.search(r"[/?#:]", value) and FILE_SUFFIX.search(value):
            return value
        balance = {")": 0, "]": 0, "}": 0}
        opening = {"(": ")", "[": "]", "{": "}"}
        for char in value:
            if char in opening:
                balance[opening[char]] -= 1
            elif char in balance:
                balance[char] += 1
        end = len(value)
        while end:
            char = value[end - 1]
            if char in ".,;:!?…":
                end -= 1
            elif balance.get(char, 0) > 0:
                balance[char] -= 1
                end -= 1
            else:
                break
        authority = re.split(
            r"[/?#]", re.sub(r"^https?://", "", value[:end], flags=re.I), maxsplit=1
        )[0]
        host = re.match(r"(?:\[[a-f\d:.]+\]|(?:[^\W_]|[.-])+)", authority.rsplit("@", 1)[-1], re.I)
        hostname = host[0].rstrip(".") if host else " "
        dot = " tečka " if language == "cs" else " dot "
        return hostname.replace(".", dot) + value[end:]

    return WEB_ADDRESS.sub(shorten, text)


def speech_markup(text, language):
    def prose(value):
        value = speech_links(value, language)
        value = re.sub(r"<\s*>", "", value)
        value = re.sub(
            r"""</?[A-Za-z][\w:-]*(?:\s(?:"[^"]*"|'[^']*'|[^"'<>])*)?/?>|<!--[\s\S]*?-->""",
            "",
            value,
        )
        value = re.sub(r"(?m)^\s{0,3}(?:#{1,6}\s+|>(?!\s*=?\s*[+−-]?\d)\s*|[-*+]\s+)", "", value)
        value = re.sub(r"(?m)^\s*[-|: ]{3,}\s*$", "", value)
        value = re.sub(r"(\d)\s*\*(?=\s*[+−-]?\d)", r"\1 × ", value)
        return normalize_abbreviations(value, language).translate(str.maketrans("", "", "*_`|"))

    parts, offset = [], 0
    while opening := FENCE_OPENING.search(text, offset):
        parts.append(prose(text[offset : opening.start()]))
        marker = opening[0].lstrip()
        first_line_end = text.find("\n", opening.end())
        closing = re.compile(rf"^[ \t]{{0,3}}{marker[0]}{{{len(marker)},}}[ \t]*\r?$", re.MULTILINE)
        close = closing.search(text, first_line_end + 1) if first_line_end != -1 else None
        body = ""
        if first_line_end != -1:
            body_end = close.start() if close else len(text)
            body = re.sub(r"\r?\n\Z", "", text[first_line_end + 1 : body_end])
        if "\n" in body or "\r" in body:
            parts.append(
                " The code sample is in the text. "
                if language == "en"
                else " Ukázka kódu je v textu. "
            )
        elif body.strip():
            parts.extend(("\n", speech_links(body.strip(), language), "\n"))
        offset = close.end() if close else len(text)
    parts.append(prose(text[offset:]))
    return "".join(parts)


def add_audio_lead_in(data, milliseconds=125):
    """Give the playback device the configured lead-in before speech starts.

    Piper can start speaking almost immediately. Each sentence starts a separate
    media resource, so this belongs in every WAV, not just the first answer clip.
    Keep the original PCM untouched; lip-sync reads the same padded waveform.
    """
    if type(milliseconds) is not int or not 0 <= milliseconds <= 2000:
        raise ValueError("Invalid speech lead-in duration.")
    with wave.open(io.BytesIO(data), "rb") as source:
        params = source.getparams()
        frames = source.readframes(source.getnframes())
    output = io.BytesIO()
    with wave.open(output, "wb") as target:
        target.setparams(params)
        target.writeframes(
            b"\0"
            * (round(params.framerate * milliseconds / 1000) * params.nchannels * params.sampwidth)
        )
        target.writeframes(frames)
    return output.getvalue()


def spoken_text(text, language="cs"):
    text = speech_markup(text, language)
    text = normalize_notation(text, language)
    text = EMOTICON.sub(" ", EMOJI.sub(" ", text))
    signs = json.loads(SYMBOLS_PATH.read_text(encoding="utf-8")).get(language, {})
    if signs:
        # Expand unary signs only; keep ranges, dates and list markers unchanged.
        pattern = r"(^|[\s(\[{])([" + re.escape("".join(signs)) + r"])(?=\d)"
        text = re.sub(pattern, lambda match: match[1] + signs[match[2]] + " ", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


class Speech:
    def __init__(
        self,
        directory,
        xtts=None,
        *,
        enabled=lambda: True,
        elevenlabs=None,
        gemini=None,
        audio_cache=None,
    ):
        self.directory = Path(directory)
        self.library = VoiceLibrary(self.directory)
        self.lock = threading.Lock()
        self.voice = None
        self.voice_id = None
        self.xtts = xtts
        self.elevenlabs = elevenlabs
        self.gemini = gemini
        self.cache = VoiceCache(self)
        self.audio_cache = SpeechAudioCache(audio_cache) if audio_cache is not None else None
        self.suspended = False
        self.enabled = enabled

    def check_enabled(self):
        if not self.enabled():
            raise ValueError(SPEECH_DISABLED)

    def release_resources(self):
        self.suspended = True
        if self.xtts is not None:
            self.xtts.suspended = True
            self.xtts.shutdown()
        if not self.lock.acquire(blocking=False):
            return False
        try:
            self.voice = None
            self.voice_id = None
            return True
        finally:
            self.lock.release()

    def unload_voice(self):
        if self.xtts is not None:
            self.xtts.shutdown()
        with self.lock:
            if self.xtts is not None:
                self.xtts.close()
            self.voice = None
            self.voice_id = None

    def _item(self, voice_id):
        if self.gemini is not None and is_gemini_voice(voice_id):
            return self.gemini.item(voice_id)
        if self.elevenlabs is not None and is_elevenlabs_voice(voice_id):
            match = ELEVENLABS_VOICE.fullmatch(voice_id)
            if not match:
                raise ValueError("Invalid ElevenLabs voice.")
            return {"engine": ELEVENLABS, "language": match[1]}
        if isinstance(voice_id, str) and voice_id.startswith("xtts:") and self.xtts is not None:
            return self.xtts.item(voice_id)
        self.library.item(voice_id)
        return {"engine": "piper", "language": "en" if voice_id.startswith("en_") else "cs"}

    def voices(self):
        voices = self.library.voices()
        for voice in voices:
            voice["name"] = VOICE_NAMES.get(voice["id"], voice["name"])
            voice["engine"] = "piper"
        if self.xtts is not None:
            voices.extend(self.xtts.voices())
        return voices

    def delete_voice(self, identifier):
        if not self.lock.acquire(blocking=False):
            raise SpeechBusy("The previous speech is still being generated. Try again in a moment.")
        try:

            def release():
                if self.voice_id == identifier:
                    self.voice = None
                    self.voice_id = None

            return self.library.delete(identifier, release)
        finally:
            self.lock.release()

    def _load_voice(self, voice_id, *, warmup=False):
        """Load the selected model while the caller holds the speech lock."""
        self.check_enabled()
        if self.suspended:
            raise SpeechBusy("Speech is paused to save resources.")
        engine = self._item(voice_id)["engine"]
        if engine == "xtts":
            self.voice = None
            self.voice_id = None
            result = self.xtts.prepare(voice_id, warmup=warmup)
            self.voice_id = voice_id
            return result
        if self.xtts is not None:
            self.xtts.close()
        if engine == "gemini":
            self.voice = None
            self.voice_id = None
            if not self.gemini.key():
                raise ValueError(GEMINI_KEY_REQUIRED)
            return None
        if engine == ELEVENLABS:
            self.voice = None
            self.voice_id = None
            if not self.elevenlabs.configured():
                raise ValueError(KEY_REQUIRED)
            return None
        from piper_tts import PiperVoice

        path = self.directory / (voice_id + ".onnx")
        if not path.is_file() or not path.with_suffix(".onnx.json").is_file():
            raise ValueError("The voice is not installed. Run setup.cmd and restart the app.")
        if self.voice_id != voice_id:
            self.voice = None
            self.voice_id = None
            self.voice = PiperVoice.load(path, use_cuda=False)
            self.voice_id = voice_id

    def prepare(self, voice_id):
        """Preload a voice without generating or playing audio."""
        self._item(voice_id)
        if not self.lock.acquire(blocking=False):
            raise SpeechBusy("The previous speech is still being generated. Try again in a moment.")
        try:
            started = time.perf_counter()
            result = self._load_voice(voice_id, warmup=True)
            elapsed = time.perf_counter() - started
            if result is not None:
                warmup = result.get("warmup_seconds", 0)
                return {
                    "load_seconds": round(max(0, elapsed - warmup), 2),
                    "warmup_seconds": warmup,
                }
            return {"load_seconds": round(elapsed, 2)}
        finally:
            self.lock.release()

    def _audio_cache_entry(
        self,
        item,
        voice_id,
        text,
        original,
        speed,
        lead_in_ms,
        model,
        voice_name,
        *,
        streaming=False,
    ):
        if type(lead_in_ms) is not int or not 0 <= lead_in_ms <= 2000:
            return None, None
        engine = item["engine"]
        settings = {
            "engine": engine,
            "language": item["language"],
            "leadInMs": lead_in_ms,
            "speed": float(speed),
            "text": text,
            "voiceId": voice_id,
        }
        try:
            if engine == ELEVENLABS:
                speed = effective_tts_speed(model, speed)
                settings.update(model=model, speed=float(speed) if speed is not None else None)
            elif engine == "gemini":
                settings.update(model=item["model"], speaker=item["speaker"])
            elif engine == "xtts":
                settings.update(self.xtts.audio_model_identity(), speaker=item["speaker"])
                settings["streaming"] = streaming
                voice_name = item["name"]
            else:
                voice = self.library.item(voice_id)
                model_files = {}
                for suffix in (".onnx", ".onnx.json"):
                    filename = voice_id + suffix
                    stat = (self.directory / filename).stat()
                    model_files[filename] = (stat.st_size, stat.st_mtime_ns)
                settings.update(model=voice_id, modelFiles=model_files)
                voice_name = VOICE_NAMES.get(voice_id, voice["name"])
        except OSError:
            return None, None
        key = self.audio_cache.key(settings)
        description = settings.copy()
        if original != text:
            description["originalText"] = original
        if isinstance(voice_name, str) and 0 < len(voice_name) <= 256:
            description["voiceName"] = voice_name
        return key, description

    def synthesize(
        self,
        text,
        voice_id,
        speed=1.0,
        lead_in_ms=125,
        *,
        elevenlabs_model=TTS_MODEL,
        cache_audio=False,
        voice_name=None,
    ):
        self.check_enabled()
        item = self._item(voice_id)
        if (
            isinstance(speed, bool)
            or not isinstance(speed, (float, int))
            or not 0.5 <= speed <= 1.5
        ):
            raise ValueError("Speech speed must be between 0.5 and 1.5.")
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 16000:
            raise ValueError("Speech requires 1 to 16,000 characters of text.")
        has_emoji = bool(EMOJI.search(text) or EMOTICON.search(text))
        original = text
        text = spoken_text(text, item["language"])
        if not text or (has_emoji and not re.search(r"\w", text)):
            if has_emoji:
                # An emoji-only answer is a short silent facial cue, not an error
                # or a spoken emoji name. It follows the same playback/cancel queue.
                output = io.BytesIO()
                with wave.open(output, "wb") as audio:
                    audio.setnchannels(1)
                    audio.setsampwidth(2)
                    audio.setframerate(16000)
                    audio.writeframes(b"\0\0" * 25600)
                return output.getvalue(), {
                    "load_seconds": 0,
                    "synthesis_seconds": 0,
                    "audio_seconds": 1.6,
                }
            raise ValueError("There is nothing to read in this text.")
        if not self.lock.acquire(blocking=False):
            raise SpeechBusy("The previous speech is still being generated. Try again in a moment.")
        try:
            self.check_enabled()
            if self.suspended:
                raise SpeechBusy("Speech is paused to save resources.")
            key = None
            if cache_audio and self.audio_cache is not None:
                key, description = self._audio_cache_entry(
                    item, voice_id, text, original, speed, lead_in_ms, elevenlabs_model, voice_name
                )
                if key and (cached := self.audio_cache.read(key)) is not None:
                    self.check_enabled()
                    return cached
            started = time.perf_counter()
            self._load_voice(voice_id)
            loaded = time.perf_counter() - started
            started = time.perf_counter()
            if item["engine"] == "xtts":
                raw_audio = self.xtts.synthesize(text, voice_id, speed)
            elif item["engine"] == "gemini":
                raw_audio = self.gemini.synthesize(text, voice_id, speed)
            elif item["engine"] == ELEVENLABS:
                raw_audio = self.elevenlabs.synthesize(
                    text, voice_id, speed, model=elevenlabs_model
                )
            else:
                from piper_tts import SynthesisConfig

                output = io.BytesIO()
                with wave.open(output, "wb") as audio:
                    self.voice.synthesize_wav(
                        text, audio, syn_config=SynthesisConfig(length_scale=1.0 / speed)
                    )
                raw_audio = output.getvalue()
            self.check_enabled()
            elapsed = time.perf_counter() - started
            data = add_audio_lead_in(raw_audio, lead_in_ms)
            with wave.open(io.BytesIO(data), "rb") as audio:
                seconds = audio.getnframes() / audio.getframerate()
            if key:
                self.audio_cache.store_clip(cache_audio, key, description, data)
            return data, {
                "load_seconds": round(loaded, 2),
                "synthesis_seconds": round(elapsed, 2),
                "audio_seconds": round(seconds, 2),
            }
        finally:
            self.lock.release()

    def stream(self, text, voice_id, speed=1.0, lead_in_ms=125, *, cache_audio=False):
        self.check_enabled()
        if self.suspended:
            raise SpeechBusy("Speech is paused to save resources.")
        item = self._item(voice_id)
        if item["engine"] != "xtts":
            raise ValueError("Audio streaming is only available for XTTS voices.")
        if type(speed) not in (int, float) or not 0.5 <= speed <= 1.5:
            raise ValueError("Speech speed must be between 0.5 and 1.5.")
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 16000:
            raise ValueError("Speech requires 1 to 16,000 characters of text.")
        cleaned = spoken_text(text, item["language"])
        if not re.search(r"\w", cleaned):
            # Emoji-only facial cues keep the existing short silent WAV path.
            audio, metrics = self.synthesize(text, voice_id, speed, lead_in_ms)
            yield {
                "ok": True,
                "event": "audio",
                "wav": base64.b64encode(audio).decode("ascii"),
                **metrics,
            }
            yield {"ok": True, "event": "done", "synthesis_seconds": 0}
            return
        if not self.lock.acquire(blocking=False):
            raise SpeechBusy("The previous speech is still being generated. Try again in a moment.")
        try:
            self.check_enabled()
            if self.suspended:
                raise SpeechBusy("Speech is paused to save resources.")
            key = None
            if cache_audio and self.audio_cache is not None:
                key, description = self._audio_cache_entry(
                    item, voice_id, cleaned, text, speed, lead_in_ms, None, None, streaming=True
                )
                if key and (cached := self.audio_cache.read(key)) is not None:
                    self.check_enabled()
                    data, metrics = cached
                    yield {
                        "ok": True,
                        "event": "audio",
                        "wav": base64.b64encode(data).decode("ascii"),
                        **metrics,
                    }
                    self.check_enabled()
                    yield {"ok": True, "event": "done", "synthesis_seconds": 0}
                    return
            self.voice = None
            self.voice_id = voice_id
            first = True
            chunks = []
            chunk_bytes = 0
            with contextlib.closing(self.xtts.stream(cleaned, voice_id, speed)) as packets:
                for packet in packets:
                    self.check_enabled()
                    if packet["event"] == "audio":
                        audio = packet["audio"]
                        if first:
                            audio = add_audio_lead_in(audio, lead_in_ms)
                            first = False
                        if key:
                            chunk_bytes += len(audio)
                            if chunk_bytes <= MAX_AUDIO_BYTES:
                                chunks.append(audio)
                            else:
                                key = None
                                chunks.clear()
                        packet = {name: value for name, value in packet.items() if name != "audio"}
                        packet["wav"] = base64.b64encode(audio).decode("ascii")
                    elif packet["event"] == "done" and key and chunks:
                        self.audio_cache.store_clip(
                            cache_audio, key, description, join_wav_chunks(chunks)
                        )
                    yield packet
        finally:
            self.lock.release()
