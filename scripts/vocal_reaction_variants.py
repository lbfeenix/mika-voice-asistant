"""Create lightweight tempo variants of an evaluated reaction without loading TTS."""

import argparse
import hashlib
import math
from pathlib import Path
import re
import shutil
import subprocess
import time
import wave

if __package__:
    from .lab_resources import limit_resources, run_bounded
    from .vocal_reaction_lab import ROOT, read_json, save_report, settings
else:
    from lab_resources import limit_resources, run_bounded
    from vocal_reaction_lab import ROOT, read_json, save_report, settings


def create_variants(experiment_file, directory):
    _, values = settings()
    experiment = read_json(experiment_file)
    source_directory = ROOT / experiment["referenceDirectory"]
    original = read_json(source_directory / "report.json")
    if values["speechVoice"] != original["voice"] or float(values["speechSpeed"]) != float(
        original["speed"]
    ):
        raise ValueError("The source reference does not match the selected voice and speed.")
    reference = (source_directory / "reference.wav").read_bytes()
    if hashlib.sha256(reference).hexdigest() != original["reference_sha256"]:
        raise ValueError("The source reference checksum does not match.")
    candidates = [
        clip
        for clip in original["clips"]
        if clip["id"] == experiment["sourceClipId"] and "file" in clip
    ]
    if len(candidates) != 1:
        raise ValueError("The source clip is missing or ambiguous.")
    source_clip = candidates[0]
    if (
        not re.fullmatch("[a-z0-9_-]+", source_clip["id"])
        or source_clip["file"] != source_clip["id"] + ".wav"
    ):
        raise ValueError("Invalid source clip filename.")
    source_audio = source_directory / source_clip["file"]
    variants = experiment["variants"]
    if not isinstance(variants, list):
        raise ValueError("Variants must be an array.")
    identifiers = set()
    for variant in variants:
        if (
            not isinstance(variant.get("id"), str)
            or not re.fullmatch("[a-z0-9_-]{1,80}", variant["id"])
            or variant["id"] in identifiers
            or variant["id"] == source_clip["id"]
        ):
            raise ValueError("Variant IDs must be unique filename-safe identifiers.")
        identifiers.add(variant["id"])
        tempo = variant["tempo"]
        if type(tempo) not in (int, float) or not math.isfinite(tempo) or not 0.85 <= tempo <= 1.15:
            raise ValueError("Variant tempo must be between 0.85 and 1.15.")
        if not isinstance(variant.get("purpose"), str):
            raise ValueError("Each variant needs a purpose string.")
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("FFmpeg is missing from PATH.")
    directory.mkdir(parents=True, exist_ok=True)
    if any(directory.iterdir()):
        raise ValueError("Use an empty output directory to preserve previous results.")
    report = {
        key: original[key]
        for key in (
            "voice",
            "speed",
            "language",
            "reference_text",
            "reference_sha256",
            "reference_metrics",
        )
    }
    report.update(
        clips=[],
        comparisons=[dict(source_clip)],
        processing_engine="ffmpeg-atempo",
        source_clip_id=source_clip["id"],
        source_clip_sha256=hashlib.sha256(source_audio.read_bytes()).hexdigest(),
        reference_reused_from=experiment["referenceDirectory"],
        status="processing tempo variants",
    )
    (directory / "reference.wav").write_bytes(reference)
    shutil.copyfile(source_audio, directory / source_clip["file"])
    save_report(directory, report)
    log_path = ROOT / "logs" / ("vocal-variants-" + directory.name + ".log")
    log_path.parent.mkdir(exist_ok=True)
    with log_path.open("w", encoding="utf-8") as log:
        for variant in variants:
            output = directory / (variant["id"] + ".wav")
            started = time.perf_counter()
            run_bounded(
                [
                    ffmpeg,
                    "-nostdin",
                    "-v",
                    "error",
                    "-threads",
                    "1",
                    "-filter_threads",
                    "1",
                    "-i",
                    str(source_audio),
                    "-af",
                    "atempo=" + str(variant["tempo"]),
                    "-ac",
                    "1",
                    "-ar",
                    "24000",
                    "-c:a",
                    "pcm_s16le",
                    str(output),
                ],
                timeout=60,
                stdout=log,
                stderr=subprocess.STDOUT,
            )
            with wave.open(str(output), "rb") as audio:
                seconds = audio.getnframes() / audio.getframerate()
                if audio.getnframes() == 0:
                    raise ValueError("FFmpeg produced empty audio.")
            report["clips"].append(
                {
                    "id": variant["id"],
                    "file": output.name,
                    "purpose": variant["purpose"],
                    "audio_seconds": seconds,
                    "bytes": output.stat().st_size,
                    "generation_seconds": round(time.perf_counter() - started, 3),
                    "processing": {
                        "method": "atempo",
                        "tempo": variant["tempo"],
                        "source_clip_id": source_clip["id"],
                    },
                }
            )
            save_report(directory, report)
    report["status"] = "ready for listening" if variants else "no variants requested"
    save_report(directory, report)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--experiment", type=Path, required=True)
    parser.add_argument("--directory", type=Path, required=True)
    args = parser.parse_args()
    limit_resources()
    create_variants(args.experiment.resolve(), args.directory.resolve())
    print("Listening report: " + str(args.directory.resolve() / "index.html"))


if __name__ == "__main__":
    main()
