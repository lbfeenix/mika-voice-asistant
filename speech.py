"""Offline speech synthesis. Produces WAV for playback and future lip-sync."""
import io
from pathlib import Path
import re
import threading
import time
import wave
from voice_library import VoiceLibrary
from voice_cache import VoiceCache

VOICE_NAMES = {"cs_CZ-kasandra-medium": "Kasandra · female Czech voice",
               "cs_CZ-jirka-medium": "Jirka · male Czech voice",
               "en_US-lessac-medium": "Lessac · English (US)"}


class SpeechBusy(ValueError):
    pass


EMOJI = re.compile(r"(?:[#*0-9]\ufe0f?\u20e3)|[\U0001f000-\U0001faff\u2600-\u27bf\u200d\ufe0e\ufe0f\u20e3]")
EMOTICON = re.compile(r"(?<![\w:/])(?:[:;=][-^']?[)(DPpOo]|<3)(?!\w)")


def add_audio_lead_in(data, milliseconds=250):
    """Give the playback device the configured lead-in before speech starts.

    Piper can start speaking almost immediately. Each sentence starts a separate
    media resource, so this belongs in every WAV, not just the first answer clip.
    Keep the original PCM untouched; lip-sync reads the same padded waveform.
    """
    if type(milliseconds) is not int or not 0 <= milliseconds <= 2000:
        raise ValueError('Invalid speech lead-in duration.')
    with wave.open(io.BytesIO(data), 'rb') as source:
        params = source.getparams()
        frames = source.readframes(source.getnframes())
    output = io.BytesIO()
    with wave.open(output, 'wb') as target:
        target.setparams(params)
        target.writeframes(b'\0' * (round(params.framerate * milliseconds / 1000) * params.nchannels * params.sampwidth))
        target.writeframes(frames)
    return output.getvalue()


def spoken_text(text, language='cs'):
    # Avoid narrating formatting, raw web addresses and fenced source code.
    text = re.sub(r"```[\s\S]*?```", (" The code sample is in the text. " if language=="en" else " Ukázka kódu je v textu. "), text)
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
    def __init__(self, directory, xtts=None):
        self.directory = Path(directory)
        self.library = VoiceLibrary(self.directory)
        self.lock = threading.Lock()
        self.voice = None
        self.voice_id = None
        self.xtts = xtts
        self.cache = VoiceCache(self)

    def _item(self, voice_id):
        if isinstance(voice_id, str) and voice_id.startswith('xtts:') and self.xtts is not None:
            return self.xtts.item(voice_id)
        self.library.item(voice_id)
        return {'engine': 'piper', 'language': 'en' if voice_id.startswith('en_') else 'cs'}

    def voices(self):
        voices = self.library.voices()
        for voice in voices:
            voice['name'] = VOICE_NAMES.get(voice['id'],voice['name'])
            voice['engine'] = 'piper'
        if self.xtts is not None:
            voices.extend(self.xtts.voices())
        return voices

    def delete_voice(self,identifier):
        if not self.lock.acquire(blocking=False):
            raise SpeechBusy("The previous speech is still being generated. Try again in a moment.")
        try:
            def release():
                if self.voice_id==identifier:
                    self.voice=None
                    self.voice_id=None
            return self.library.delete(identifier,release)
        finally:
            self.lock.release()

    def _load_voice(self, voice_id):
        """Load the selected model while the caller holds the speech lock."""
        if self._item(voice_id)['engine'] == 'xtts':
            self.voice = None
            self.voice_id = None
            self.xtts.prepare(voice_id)
            self.voice_id = voice_id
            return
        if self.xtts is not None:
            self.xtts.close()
        from piper import PiperVoice
        path = self.directory / (voice_id + ".onnx")
        if not path.is_file() or not path.with_suffix('.onnx.json').is_file():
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
            self._load_voice(voice_id)
            return {"load_seconds": round(time.perf_counter() - started, 2)}
        finally:
            self.lock.release()

    def synthesize(self, text, voice_id, speed=1.0, lead_in_ms=250):
        item = self._item(voice_id)
        if isinstance(speed, bool) or not isinstance(speed, (float, int)) or not .5 <= speed <= 1.5:
            raise ValueError("Speech speed must be between 0.5 and 1.5.")
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 16000:
            raise ValueError("Speech requires 1 to 16,000 characters of text.")
        has_emoji = bool(EMOJI.search(text) or EMOTICON.search(text))
        text = spoken_text(text, item['language'])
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
            raise ValueError("There is nothing to read in this text.")
        if not self.lock.acquire(blocking=False):
            raise SpeechBusy("The previous speech is still being generated. Try again in a moment.")
        try:
            started = time.perf_counter()
            self._load_voice(voice_id)
            loaded = time.perf_counter() - started
            started = time.perf_counter()
            if item['engine'] == 'xtts':
                raw_audio = self.xtts.synthesize(text, voice_id, speed)
            else:
                from piper import SynthesisConfig
                output = io.BytesIO()
                with wave.open(output, 'wb') as audio:
                    self.voice.synthesize_wav(text, audio, syn_config=SynthesisConfig(length_scale=1.0/speed))
                raw_audio = output.getvalue()
            elapsed = time.perf_counter() - started
            data = add_audio_lead_in(raw_audio, lead_in_ms)
            with wave.open(io.BytesIO(data), 'rb') as audio:
                seconds = audio.getnframes() / audio.getframerate()
            return data, {"load_seconds": round(loaded, 2), "synthesis_seconds": round(elapsed, 2),
                          "audio_seconds": round(seconds, 2)}
        finally:
            self.lock.release()
