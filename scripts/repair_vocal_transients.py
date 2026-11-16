"""Prepare reversible listening candidates with localized transient attenuation."""

import argparse
import hashlib
import html
import json
from pathlib import Path
import shutil
import sys
import wave

if __package__:
    from .lab_resources import limit_resources
else:
    from lab_resources import limit_resources

ROOT = Path(__file__).resolve().parents[1]


def attenuate(samples, rate, centers, half_window_ms, minimum_gain, hold_ms=0):
    import numpy as np

    if rate <= 0 or half_window_ms <= 0 or hold_ms < 0 or not 0 <= minimum_gain <= 1:
        raise ValueError("Invalid transient attenuation settings.")
    gain = np.ones(len(samples), dtype=np.float64)
    radius = rate * half_window_ms / 1000
    half_hold = rate * hold_ms / 2000
    for center in centers:
        if not 0 <= center < len(samples) / rate:
            raise ValueError("Transient center is outside the audio.")
        position = center * rate
        start = max(0, int(position - radius - half_hold))
        end = min(len(samples), int(position + radius + half_hold) + 1)
        distance = np.maximum(np.abs(np.arange(start, end) - position) - half_hold, 0) / radius
        envelope = np.where(
            distance < 1, 1 - (1 - minimum_gain) * (1 + np.cos(np.pi * distance)) / 2, 1
        )
        gain[start:end] *= envelope
    return np.rint(samples.astype(np.float64) * gain).astype("<i2"), gain


def read_audio(path):
    import numpy as np

    with wave.open(str(path)) as audio:
        if audio.getnchannels() != 1 or audio.getsampwidth() != 2:
            raise ValueError("Expected mono 16-bit PCM WAV.")
        return np.frombuffer(
            audio.readframes(audio.getnframes()), dtype="<i2"
        ).copy(), audio.getframerate()


def replace_region(samples, rate, variant):
    """Crossfade a level-matched donor from the same recording into a region."""
    import numpy as np

    start, end = [round(value * rate) for value in variant["targetSeconds"]]
    donor_start = round(variant["donorStartSeconds"] * rate)
    fade = round(variant["crossfadeMs"] * rate / 1000)
    ref_start, ref_end = [round(value * rate) for value in variant["levelReferenceSeconds"]]
    count = end - start
    if (
        not 0 <= start < end <= len(samples)
        or not 0 <= donor_start < donor_start + count <= len(samples)
        or not 0 <= ref_start < ref_end <= len(samples)
        or not 1 < fade <= count // 2
        or not (donor_start + count <= start or donor_start >= end)
    ):
        raise ValueError("Invalid replacement or crossfade range.")
    donor = samples[donor_start : donor_start + count].astype(np.float64)
    reference = samples[ref_start:ref_end].astype(np.float64)
    donor_rms = float(np.sqrt(np.mean(donor**2)))
    target_rms = float(np.sqrt(np.mean(reference**2)))
    if donor_rms == 0 or target_rms == 0:
        raise ValueError("Replacement and level reference must be audible.")
    gain = min(target_rms / donor_rms, 0.99 * 32767 / float(np.max(np.abs(donor))))
    donor *= gain
    weight = np.ones(count, dtype=np.float64)
    ramp = (1 - np.cos(np.linspace(0, np.pi, fade))) / 2
    weight[:fade], weight[-fade:] = ramp, ramp[::-1]
    fixed = samples.copy()
    mixed = samples[start:end].astype(np.float64) * (1 - weight) + donor * weight
    if np.max(np.abs(mixed)) > 32767:
        raise ValueError("Replacement exceeds the PCM range.")
    fixed[start:end] = np.rint(mixed).astype("<i2")
    unchanged = np.ones(len(samples), dtype=np.float64)
    unchanged[start:end] = 1 - weight
    return (
        fixed,
        unchanged,
        {"donorGain": gain, "donorRms": donor_rms / 32768, "levelReferenceRms": target_rms / 32768},
    )


def write_audio(path, samples, rate):
    with wave.open(str(path), "wb") as audio:
        audio.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        audio.writeframes(samples.tobytes())


