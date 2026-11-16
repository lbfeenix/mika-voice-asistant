"""Compare downloaded reaction templates converted to multiple saved voices."""

import argparse
import ctypes
import hashlib
import html
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import wave
from array import array

if __package__:
    from .lab_resources import limit_resources, run_bounded
    from .vocal_reaction_lab import ROOT, settings
else:
    from lab_resources import limit_resources, run_bounded
    from vocal_reaction_lab import ROOT, settings

sys.path.insert(0, str(ROOT))
from mika.vocal_reactions import ID, audio_details


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def processor_budget():
    """Use at most half the processors available to the launching process."""
    if os.name == "nt":
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.GetCurrentProcess.restype = ctypes.c_void_p
        kernel.GetProcessAffinityMask.argtypes = [
            ctypes.c_void_p,
            ctypes.POINTER(ctypes.c_size_t),
            ctypes.POINTER(ctypes.c_size_t),
        ]
        mask, system = ctypes.c_size_t(), ctypes.c_size_t()
        if not kernel.GetProcessAffinityMask(
            kernel.GetCurrentProcess(), ctypes.byref(mask), ctypes.byref(system)
        ):
            raise ctypes.WinError(ctypes.get_last_error())
        available = mask.value.bit_count()
    elif hasattr(os, "sched_getaffinity"):
        available = len(os.sched_getaffinity(0))
    else:
        available = os.cpu_count() or 1
    if available < 2:
        raise RuntimeError(
            "At least two available logical processors are required for a half-CPU budget."
        )
    return available, available // 2


def mono_copy(source, destination):
    """Average stereo channels without changing gain, sample rate or timing."""
    with wave.open(str(source)) as audio:
        channels, width, rate = audio.getnchannels(), audio.getsampwidth(), audio.getframerate()
        if channels not in (1, 2) or width != 2 or not 16000 <= rate <= 48000:
            raise ValueError("Expected 16-bit mono or stereo PCM WAV at 16–48 kHz.")
        samples = array("h", audio.readframes(audio.getnframes()))
    if sys.byteorder != "little":
        samples.byteswap()
    if channels == 2:
        samples = array(
            "h", (round((samples[i] + samples[i + 1]) / 2) for i in range(0, len(samples), 2))
        )
    if sys.byteorder != "little":
        samples.byteswap()
    with wave.open(str(destination), "wb") as output:
        output.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        output.writeframes(samples.tobytes())
    return audio_details(destination.read_bytes())


