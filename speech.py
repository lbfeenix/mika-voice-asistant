"""Offline Czech speech synthesis. Produces WAV for playback and future lip-sync."""
import io
from pathlib import Path
import re
import threading
import time
import wave

VOICE_NAMES = {"cs_CZ-kasandra-medium": "Kasandra · ženský český hlas",
               "cs_CZ-jirka-medium": "Jirka · mužský český hlas"}


class SpeechBusy(ValueError):
    pass


EMOJI = re.compile(r"(?:[#*0-9]\ufe0f?\u20e3)|[\U0001f000-\U0001faff\u2600-\u27bf\u200d\ufe0e\ufe0f\u20e3]")
EMOTICON = re.compile(r"(?<![\w:/])(?:[:;=][-^']?[)(DPpOo]|<3)(?!\w)")


def add_audio_lead_in(data):
    """Give the playback device 250 ms to open before the first speech sample.

    Piper can start speaking almost immediately. Each sentence starts a separate
    media resource, so this belongs in every WAV, not just the first answer clip.
    Keep the original PCM untouched; lip-sync reads the same padded waveform.
    """
    with wave.open(io.BytesIO(data), 'rb') as source:
        params = source.getparams()
        frames = source.readframes(source.getnframes())
    output = io.BytesIO()
    with wave.open(output, 'wb') as target:
        target.setparams(params)
        target.writeframes(b'\0' * (round(params.framerate * .25) * params.nchannels * params.sampwidth))
        target.writeframes(frames)
    return output.getvalue()


def spoken_text(text):
    # Avoid narrating formatting, raw web addresses and fenced source code.
    text = re.sub(r"```[\s\S]*?```", " Ukázka kódu je v textu. ", text)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"https?://\S+", "", text)
    text = re.sub(r"<[^>\n]+>", "", text)
    text = EMOTICON.sub(" ", EMOJI.sub(" ", text))
    text = re.sub(r"(?m)^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+)", "", text)
    text = re.sub(r"(?m)^\s*[-|: ]{3,}\s*$", "", text)
    text = re.sub(r"[*_`|]", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


class Speech:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.lock = threading.Lock()
        self.voice = None
        self.voice_id = None

    def voices(self):
        return [{"id": key, "name": name,
                 "installed": (self.directory / (key + ".onnx")).is_file()
                 and (self.directory / (key + ".onnx.json")).is_file()}
                for key, name in VOICE_NAMES.items()]

    def synthesize(self, text, voice_id, speed=1.0):
        if voice_id not in VOICE_NAMES:
            raise ValueError("Vyber jeden z dostupných českých hlasů.")
        if isinstance(speed, bool) or not isinstance(speed, (float, int)) or not .75 <= speed <= 1.3:
            raise ValueError("Rychlost čtení musí být 0,75 až 1,30.")
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 16000:
            raise ValueError("Ke čtení je potřeba text o délce 1 až 16 000 znaků.")
        has_emoji = bool(EMOJI.search(text) or EMOTICON.search(text))
        text = spoken_text(text)
        if not text or (has_emoji and not re.search(r"\w", text)):
            if has_emoji:
                # An emoji-only answer is a short silent facial cue, not an error
                # or a spoken emoji name. It follows the same playback/cancel queue.
                output = io.BytesIO()
                with wave.open(output, 'wb') as audio:
                    audio.setnchannels(1)
                    audio.setsampwidth(2)
                    audio.setframerate(16000)
                    audio.writeframes(b'\0\0' * 25600)
                return output.getvalue(), {"load_seconds": 0, "synthesis_seconds": 0, "audio_seconds": 1.6}
            raise ValueError("Text neobsahuje nic ke čtení.")
        if not self.lock.acquire(blocking=False):
            raise SpeechBusy("Předchozí hlas se ještě připravuje. Za chvilku zkus čtení znovu.")
        try:
            from piper import PiperVoice, SynthesisConfig
            path = self.directory / (voice_id + ".onnx")
            if not path.is_file() or not path.with_suffix('.onnx.json').is_file():
                raise ValueError("Hlas není stažený. Spusť setup.cmd a restartuj aplikaci.")
            started = time.perf_counter()
            if self.voice_id != voice_id:
                self.voice = None
                self.voice_id = None
                self.voice = PiperVoice.load(path, use_cuda=False)
                self.voice_id = voice_id
            loaded = time.perf_counter() - started
            started = time.perf_counter()
            output = io.BytesIO()
            with wave.open(output, 'wb') as audio:
                self.voice.synthesize_wav(text, audio, syn_config=SynthesisConfig(length_scale=1.0/speed))
            elapsed = time.perf_counter() - started
            data = add_audio_lead_in(output.getvalue())
            with wave.open(io.BytesIO(data), 'rb') as audio:
                seconds = audio.getnframes() / audio.getframerate()
            return data, {"load_seconds": round(loaded, 2), "synthesis_seconds": round(elapsed, 2),
                          "audio_seconds": round(seconds, 2)}
        finally:
            self.lock.release()
