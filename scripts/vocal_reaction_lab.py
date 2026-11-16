"""Generate an isolated CosyVoice listening experiment for Mika's saved voice."""

import argparse
from datetime import datetime
import hashlib
import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

if __package__:
    from .lab_resources import limit_resources, run_bounded
else:
    from lab_resources import limit_resources, run_bounded

ROOT = Path(__file__).resolve().parents[1]
MODEL_PATTERNS = [
    "CosyVoice-BlankEN/*",
    "campplus.onnx",
    "cosyvoice2.yaml",
    "flow.pt",
    "hift.pt",
    "llm.pt",
    "speech_tokenizer_v2.onnx",
    "README.md",
]


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def settings():
    defaults = read_json(ROOT / "config.defaults.json")
    user_path = ROOT / ".local/config.json"
    user = read_json(user_path) if user_path.exists() else {}
    options = defaults["vocalReactionLab"] | user.get("vocalReactionLab", {})
    values = defaults["settings"] | user.get("values", {})
    if options["device"] not in ("cpu", "cuda"):
        raise ValueError("vocalReactionLab.device must be cpu or cuda.")
    if not isinstance(options["seeds"], list) or any(type(s) is not int for s in options["seeds"]):
        raise ValueError("vocalReactionLab.seeds must be an array of integers.")
    return options, values


def planned_jobs(options):
    library = read_json(ROOT / options["samplesFile"])
    samples = library["samples"]
    if not isinstance(samples, list):
        raise ValueError("The sample library must be an array.")
    identifiers = set()
    jobs = []
    selected = options.get("sampleIds")
    if selected is not None and (
        not isinstance(selected, list) or any(not isinstance(item, str) for item in selected)
    ):
        raise ValueError("sampleIds must be an array of sample IDs.")
    seeds = options["seeds"]
    if not isinstance(seeds, list) or any(
        type(seed) is not int or not 0 <= seed < 2**32 for seed in seeds
    ):
        raise ValueError("Seeds must be an array of unsigned 32-bit integers.")
    for sample in samples:
        if (
            not isinstance(sample, dict)
            or not isinstance(sample.get("id"), str)
            or not re.fullmatch("[a-z0-9_-]{1,80}", sample["id"])
            or sample["id"] in identifiers
        ):
            raise ValueError("Sample IDs must be unique filename-safe lowercase identifiers.")
        identifiers.add(sample["id"])
        if (
            not isinstance(sample.get("text"), str)
            or not 1 <= len(sample["text"].strip()) <= 1000
            or not isinstance(sample.get("purpose"), str)
        ):
            raise ValueError("Each sample needs nonempty text and a purpose string.")
        if selected is None or sample["id"] in selected:
            jobs.extend((sample, seed) for seed in seeds)
    if selected is not None and not set(selected) <= identifiers:
        raise ValueError("Unknown sample ID in sampleIds.")
    return jobs


def clip_ready(report, directory, sample, seed, options):
    if (
        report.get("model_revision") != options["modelRevision"]
        or report.get("source_revision") != options["sourceRevision"]
    ):
        return False
    identifier = sample["id"] + "-" + str(seed)
    return any(
        clip["id"] == identifier
        and clip.get("text") == sample["text"]
        and clip.get("file") == identifier + ".wav"
        and (directory / clip["file"]).is_file()
        for clip in report["clips"]
    )


def prepare_reference(directory, voice=None):
    sys.path.insert(0, str(ROOT))
    from mika.speech import Speech
    from mika.xtts_backend import XttsBackend

    options, values = settings()
    voice = values["speechVoice"] if voice is None else voice
    if not voice:
        raise ValueError("No voice selected. Select a voice in Mika or pass --voice.")
    language = (
        voice.split(":")[1]
        if voice.startswith("xtts:")
        else ("en" if voice.startswith("en_") else "cs")
    )
    library = read_json(ROOT / options["samplesFile"])
    text = library["referenceTexts"][language]
    backend = XttsBackend(ROOT)
    speech = Speech(ROOT / "models/piper", xtts=backend)
    try:
        audio, metrics = speech.synthesize(
            text, voice, speed=float(values["speechSpeed"]), lead_in_ms=0
        )
    finally:
        backend.close()
    if not 3 <= metrics["audio_seconds"] <= 30:
        raise ValueError(
            "Reference must be between 3 and 30 seconds. Shorten or extend the reference text."
        )
    (directory / "reference.wav").write_bytes(audio)
    report = {
        "voice": voice,
        "speed": values["speechSpeed"],
        "language": language,
        "reference_text": text,
        "reference_sha256": hashlib.sha256(audio).hexdigest(),
        "reference_metrics": metrics,
        "clips": [],
    }
    save_report(directory, report)
    print("Reference ready: " + voice, flush=True)


