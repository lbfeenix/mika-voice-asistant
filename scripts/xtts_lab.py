"""Offline XTTS listening comparison; never imported by Mika's server."""

import argparse
from datetime import datetime
import html
import importlib.metadata
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import wave
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
MODEL_FILES = ("config.json", "vocab.json", "model.pth", "speakers_xtts.pth", "LICENSE.txt")


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def settings(root=ROOT):
    """Read lab overrides without materializing defaults or changing user config."""
    result = dict(read_json(root / "config.defaults.json")["xttsLab"])
    config = root / ".local/config.json"
    if config.exists():
        overrides = read_json(config).get("xttsLab", {})
        if not isinstance(overrides, dict) or not overrides.keys() <= result.keys():
            raise ValueError("Invalid xttsLab overrides in .local/config.json.")
        result.update(overrides)
    if not isinstance(result["speakers"], list) or any(
        not isinstance(s, str) or not s for s in result["speakers"]
    ):
        raise ValueError("xttsLab.speakers must be a list of nonempty speaker names.")
    if type(result["streaming"]) is not bool or type(result["seed"]) is not int:
        raise ValueError("Invalid XTTS streaming or seed setting.")
    if (
        type(result["speed"]) not in (int, float)
        or not math.isfinite(result["speed"])
        or not 0.5 <= result["speed"] <= 1.5
    ):
        raise ValueError("XTTS speed must be between 0.5 and 1.5.")
    if not isinstance(result["piperVoices"], list) or any(
        not isinstance(s, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", s)
        for s in result["piperVoices"]
    ):
        raise ValueError("Invalid Piper voice IDs.")
    for key in ("modelRevision", "samplesFile", "modelDirectory", "outputDirectory"):
        if not isinstance(result[key], str) or not result[key]:
            raise ValueError("Invalid XTTS path or revision: " + key)
    return result


def samples_from(path):
    path = Path(path)
    document = read_json(path)
    if document.get("language") not in ("cs", "en"):
        raise ValueError("The listening samples must specify cs or en.")
    samples = document.get("samples")
    if not isinstance(samples, list):
        raise ValueError("The sample library must be a list.")
    identifiers = set()
    for sample in samples:
        if (
            not isinstance(sample, dict)
            or not isinstance(sample.get("id"), str)
            or not re.fullmatch(r"[a-z0-9_-]+", sample["id"])
        ):
            raise ValueError("Each sample needs a lowercase filename-safe ID.")
        if sample["id"] in identifiers:
            raise ValueError("Duplicate listening sample ID.")
        identifiers.add(sample["id"])
        if not isinstance(sample.get("text"), str) or not 1 <= len(sample["text"].strip()) <= 1000:
            raise ValueError("Each sample needs 1 to 1,000 characters of text.")
    return document


def download(options, directory):
    from huggingface_hub import hf_hub_download

    directory.mkdir(parents=True, exist_ok=True)
    for name in MODEL_FILES:
        print("Downloading XTTS model resource: " + name, flush=True)
        hf_hub_download(
            "coqui/XTTS-v2", name, revision=options["modelRevision"], local_dir=directory
        )
    print("Model resources are ready. Synthesis runs offline.", flush=True)


def write_wav(path, audio, sample_rate):
    import numpy as np

    samples = np.asarray(audio, dtype=np.float32).reshape(-1)
    if not len(samples) or not np.isfinite(samples).all() or np.max(np.abs(samples)) < 0.0001:
        raise ValueError("Synthesis produced empty, silent or non-finite audio.")
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as target:
        target.setnchannels(1)
        target.setsampwidth(2)
        target.setframerate(sample_rate)
        target.writeframes(pcm.tobytes())
    return {
        "audio_seconds": round(len(samples) / sample_rate, 3),
        "peak": round(float(np.max(np.abs(samples))), 4),
        "clipped_fraction": round(float(np.mean(np.abs(samples) >= 1)), 6),
    }


def render_report(report, path):
    escape = html.escape
    groups = []
    for sample in report["samples"]:
        cards = []
        for clip in report["clips"]:
            if clip["sample"] != sample["id"]:
                continue
            first = clip.get("first_chunk_seconds")
            timing = f"Complete WAV: {clip['synthesis_seconds']:.2f} s; audio: {clip['audio_seconds']:.2f} s; RTF: {clip['rtf']:.2f}"
            if first is not None:
                timing += f"; first generated chunk: {first:.2f} s"
            cards.append(
                f"<article><h3>{escape(clip['engine'])} · {escape(clip['voice'])}</h3>"
                f'<audio controls preload="none" src="{escape(clip["file"], quote=True)}"></audio>'
                f"<p>{escape(timing)}</p></article>"
            )
        groups.append(
            f"<section><h2>{escape(sample['id'])}</h2><p>{escape(sample['text'])}</p>"
            + "".join(cards)
            + "</section>"
        )
    metadata = escape(
        json.dumps(
            {k: v for k, v in report.items() if k not in ("samples", "clips")},
            ensure_ascii=False,
            indent=2,
        )
    )
    path.write_text(
        '<!doctype html><html lang="en"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        "<title>Mika · local TTS comparison</title><style>"
        "body{font:16px/1.6 system-ui;background:#101914;color:#e4eee8;max-width:960px;margin:32px auto;padding:0 20px}"
        "section{margin:32px 0}article{background:#1b2b22;border:1px solid #3d5948;border-radius:12px;padding:16px;margin:12px 0}"
        "h3{margin:0 0 12px}audio{width:100%}article p{color:#b7cdbf;font-size:14px}a{color:#9ce1b7}pre{white-space:pre-wrap;overflow-wrap:anywhere}"
        "</style><h1>Mika · local TTS comparison</h1>"
        "<p>Compare voice character, pronunciation, questions and conversational rhythm. "
        "All audio was generated locally. Nothing is uploaded by this page.</p>"
        "<p>First chunk measures generation, not audible playback latency. Complete WAV includes all chunks; "
        "RTF below 1 means faster than real time. Model loading and warm-up are recorded separately. "
        "This test does not measure simultaneous STT and TTS.</p>"
        + "".join(groups)
        + "<p>XTTS-v2 model and output: "
        '<a href="LICENSE.txt">Coqui Public Model License (non-commercial)</a>.</p>'
        "<details><summary>Run details</summary><pre>" + metadata + "</pre></details></html>",
        encoding="utf-8",
    )


def piper_worker(job_path):
    sys.path.insert(0, str(ROOT))
    from mika.speech import Speech

    job = read_json(job_path)
    speech = Speech(ROOT / "models/piper")
    clips = []
    for voice in job["voices"]:
        if not (ROOT / "models/piper" / (voice + ".onnx")).exists():
            print("Skipping uninstalled Piper voice: " + voice, flush=True)
            continue
        speech.prepare(voice)
        if job["samples"]:
            speech.synthesize(job["samples"][0]["text"], voice, speed=job["speed"], lead_in_ms=0)
        for sample in job["samples"]:
            data, metrics = speech.synthesize(
                sample["text"], voice, speed=job["speed"], lead_in_ms=0
            )
            filename = "piper-" + voice + "-" + sample["id"] + ".wav"
            (job_path.parent / filename).write_bytes(data)
            clips.append(
                {
                    "engine": "Piper",
                    "voice": voice,
                    "sample": sample["id"],
                    "file": filename,
                    **metrics,
                    "rtf": round(
                        metrics["synthesis_seconds"] / max(metrics["audio_seconds"], 0.001), 3
                    ),
                }
            )
    (job_path.parent / "piper-results.json").write_text(
        json.dumps(clips, indent=2), encoding="utf-8"
    )


def run(options, args, directory):
    # Disable hub requests and usage telemetry before importing model libraries.
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    os.environ["DO_NOT_TRACK"] = "1"
    os.environ["MPLCONFIGDIR"] = str(ROOT / ".local/xtts-cache/matplotlib")
    import torch
    from TTS.tts.configs.xtts_config import XttsConfig
    from TTS.tts.models.xtts import Xtts

    sys.path.insert(0, str(ROOT))
    from mika.xtts_text import SpeechTokenizer

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA is unavailable. Run setup_xtts.cmd with a working NVIDIA driver.")
    if any(not (directory / name).is_file() for name in MODEL_FILES):
        raise RuntimeError("XTTS model files are missing. Run setup_xtts.cmd first.")
    library = samples_from(ROOT / options["samplesFile"])
    speakers = options["speakers"] if args.speaker is None else args.speaker
    if not library["samples"] or (not speakers and not args.reference):
        raise ValueError("No samples or voices selected. Explicit empty lists are preserved.")
    reference = Path(args.reference).resolve() if args.reference else None
    if reference and not reference.is_file():
        raise ValueError("The reference WAV does not exist.")
    started = time.perf_counter()
    config = XttsConfig()
    config.load_json(str(directory / "config.json"))
    model = Xtts(config)
    model.load_checkpoint(config, checkpoint_dir=str(directory), eval=True, use_deepspeed=False)
    model.tokenizer = SpeechTokenizer(model.tokenizer)
    model.to("cuda")
    torch.cuda.synchronize()
    load_seconds = time.perf_counter() - started
    if args.list_speakers:
        print("\n".join(model.speaker_manager.speakers))
        return
    if library["language"] not in config.languages:
        raise ValueError("This model does not support the sample language.")
    voices = []
    for name in [] if reference else speakers:
        if name not in model.speaker_manager.speakers:
            raise ValueError("Unknown XTTS speaker: " + name + ". Use --list-speakers.")
        speaker = model.speaker_manager.speakers[name]
        voices.append((name, speaker["gpt_cond_latent"], speaker["speaker_embedding"]))
    if reference:
        conditioning, embedding = model.get_conditioning_latents(audio_path=[str(reference)])
        voices.append(("Reference voice", conditioning, embedding))
    output_base = ROOT / options["outputDirectory"]
    output = output_base / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    output.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(directory / "LICENSE.txt", output / "LICENSE.txt")
    report = {
        "created": datetime.now().astimezone().isoformat(),
        "model_revision": options["modelRevision"],
        "device": torch.cuda.get_device_name(0),
        "torch": torch.__version__,
        "coqui_tts": importlib.metadata.version("coqui-tts"),
        "seed": options["seed"],
        "streaming": options["streaming"],
        "speed": options["speed"],
        "model_load_seconds": round(load_seconds, 3),
        "samples": library["samples"],
        "clips": [],
    }
    kwargs = {"speed": options["speed"], "enable_text_splitting": True}

    def generate(text, conditioning, embedding):
        torch.manual_seed(options["seed"])
        torch.cuda.synchronize()
        begin = time.perf_counter()
        first = None
        with torch.inference_mode():
            if options["streaming"]:
                chunks = []
                for chunk in model.inference_stream(
                    text, library["language"], conditioning, embedding, **kwargs
                ):
                    chunk = chunk.detach().cpu()
                    if first is None:
                        first = time.perf_counter() - begin
                    chunks.append(chunk)
                if not chunks:
                    raise ValueError("XTTS returned no audio chunks.")
                audio = torch.cat(chunks).numpy()
            else:
                audio = model.inference(
                    text, library["language"], conditioning, embedding, **kwargs
                )["wav"]
        torch.cuda.synchronize()
        return audio, time.perf_counter() - begin, first

    print("Warming up CUDA synthesis...", flush=True)
    warmup_started = time.perf_counter()
    generate(library["samples"][0]["text"], voices[0][1], voices[0][2])
    report["warmup_seconds"] = round(time.perf_counter() - warmup_started, 3)
    torch.cuda.reset_peak_memory_stats()
    try:
        for index, (name, conditioning, embedding) in enumerate(voices):
            for sample in library["samples"]:
                print("Generating " + name + " / " + sample["id"], flush=True)
                audio, elapsed, first = generate(sample["text"], conditioning, embedding)
                filename = f"xtts-{index + 1}-{sample['id']}.wav"
                metrics = write_wav(output / filename, audio, config.audio.output_sample_rate)
                clip = {
                    "engine": "XTTS-v2",
                    "voice": name,
                    "sample": sample["id"],
                    "file": filename,
                    "synthesis_seconds": round(elapsed, 3),
                    "first_chunk_seconds": round(first, 3) if first is not None else None,
                    "rtf": round(elapsed / metrics["audio_seconds"], 3),
                    **metrics,
                }
                report["clips"].append(clip)
                print(json.dumps(clip), flush=True)
        report["peak_allocated_vram_mib"] = round(torch.cuda.max_memory_allocated() / 1024**2)
        report["peak_reserved_vram_mib"] = round(torch.cuda.max_memory_reserved() / 1024**2)
        # Release the test model before invoking Mika's independent Piper runtime.
        del model
        torch.cuda.empty_cache()
        if options["piperVoices"] and not args.no_piper:
            python = ROOT / ".venv/Scripts/python.exe"
            job = output / "piper-job.json"
            job.write_text(
                json.dumps(
                    {
                        "samples": library["samples"],
                        "voices": options["piperVoices"],
                        "speed": options["speed"],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            subprocess.run(
                [str(python), str(Path(__file__).resolve()), "--piper-worker", str(job)],
                check=True,
                cwd=ROOT,
            )
            report["clips"].extend(read_json(output / "piper-results.json"))
    except Exception as error:
        report["error"] = str(error)
        raise
    finally:
        (output / "results.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        render_report(report, output / "index.html")
        if "error" not in report:
            (output_base / "latest.html").write_text(
                '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url='
                + output.name
                + '/index.html"><a href="'
                + output.name
                + '/index.html">Open listening comparison</a>',
                encoding="utf-8",
            )
        print("Listening comparison: " + str(output / "index.html"), flush=True)
    if args.open:
        webbrowser.open((output / "index.html").as_uri())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--download",
        action="store_true",
        help="Download model files; synthesis itself never downloads.",
    )
    parser.add_argument(
        "--speaker",
        action="append",
        help="Select a built-in speaker; repeat to compare multiple voices.",
    )
    parser.add_argument(
        "--reference", help="Use a local reference WAV instead of built-in speakers."
    )
    parser.add_argument(
        "--list-speakers", action="store_true", help="List all built-in speaker names."
    )
    parser.add_argument("--no-piper", action="store_true", help="Skip the Piper comparison.")
    parser.add_argument(
        "--open", action="store_true", help="Open the generated local comparison in a browser."
    )
    parser.add_argument("--piper-worker", type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.reference and args.speaker:
        parser.error("--reference and --speaker are mutually exclusive.")
    if args.piper_worker:
        piper_worker(args.piper_worker)
        return
    options = settings()
    directory = ROOT / options["modelDirectory"]
    if args.download:
        download(options, directory)
    else:
        run(options, args, directory)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("XTTS lab failed: " + str(error), file=sys.stderr, flush=True)
        raise SystemExit(1)
