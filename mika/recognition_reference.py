"""Audio concatenation and strict time cropping for reference-audio experiments."""

import io
import json
import math
import re
from types import SimpleNamespace
from urllib.parse import unquote
import wave
import zlib


def read_pcm(data):
    with wave.open(io.BytesIO(data), "rb") as audio:
        if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1, 2, 16000):
            raise ValueError("Reference experiments require mono 16 kHz 16-bit WAV audio.")
        return audio.readframes(audio.getnframes())


def write_pcm(pcm):
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(pcm)
    return output.getvalue()


def join_reference(target, reference, placement, gap_seconds=0.35):
    """Return combined WAV and the exact target interval on the original time axis."""
    target_pcm, reference_pcm = read_pcm(target), read_pcm(reference)
    if not 0 <= gap_seconds <= 3:
        raise ValueError("Invalid reference separation gap.")
    gap = bytes(round(gap_seconds * 16000) * 2)
    target_seconds = len(target_pcm) / 32000
    if placement == "before":
        start = (len(reference_pcm) + len(gap)) / 32000
        combined = reference_pcm + gap + target_pcm
    elif placement == "after":
        start = 0
        combined = target_pcm + gap + reference_pcm
    else:
        raise ValueError("Invalid reference placement.")
    if len(combined) / 32000 > 29:
        raise ValueError("The experiment must fit within one 29-second audio window.")
    return write_pcm(combined), start, start + target_seconds


def crop_words(segments, start, end):
    """Never accept a word crossing the target/reference boundary."""
    selected = []
    ambiguous = False
    for segment in segments:
        words = getattr(segment, "words", None)
        if words is None:
            raise ValueError("Reference experiments require word timestamps.")
        for word in words:
            if not all(math.isfinite(word[key]) for key in ("start", "end", "probability")) or not (
                0 <= word["start"] <= word["end"] and 0 <= word["probability"] <= 1
            ):
                raise ValueError("Invalid reference word timing or confidence.")
            if word["end"] <= start or word["start"] >= end:
                continue
            if word["start"] < start or word["end"] > end:
                ambiguous = True
                continue
            selected.append({**word, "start": word["start"] - start, "end": word["end"] - start})
    text = "".join(word["word"] for word in selected).strip()
    return text, selected, ambiguous


def decode_reference(encoded, duration, tuning, automatic):
    if not encoded:
        return None
    if not automatic or not tuning["referenceAudio"] or len(encoded) > 16000:
        raise ValueError("Reference audio is unavailable for this request.")
    try:
        value = json.loads(unquote(encoded, errors="strict"))
    except (ValueError, UnicodeError):
        raise ValueError("Invalid reference audio metadata.") from None
    fields = {"id", "text", "target_seconds", "reference_seconds", "gap_seconds"}
    if not isinstance(value, dict) or value.keys() != fields:
        raise ValueError("Invalid reference audio fields.")
    if not isinstance(value["id"], str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", value["id"]):
        raise ValueError("Invalid reference audio ID.")
    if (
        not isinstance(value["text"], str)
        or len(value["text"]) > 3000
        or len(re.findall(r"\w+", value["text"])) < tuning["referenceMinWords"]
    ):
        raise ValueError("Invalid reference audio transcript.")
    for key in ("target_seconds", "reference_seconds", "gap_seconds"):
        if type(value[key]) not in (int, float) or not math.isfinite(value[key]):
            raise ValueError("Invalid reference audio duration.")
    if not (
        0 < value["target_seconds"] <= tuning["referenceTargetMaxSeconds"]
        and 0 < value["reference_seconds"] <= tuning["referenceMaxSeconds"]
        and abs(value["gap_seconds"] - tuning["referenceGapMs"] / 1000) < 0.001
        and abs(
            sum(value[key] for key in ("target_seconds", "reference_seconds", "gap_seconds"))
            - duration
        )
        < 0.01
        and duration <= 29
    ):
        raise ValueError("Reference audio boundaries do not match the recording.")
    return value


def target_segments(segments, end):
    """Keep target-only words and avoid borrowing confidence from reference speech."""
    result = []
    ambiguous = False
    for segment in segments:
        text, words, overlap = crop_words([segment], 0, end)
        ambiguous |= overlap
        if not words:
            continue
        raw = text.encode("utf-8")
        word_logprob = sum(math.log(max(word["probability"], 1e-10)) for word in words) / len(words)
        result.append(
            SimpleNamespace(
                start=words[0]["start"],
                end=words[-1]["end"],
                text=text,
                avg_logprob=min(segment.avg_logprob, word_logprob),
                no_speech_prob=segment.no_speech_prob,
                compression_ratio=max(
                    segment.compression_ratio, len(raw) / len(zlib.compress(raw))
                ),
            )
        )
    return result, ambiguous