def folder_bytes(path):
    return sum(p.stat().st_size for p in path.rglob("*") if p.is_file())


def prepare_followup(directory, experiment_file, voice=None):
    """Reuse the exact evaluated voice reference and copy comparison audio."""
    options, values = settings()
    experiment = read_json(experiment_file)
    source = ROOT / experiment["referenceDirectory"]
    original = read_json(source / "report.json")
    expected_voice = values["speechVoice"] if voice is None else voice
    if not expected_voice or expected_voice != original["voice"]:
        raise ValueError("The follow-up reference does not match the selected voice.")
    if float(values["speechSpeed"]) != float(original["speed"]):
        raise ValueError("The follow-up reference does not match the selected speech speed.")
    audio = (source / "reference.wav").read_bytes()
    if hashlib.sha256(audio).hexdigest() != original["reference_sha256"]:
        raise ValueError("The source reference checksum does not match.")
    if (directory / "report.json").exists():
        raise ValueError("The output already contains an experiment. Use --resume to continue it.")
    overrides = {key: experiment[key] for key in ("sampleIds", "seeds")}
    planned_jobs(options | overrides)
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
        comparisons=[],
        generation_options=overrides,
        reference_reused_from=experiment["referenceDirectory"],
        status="ready to generate",
    )
    for identifier in experiment["comparisonClipIds"]:
        candidates = [
            clip for clip in original["clips"] if clip["id"] == identifier and "file" in clip
        ]
        if len(candidates) != 1 or not re.fullmatch("[a-z0-9_-]+", identifier):
            raise ValueError("A comparison clip is missing or invalid: " + str(identifier))
        comparison = dict(candidates[0])
        if comparison["file"] != identifier + ".wav":
            raise ValueError("Unexpected comparison filename.")
        comparison["file"] = "comparison-" + identifier + ".wav"
        shutil.copyfile(source / candidates[0]["file"], directory / comparison["file"])
        report["comparisons"].append(comparison)
    (directory / "reference.wav").write_bytes(audio)
    save_report(directory, report)


def load_inference_model(model_dir, fp16):
    """Skip training objects in the upstream YAML while preserving its inference loader."""
    import cosyvoice.cli.cosyvoice as api

    original = api.load_hyperpyyaml

    def inference_yaml(stream, overrides=None):
        excluded = (
            "hifigan",
            "parquet_opener",
            "tokenize",
            "filter",
            "resample",
            "truncate",
            "compute_fbank",
            "compute_f0",
            "parse_embedding",
            "shuffle",
            "sort",
            "batch",
            "padding",
        )
        return original(stream, {**dict.fromkeys(excluded), **(overrides or {})})

    # The pinned upstream initializer loads training discriminators and dataset
    # processors even for inference. Avoid allocating them or importing their dependencies.
    api.load_hyperpyyaml = inference_yaml
    try:
        return api.CosyVoice2(str(model_dir), fp16=fp16)
    finally:
        api.load_hyperpyyaml = original


