"""Offline speech synthesis. Produces WAV for playback and future lip-sync."""

import io
import base64
import contextlib
import json
from pathlib import Path
import re
import threading
import time
import wave
from mika.voice_library import VoiceLibrary
from mika.voice_cache import VoiceCache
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


def speech_links(text):
    """Keep descriptive link labels and remove URL bodies without eating prose."""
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
    text = "".join(result)

    def remove(match):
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
        return " " + value[end:]

    return WEB_ADDRESS.sub(remove, text)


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
    # Avoid narrating formatting, raw web addresses and fenced source code.
    text = re.sub(
        r"```[\s\S]*?```",
        (" The code sample is in the text. " if language == "en" else " Ukázka kódu je v textu. "),
        text,
    )
    text = speech_links(text)
    text = re.sub(r"<\s*>", "", text)
    text = re.sub(r"</?[A-Za-z][\w:-]*(?:\s[^>\n]*)?/?>|<!--[\s\S]*?-->", "", text)
    text = re.sub(r"(?m)^\s{0,3}(?:#{1,6}\s+|>(?!\s*=?\s*[+−-]?\d)\s*|[-*+]\s+)", "", text)
    text = re.sub(r"(?m)^\s*[-|: ]{3,}\s*$", "", text)
    text = re.sub(r"(\d)\s*\*(?=\s*[+−-]?\d)", r"\1 × ", text)
    text = normalize_abbreviations(text, language)
    text = re.sub(r"[*_`|]", "", text)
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
    def __init__(self, directory, xtts=None, *, enabled=lambda: True):
        self.directory = Path(directory)
        self.library = VoiceLibrary(self.directory)
        self.lock = threading.Lock()
        self.voice = None
        self.voice_id = None
        self.xtts = xtts
        self.cache = VoiceCache(self)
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
        if self._item(voice_id)["engine"] == "xtts":
            self.voice = None
            self.voice_id = None
            result = self.xtts.prepare(voice_id, warmup=warmup)
            self.voice_id = voice_id
            return result
        if self.xtts is not None:
            self.xtts.close()
        from piper import PiperVoice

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

    def synthesize(self, text, voice_id, speed=1.0, lead_in_ms=125):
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
            started = time.perf_counter()
            self._load_voice(voice_id)
            loaded = time.perf_counter() - started
            started = time.perf_counter()
            if item["engine"] == "xtts":
                raw_audio = self.xtts.synthesize(text, voice_id, speed)
            else:
                from piper import SynthesisConfig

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
            return data, {
                "load_seconds": round(loaded, 2),
                "synthesis_seconds": round(elapsed, 2),
                "audio_seconds": round(seconds, 2),
            }
        finally:
            self.lock.release()

    def stream(self, text, voice_id, speed=1.0, lead_in_ms=125):
        self.check_enabled()
        if self.suspended:
            raise SpeechBusy("Speech is paused to save resources.")
        if self._item(voice_id)["engine"] != "xtts":
            raise ValueError("Audio streaming is only available for XTTS voices.")
        if type(speed) not in (int, float) or not 0.5 <= speed <= 1.5:
            raise ValueError("Speech speed must be between 0.5 and 1.5.")
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 16000:
            raise ValueError("Speech requires 1 to 16,000 characters of text.")
        cleaned = spoken_text(text, self._item(voice_id)["language"])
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
            self.voice = None
            self.voice_id = voice_id
            first = True
            with contextlib.closing(self.xtts.stream(cleaned, voice_id, speed)) as packets:
                for packet in packets:
                    self.check_enabled()
                    if packet["event"] == "audio":
                        audio = packet["audio"]
                        if first:
                            audio = add_audio_lead_in(audio, lead_in_ms)
                            first = False
                        packet = {key: value for key, value in packet.items() if key != "audio"}
                        packet["wav"] = base64.b64encode(audio).decode("ascii")
                    yield packet
        finally:
            self.lock.release()