def listening_page(directory, spec):
    ui = spec["page"]["cs"]
    esc = lambda text: html.escape(str(text), quote=True)

    def player(path):
        return '<audio controls preload="none" src="' + esc(path) + '"></audio>'

    parts = [
        '<!doctype html><html lang="cs"><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        "<title>" + esc(ui["title"]) + "</title>",
        "<style>body{font:16px system-ui;background:#141824;color:#eef1fa;margin:32px;line-height:1.5}"
        "main{max-width:1250px;margin:auto}table{border-collapse:collapse;width:100%}"
        "th,td{padding:14px;text-align:left;border-bottom:1px solid #384155;vertical-align:top}"
        "audio{display:block;max-width:100%;width:280px;margin:10px 0}small{color:#b8c1d6}"
        "button{padding:8px 12px;cursor:pointer}section{margin:28px 0}.scroll{overflow:auto}</style>",
        "<main><h1>" + esc(ui["title"]) + "</h1><p>" + esc(ui["instructions"]) + "</p>",
        '<button id="stop">' + esc(ui["stop"]) + "</button><section>",
    ]
    for voice in spec["voices"]:
        parts.append(
            "<h2>" + esc(voice["name"]) + "</h2>" + player(voice["directory"] + "/reference.wav")
        )
    for item in spec["comparisons"]:
        parts.append("<h2>" + esc(item["labels"]["cs"]) + "</h2>" + player(item["file"]))
    parts += [
        "</section><p>" + esc(ui["note"]) + '</p><div class="scroll"><table><thead><tr>',
        "<th>" + esc(ui["expression"]) + "</th><th>" + esc(ui["source"]) + "</th>",
    ]
    parts.extend("<th>" + esc(voice["name"]) + "</th>" for voice in spec["voices"])
    parts.append("</tr></thead><tbody>")
    for clip in spec["clips"]:
        parts.append(
            "<tr><th>"
            + esc(clip["labels"]["cs"])
            + "</th><td><small>"
            + esc(Path(clip["source"]).name)
            + "</small>"
            + player("sources/" + clip["id"] + ".wav")
            + "</td>"
        )
        for voice in spec["voices"]:
            base = voice["directory"]
            parts.append(
                "<td>"
                + player(base + "/pack/" + clip["id"] + ".wav")
                + '<button data-reference="'
                + esc(base + "/reference.wav")
                + '" data-reaction="'
                + esc(base + "/pack/" + clip["id"] + ".wav")
                + '">'
                + esc(ui["sequence"])
                + "</button></td>"
            )
        parts.append("</tr>")
    parts.append("""</tbody></table></div></main><script>
let sequence = null;
function stopAll() {
  if (sequence) { sequence.onended = null; sequence.pause(); sequence = null; }
  document.querySelectorAll('audio').forEach(audio => audio.pause());
}
document.getElementById('stop').onclick = stopAll;
document.querySelectorAll('audio').forEach(audio => audio.addEventListener('play', () => {
  if (sequence) { sequence.onended = null; sequence.pause(); sequence = null; }
  document.querySelectorAll('audio').forEach(other => { if (other !== audio) other.pause(); });
}));
document.querySelectorAll('[data-reference]').forEach(button => button.onclick = () => {
  stopAll();
  sequence = new Audio(button.dataset.reference);
  sequence.onended = () => {
    sequence = new Audio(button.dataset.reaction);
    sequence.play().catch(stopAll);
  };
  sequence.play().catch(stopAll);
});
</script></html>""")
    (directory / "index.html").write_text("\n".join(parts), encoding="utf-8")