def save_report(directory, report):
    (directory / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    esc = html.escape
    cards = []
    if report.get("comparisons"):
        cards.append("<h2>Selected comparison clips</h2>")
    comparison_count = len(report.get("comparisons", []))
    for index, clip in enumerate(report.get("comparisons", []) + report["clips"]):
        if comparison_count and index == comparison_count:
            cards.append("<h2>New candidates</h2>")
        if "error" in clip:
            cards.append(
                "<article><h2>"
                + esc(clip["id"])
                + "</h2><p>"
                + esc(clip["error"])
                + "</p></article>"
            )
            continue
        operation = "processing" if clip.get("processing") else "generation"
        cards.append(
            f"<article><h2>{esc(clip['id'])}</h2><p>{esc(clip['purpose'])}</p>"
            f'<audio controls src="{esc(clip["file"], quote=True)}"></audio>'
            f"<p>{clip['audio_seconds']:.2f} s audio; {clip['generation_seconds']:.2f} s {operation}; "
            f"{clip['bytes'] / 1024:.1f} KiB WAV</p></article>"
        )
    status = "<p>Status: " + esc(report.get("status", "reference ready")) + "</p>"
    if report.get("error"):
        status += "<p>" + esc(report["error"]) + "</p>"
    page = (
        '<!doctype html><html lang="en"><meta charset="utf-8"><title>Mika vocal reaction experiment</title>'
        "<style>body{font:17px system-ui;max-width:900px;margin:40px auto;padding:20px;background:#16212a;color:#eef}"
        "article{padding:16px;margin:16px 0;background:#25343f;border-radius:12px}audio{width:100%}</style>"
        "<h1>Mika vocal reaction experiment</h1><p>Voice: "
        + esc(report["voice"])
        + "</p>"
        + status
        + "<p>Compare voice identity, naturalness and unwanted words. No clip is automatically approved for use in Mika. "
        "A breath tag is not a guaranteed sigh. Humming is not evaluated in this experiment.</p>"
        '<article><h2>Original TTS reference</h2><audio controls src="reference.wav"></audio><p>'
        + esc(report["reference_text"])
        + "</p></article>"
        + "".join(cards)
        + "</html>"
    )
    (directory / "index.html").write_text(page, encoding="utf-8")


def worker(directory):
    options, _ = settings()
    report = read_json(directory / "report.json")
    if report.get("processing_engine"):
        raise ValueError(
            "This is a processed audio set. Use vocal_reaction_variants.py with a new directory."
        )
    overrides = report.get("generation_options", {})
    if not isinstance(overrides, dict) or not overrides.keys() <= {"sampleIds", "seeds"}:
        raise ValueError("Invalid saved generation options.")
    options = options | overrides
    jobs = planned_jobs(options)
    jobs = [
        (sample, seed)
        for sample, seed in jobs
        if not clip_ready(report, directory, sample, seed, options)
    ]
    if not jobs:
        print("No pending clips. No model was loaded.", flush=True)
        report["status"] = "ready for listening" if report["clips"] else "no clips requested"
        save_report(directory, report)
        return
    if options["device"] == "cpu":
        os.environ["CUDA_VISIBLE_DEVICES"] = ""
    os.environ.update(
        HF_HUB_OFFLINE="1",
        TRANSFORMERS_OFFLINE="1",
        HF_HUB_DISABLE_TELEMETRY="1",
        HF_HOME=str(ROOT / ".local/cosyvoice/huggingface"),
        MPLCONFIGDIR=str(ROOT / ".local/cosyvoice/matplotlib"),
    )
    source = ROOT / options["sourceDirectory"]
    sys.path[:0] = [str(source), str(source / "third_party/Matcha-TTS")]
    print("Loading numerical libraries with one logical processor.", flush=True)
    import numpy as np
    import soundfile as sf
    import torch
    from cosyvoice.utils.common import set_all_random_seed

    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    if options["device"] == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA was selected but is unavailable.")
    report.update(
        model_repository=options["modelRepository"],
        model_revision=options["modelRevision"],
        source_revision=options["sourceRevision"],
        device=options["device"],
    )
    report["status"] = "loading model"
    report.pop("error", None)
    save_report(directory, report)
    started = time.perf_counter()
    print("Loading CosyVoice 2 model.", flush=True)
    try:
        model = load_inference_model(
            ROOT / options["modelDirectory"], fp16=options["device"] == "cuda"
        )
    except Exception as error:
        report.update(status="failed to load model", error=type(error).__name__ + ": " + str(error))
        save_report(directory, report)
        raise
    print("Model loaded.", flush=True)
    report["model_load_seconds"] = round(time.perf_counter() - started, 3)
    report["model_bytes"] = folder_bytes(ROOT / options["modelDirectory"])
    report["status"] = "generating clips"
    save_report(directory, report)
    for sample, seed in jobs:
        identifier = sample["id"] + "-" + str(seed)
        report["clips"] = [clip for clip in report["clips"] if clip["id"] != identifier]
        clip = {
            "id": identifier,
            "text": sample["text"],
            "purpose": sample["purpose"],
            "seed": seed,
        }
        print("Generating " + identifier, flush=True)
        started = time.perf_counter()
        try:
            set_all_random_seed(seed)
            chunks = list(
                model.inference_cross_lingual(
                    sample["text"],
                    str(directory / "reference.wav"),
                    stream=False,
                    text_frontend=False,
                )
            )
            audio = (
                torch.cat([chunk["tts_speech"].cpu() for chunk in chunks], dim=1)
                .numpy()
                .reshape(-1)
            )
            if not len(audio) or not np.isfinite(audio).all() or np.max(np.abs(audio)) < 0.0001:
                raise ValueError("Empty, silent or non-finite output.")
            filename = identifier + ".wav"
            sf.write(str(directory / filename), audio, model.sample_rate, subtype="PCM_16")
            clip.update(
                file=filename,
                audio_seconds=len(audio) / model.sample_rate,
                bytes=(directory / filename).stat().st_size,
                peak=float(np.max(np.abs(audio))),
                clipped_fraction=float(np.mean(np.abs(audio) >= 1)),
            )
        except Exception as error:
            clip["error"] = type(error).__name__ + ": " + str(error)
        clip["generation_seconds"] = round(time.perf_counter() - started, 3)
        report["clips"].append(clip)
        save_report(directory, report)
    if not any("file" in clip for clip in report["clips"]):
        report["status"] = "failed to generate audio"
        save_report(directory, report)
        raise RuntimeError("No usable audio files were produced. See report.json.")
    report["status"] = "ready for listening"
    save_report(directory, report)
    print("Listening report: " + str(directory / "index.html"), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--reference-only", action="store_true")
    parser.add_argument("--worker", action="store_true")
    parser.add_argument("--directory", type=Path)
    parser.add_argument("--voice")
    parser.add_argument(
        "--experiment", type=Path, help="Prepare a follow-up from an experiment JSON file."
    )
    parser.add_argument(
        "--resume",
        action="store_true",
        help="Reuse a reference in --directory without synthesizing it again.",
    )
    args = parser.parse_args()
    limit_resources()
    options, _ = settings()
    if args.download:
        from huggingface_hub import snapshot_download

        snapshot_download(
            options["modelRepository"],
            revision=options["modelRevision"],
            local_dir=str(ROOT / options["modelDirectory"]),
            allow_patterns=MODEL_PATTERNS,
            max_workers=3,
        )
        return
    directory = args.directory or ROOT / options["outputDirectory"] / datetime.now().strftime(
        "%Y%m%d-%H%M%S-%f"
    )
    directory = directory.resolve()
    directory.mkdir(parents=True, exist_ok=True)
    if args.worker:
        worker(directory)
    elif args.reference_only:
        prepare_reference(directory, args.voice)
    else:
        command = [
            str(ROOT / ".venv/Scripts/python.exe"),
            str(Path(__file__).resolve()),
            "--reference-only",
            "--directory",
            str(directory),
        ]
        if args.voice is not None:
            command.extend(["--voice", args.voice])
        print(
            "Model preparation and generation may take several minutes. CPU affinity is limited to one logical processor at below-normal priority.",
            flush=True,
        )
        if args.resume:
            report = read_json(directory / "report.json")
            if (
                hashlib.sha256((directory / "reference.wav").read_bytes()).hexdigest()
                != report["reference_sha256"]
            ):
                raise ValueError("Reference checksum does not match the saved report.")
            if args.voice is not None and args.voice != report["voice"]:
                raise ValueError("Requested voice differs from the existing reference.")
        elif args.experiment:
            prepare_followup(directory, args.experiment.resolve(), args.voice)
        else:
            run_bounded(command, timeout=900)
        log = ROOT / "logs" / ("cosyvoice-" + directory.name + ".log")
        log.parent.mkdir(exist_ok=True)
        print("Generation log: " + str(log), flush=True)
        with log.open("w", encoding="utf-8") as output:
            run_bounded(
                [
                    str(ROOT / options["pythonPath"]),
                    str(Path(__file__).resolve()),
                    "--worker",
                    "--directory",
                    str(directory),
                ],
                stdout=output,
                stderr=subprocess.STDOUT,
                timeout=3600,
            )
        print("Open: " + str(directory / "index.html"), flush=True)


if __name__ == "__main__":
    main()
