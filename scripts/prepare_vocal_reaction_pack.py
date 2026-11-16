"""Promote selected evaluated WAV clips to a reusable voice-specific pack."""

import argparse
import json
from pathlib import Path
import sys

if __package__:
    from .lab_resources import limit_resources
    from .vocal_reaction_lab import ROOT, read_json
else:
    from lab_resources import limit_resources
    from vocal_reaction_lab import ROOT, read_json

sys.path.insert(0, str(ROOT))
from mika.vocal_reactions import ID, VocalReactions, audio_details


def prepare(specification):
    spec = read_json(specification)
    if not isinstance(spec.get("id"), str) or not ID.fullmatch(spec["id"]):
        raise ValueError("Invalid pack ID.")
    library = VocalReactions(ROOT)
    base = library.directory()
    if base is None:
        raise ValueError("The vocal reaction library is disabled.")
    directory = base / spec["id"]
    if directory.exists():
        raise ValueError("The pack already exists. Preserve it and choose a new pack ID.")
    manifest = {
        "version": 1,
        "id": spec["id"],
        "voice": spec["voice"],
        "referenceSha256": spec["referenceSha256"],
        "clips": [],
    }
    prepared = []
    seen = set()
    for selected in spec["clips"]:
        identifier = selected["id"]
        if not isinstance(identifier, str) or not ID.fullmatch(identifier) or identifier in seen:
            raise ValueError("Invalid or duplicate clip ID.")
        seen.add(identifier)
        report_path = ROOT / selected["sourceReport"]
        report = read_json(report_path)
        if (
            report["voice"] != spec["voice"]
            or report["reference_sha256"] != spec["referenceSha256"]
        ):
            raise ValueError("A selected clip belongs to a different voice reference.")
        matches = [
            clip
            for clip in report["clips"]
            if clip["id"] == selected["sourceClipId"] and "file" in clip
        ]
        if (
            len(matches) != 1
            or matches[0]["file"] != selected["sourceClipId"] + ".wav"
            or not ID.fullmatch(selected["sourceClipId"])
        ):
            raise ValueError("Invalid source clip.")
        data = (report_path.parent / matches[0]["file"]).read_bytes()
        details = audio_details(data)
        manifest["clips"].append(
            {
                "id": identifier,
                "file": identifier + ".wav",
                "kind": selected["kind"],
                "labels": selected["labels"],
                **details,
                "source": {
                    "clip": selected["sourceClipId"],
                    "report": selected["sourceReport"],
                    "seed": matches[0].get("seed"),
                    "modelRevision": report.get("model_revision"),
                },
            }
        )
        prepared.append((identifier + ".wav", data))
    directory.mkdir(parents=True)
    for name, data in prepared:
        (directory / name).write_bytes(data)
    (directory / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    library.catalog(spec["voice"])
    print("Prepared pack: " + str(directory))
    print("Audio bytes: " + str(sum(len(data) for _, data in prepared)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("specification", type=Path)
    args = parser.parse_args()
    limit_resources()
    prepare(args.specification.resolve())