def experiment(spec_path, directory, resume=False):
    spec = read_json(spec_path)
    available, threads = processor_budget()
    limit_resources(threads)
    print(
        f"CPU budget: {threads}/{available} logical processors; sequential jobs; below-normal priority.",
        flush=True,
    )
    if directory.exists() and not resume:
        raise ValueError("Output already exists; use --resume to preserve and continue it.")
    directory.mkdir(parents=True, exist_ok=True)
    snapshot = directory / "experiment.json"
    if snapshot.exists() and read_json(snapshot) != spec:
        raise ValueError("The experiment specification changed; choose a new output directory.")
    write_json(snapshot, spec)
    sources = directory / "sources"
    sources.mkdir(exist_ok=True)
    report = {
        "id": spec["id"],
        "listeningStatus": "awaiting-user-evaluation",
        "availableLogicalProcessors": available,
        "cpuLogicalProcessors": threads,
        "voices": [],
        "sources": [],
        "seed": spec["seed"],
    }
    recipe = {"version": 1, "clips": []}
    for clip in spec["clips"]:
        if not ID.fullmatch(clip["id"]):
            raise ValueError("Invalid source clip ID.")
        source = ROOT / clip["source"]
        destination = sources / (clip["id"] + ".wav")
        details = mono_copy(source, destination)
        report["sources"].append(
            {
                "id": clip["id"],
                "source": clip["source"],
                "originalSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                **details,
            }
        )
        recipe["clips"].append(
            {
                "id": clip["id"],
                "kind": clip["kind"],
                "labels": clip["labels"],
                "template": destination.relative_to(ROOT).as_posix(),
                "sha256": details["sha256"],
                "seed": clip.get("seed", spec["seed"]),
            }
        )
    for item in spec["comparisons"]:
        shutil.copyfile(ROOT / item["source"], directory / item["file"])
    generator, _ = settings()
    log_directory = ROOT / "logs"
    log_directory.mkdir(exist_ok=True)
    for voice in spec["voices"]:
        folder = directory / voice["directory"]
        folder.mkdir(exist_ok=True)
        log_path = log_directory / (directory.name + "-" + voice["directory"] + ".log")
        if not (folder / "report.json").exists():
            if voice.get("referenceDirectory"):
                reference_directory = ROOT / voice["referenceDirectory"]
                previous = read_json(reference_directory / "report.json")
                audio = (reference_directory / "reference.wav").read_bytes()
                if (
                    previous["voice"] != voice["id"]
                    or hashlib.sha256(audio).hexdigest() != previous["reference_sha256"]
                ):
                    raise ValueError("The saved reference does not match the requested voice.")
                (folder / "reference.wav").write_bytes(audio)
                write_json(
                    folder / "report.json",
                    {
                        key: previous[key]
                        for key in (
                            "voice",
                            "speed",
                            "language",
                            "reference_text",
                            "reference_sha256",
                            "reference_metrics",
                        )
                    },
                )
            else:
                print("Preparing reference: " + voice["name"], flush=True)
                with log_path.open("a", encoding="utf-8") as log:
                    run_bounded(
                        [
                            str(ROOT / ".venv/Scripts/python.exe"),
                            str(ROOT / "scripts/vocal_reaction_lab.py"),
                            "--reference-only",
                            "--voice",
                            voice["id"],
                            "--directory",
                            str(folder),
                        ],
                        timeout=900,
                        stdout=log,
                        stderr=subprocess.STDOUT,
                        cwd=ROOT,
                    )
        reference = read_json(folder / "report.json")
        audio = (folder / "reference.wav").read_bytes()
        if (
            reference["voice"] != voice["id"]
            or hashlib.sha256(audio).hexdigest() != reference["reference_sha256"]
        ):
            raise ValueError("Reference validation failed.")
        job = {
            "voice": voice["id"],
            "speed": reference["speed"],
            "packId": spec["id"] + "-" + voice["directory"],
            "referenceSha256": reference["reference_sha256"],
            "generator": generator,
            "recipe": recipe,
        }
        if "outputProcessing" in spec:
            job["outputProcessing"] = spec["outputProcessing"]
        job_path = folder / "job.json"
        if job_path.exists() and read_json(job_path) != job:
            raise ValueError("A saved conversion job differs from the current inputs.")
        write_json(job_path, job)
        if not (folder / "pack/manifest.json").exists():
            if (folder / "pack").exists():
                raise ValueError(
                    "An incomplete pack remains; preserve it and choose a new output directory."
                )
            print("Converting: " + voice["name"] + "; log=" + str(log_path), flush=True)
            with log_path.open("a", encoding="utf-8") as log:
                run_bounded(
                    [
                        str(ROOT / generator["pythonPath"]),
                        str(ROOT / "scripts/convert_vocal_reactions.py"),
                        "--job",
                        str(job_path),
                        "--cpu-threads",
                        str(threads),
                    ],
                    timeout=1800,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    cwd=ROOT,
                )
        manifest = read_json(folder / "pack/manifest.json")
        if (
            manifest["voice"] != voice["id"]
            or manifest["referenceSha256"] != reference["reference_sha256"]
        ):
            raise ValueError("Converted pack belongs to a different voice reference.")
        if [clip["id"] for clip in manifest["clips"]] != [clip["id"] for clip in spec["clips"]]:
            raise ValueError("The converted pack has an unexpected clip list.")
        for clip, template in zip(manifest["clips"], recipe["clips"]):
            details = audio_details((folder / "pack" / clip["file"]).read_bytes())
            if (
                details["sha256"] != clip["sha256"]
                or clip["sourceTemplateSha256"] != template["sha256"]
            ):
                raise ValueError("Converted audio validation failed.")
        report["voices"].append(
            {
                "voice": voice["id"],
                "referenceSha256": reference["reference_sha256"],
                "referenceSpeechSpeed": reference["speed"],
                "clips": manifest["clips"],
            }
        )
        write_json(directory / "report.json", report)
        print("Validated: " + voice["name"], flush=True)
    listening_page(directory, spec)
    print("Listening page: " + str(directory / "index.html"), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--spec", type=Path, default=ROOT / "data/vocal-reaction-downloaded-experiment.json"
    )
    parser.add_argument(
        "--directory", type=Path, default=ROOT / "test-output/vocal-reactions/downloaded-two-voices"
    )
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    experiment(args.spec.resolve(), args.directory.resolve(), args.resume)
