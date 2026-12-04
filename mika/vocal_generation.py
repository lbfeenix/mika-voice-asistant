"""Generate and isolate a vocal reaction from a text prompt."""

from array import array
from difflib import SequenceMatcher
import io
import math
import re
import sys
import unicodedata
import wave

from mika.elevenlabs import KEY_REQUIRED, TTS_MODELS, VOICE
from mika.vocal_reactions import audio_details

MODELS = {"eleven_v3", "eleven_v3_conversational", "eleven_v4", "eleven_v4_turbo"}
MAX_PROMPT = 500
MAX_VARIANTS = 10
TAG = re.compile(r"\[[^\[\]\n]+\]")
CUE = {"cs": "Teď pokračujeme dál.", "en": "Now we can continue."}
CHOOSE_VOICE = "Select an ElevenLabs voice to generate vocal reactions."
CHOOSE_MODEL = "Select an ElevenLabs model with audio tags to generate vocal reactions."
NO_CUT = "Could not isolate the vocal reaction. Try again with a longer pause before the sentence."


def reaction_model(model):
    if isinstance(model, str) and model in TTS_MODELS and model not in MODELS:
        return "eleven_v4"
    return model


def variant_prompts(prompt):
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= MAX_PROMPT:
        raise ValueError("Enter a vocal reaction prompt of up to 500 characters.")
    lines = [line.strip() for line in prompt.splitlines() if line.strip()]
    if len(lines) > MAX_VARIANTS:
        raise ValueError("Enter up to 10 vocal reaction variants, one per line.")
    return [line.replace("|", "\n") for line in lines]


def generation_error(provider, voice, model):
    if not isinstance(voice, str) or not VOICE.fullmatch(voice):
        return CHOOSE_VOICE
    model = reaction_model(model)
    if not isinstance(model, str) or model not in MODELS:
        return CHOOSE_MODEL
    try:
        return "" if provider.configured() else KEY_REQUIRED
    except ValueError as error:
        return str(error)


def prompt_parts(prompt, language):
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= MAX_PROMPT:
        raise ValueError("Enter a vocal reaction prompt of up to 500 characters.")
    lines = [line.strip() for line in prompt.strip().splitlines() if line.strip()]
    if len(lines) > 2:
        raise ValueError("Use one line for the reaction and one optional line for the sentence.")
    reaction = lines[0]
    if len(lines) == 2:
        cue = lines[1]
    elif not words(reaction):
        if not TAG.search(reaction):
            raise ValueError("Enter a vocal reaction prompt of up to 500 characters.")
        cue = "[short pause] " + CUE[language]
    else:
        cue = ""
    if cue and len(words(cue)) < 2:
        raise ValueError("Use at least two words in the sentence after the reaction.")
    return "\n".join(lines), " ".join(part for part in (reaction, cue) if part), cue


def words(text):
    normalized = unicodedata.normalize("NFKD", TAG.sub("", text).casefold())
    plain = "".join(character for character in normalized if not unicodedata.combining(character))
    return re.findall(r"[^\W_]+", plain)


def cue_start(cue, transcript):
    expected = words(cue)
    entries = transcript.get("words")
    if not isinstance(entries, list):
        raise ValueError(NO_CUT)
    spoken = [
        (token, item.get("start"))
        for item in entries
        if isinstance(item, dict)
        and item.get("type") == "word"
        and isinstance(item.get("text"), str)
        for token in words(item["text"])
    ]
    actual = [token for token, _ in spoken[-len(expected) :]]
    if actual == expected or (
        len(actual) == len(expected)
        and len(expected) > 2
        and actual[1:] == expected[1:]
        and SequenceMatcher(None, actual[0], expected[0]).ratio() >= 0.6
    ):
        start = spoken[-len(expected)][1]
        if type(start) in (float, int) and math.isfinite(start):
            return start
    raise ValueError(NO_CUT)


def isolate(audio, start):
    """Use a quiet gap before the detected sentence to avoid cutting an audible tail."""
    details = audio_details(audio)
    if not 0.14 <= start < details["audio_seconds"]:
        raise ValueError(NO_CUT)
    with wave.open(io.BytesIO(audio), "rb") as source:
        rate = source.getframerate()
        raw = source.readframes(round(start * rate))
    samples = array("h", raw)
    if sys.byteorder != "little":
        samples.byteswap()
    frame = rate // 100
    peaks = [max(map(abs, samples[i : i + frame])) for i in range(0, len(samples), frame)]
    threshold = max(24, max(peaks) * 0.03)
    audible = [index for index, peak in enumerate(peaks) if peak >= threshold]
    if len(audible) < 6:
        raise ValueError(NO_CUT)
    # Word timing can start slightly after the first consonant. Allow very short
    # activity at the cue onset and use the quiet gap preceding it when available.
    end = audible[-1] + 1
    if len(peaks) - end < 6:
        recent_gaps = [
            previous + 1
            for previous, following in zip(audible, audible[1:])
            if following - previous >= 7 and len(peaks) - following <= 14
        ]
        if not recent_gaps:
            raise ValueError(NO_CUT)
        end = recent_gaps[-1]
    if end - audible[0] < 6:
        raise ValueError(NO_CUT)
    first = max(0, audible[0] - 8)
    last = min(len(peaks), end + min(12, max(3, (len(peaks) - end) // 2)))
    if recent_cue := next((index for index in audible if index >= end), None):
        last = min(last, recent_cue - 2)
    output = io.BytesIO()
    with wave.open(output, "wb") as target:
        target.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        target.writeframes(raw[first * frame * 2 : last * frame * 2])
    return output.getvalue()


def synthesize(provider, prompt, voice, model):
    if error := generation_error(provider, voice, model):
        raise ValueError(error)
    language = VOICE.fullmatch(voice)[1]
    prompt, text, cue = prompt_parts(prompt, language)
    audio = provider.synthesize(text, voice, 1.0, model=reaction_model(model))
    if cue:
        transcript = provider.transcribe_details(audio, language, events=True)
        audio = isolate(audio, cue_start(cue, transcript))
    return prompt, audio