def prepare(spec_file, directory):
    import numpy as np

    spec = json.loads(spec_file.read_text(encoding="utf-8"))
    directory.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(spec_file, directory / "experiment.json")
    ui = spec["ui"]["cs"]
    esc = lambda value: html.escape(str(value), quote=True)

    def player(file):
        return '<audio controls preload="none" src="' + esc(file) + '"></audio>'

    page = [
        '<!doctype html><html lang="cs"><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1">',
        "<title>" + esc(ui["title"]) + "</title>",
        "<style>body{font:16px system-ui;background:#171c28;color:#edf1fa;margin:28px;line-height:1.5}"
        "main{max-width:1000px;margin:auto}td,th{padding:14px;text-align:left;border-bottom:1px solid #465065}"
        "audio{display:block;max-width:100%;width:290px}table{width:100%}.scroll{overflow:auto}"
        "button{padding:8px 16px}</style><main><h1>" + esc(ui["title"]) + "</h1>",
        "<p>" + esc(ui["instructions"]) + '</p><button id="stop">' + esc(ui["stop"]) + "</button>",
    ]
    report = {
        "id": spec["id"],
        "method": "localized-audio-edit",
        "listeningStatus": "awaiting-user-evaluation",
        "voices": [],
    }
    for item in spec.get("comparisons", []):
        shutil.copyfile(ROOT / item["source"], directory / item["file"])
        page += ["<h2>" + esc(item["labels"]["cs"]) + "</h2>", player(item["file"])]
    for voice in spec["voices"]:
        folder = directory / voice["directory"]
        folder.mkdir()
        original, rate = read_audio(ROOT / voice["source"])
        shutil.copyfile(ROOT / voice["source"], folder / "before.wav")
        shutil.copyfile(
            ROOT / voice["referenceDirectory"] / "reference.wav", folder / "reference.wav"
        )
        rows = [(ui["original"], "before", original)]
        record = {
            "voice": voice["id"],
            "source": voice["source"],
            "sourceSha256": hashlib.sha256((ROOT / voice["source"]).read_bytes()).hexdigest(),
            "centersSeconds": voice["centersSeconds"],
            "variants": [],
        }
        for variant in spec["variants"]:
            method = variant.get("method", "attenuation")
            details = {}
            if method == "replacement":
                fixed, gain, details = replace_region(original, rate, variant)
            elif method == "attenuation":
                fixed, gain = attenuate(
                    original,
                    rate,
                    voice["centersSeconds"],
                    variant["halfWindowMs"],
                    variant["minimumGain"],
                    variant.get("holdMs", 0),
                )
                assert np.max(np.abs(fixed.astype(np.int32))) <= np.max(
                    np.abs(original.astype(np.int32))
                )
            else:
                raise ValueError("Unsupported local repair method.")
            assert np.array_equal(fixed[gain == 1], original[gain == 1])
            assert len(fixed) == len(original)
            write_audio(folder / (variant["id"] + ".wav"), fixed, rate)
            rows.append((variant["labels"]["cs"], variant["id"], fixed))
            record["variants"].append(
                {
                    **variant,
                    **details,
                    "changedSamples": int(np.count_nonzero(fixed != original)),
                    "sha256": hashlib.sha256(
                        (folder / (variant["id"] + ".wav")).read_bytes()
                    ).hexdigest(),
                }
            )
        page += [
            "<h2>" + esc(voice["name"]) + "</h2><p>" + esc(ui["reference"]) + "</p>",
            player(voice["directory"] + "/reference.wav"),
            '<div class="scroll"><table><tr>',
            "<th>"
            + esc(ui["version"])
            + "</th><th>"
            + esc(ui["excerpt"])
            + "</th><th>"
            + esc(ui["full"])
            + "</th></tr>",
        ]
        start, end = [round(value * rate) for value in spec["excerptSeconds"]]
        if not 0 <= start < end <= len(original):
            raise ValueError("Invalid excerpt range.")
        for label, identifier, samples in rows:
            write_audio(folder / (identifier + "-excerpt.wav"), samples[start:end], rate)
            base = voice["directory"] + "/" + identifier
            page.append(
                "<tr><th>"
                + esc(label)
                + "</th><td>"
                + player(base + "-excerpt.wav")
                + "</td><td>"
                + player(base + ".wav")
                + "</td></tr>"
            )
        page.append("</table></div>")
        report["voices"].append(record)
    page.append("""</main><script>
const players = document.querySelectorAll('audio');
players.forEach(player => player.addEventListener('play', () => {
  players.forEach(other => { if (other !== player) other.pause(); });
}));
document.getElementById('stop').onclick = () => players.forEach(player => player.pause());
</script></html>""")
    (directory / "index.html").write_text("\n".join(page), encoding="utf-8")
    (directory / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print("Listening page: " + str(directory / "index.html"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", type=Path, default=ROOT / "data/vocal-reaction-local-repair.json")
    parser.add_argument(
        "--directory",
        type=Path,
        default=ROOT / "test-output/vocal-reactions/downloaded-laughter-local-repair",
    )
    args = parser.parse_args()
    limit_resources()
    prepare(args.spec.resolve(), args.directory.resolve())
