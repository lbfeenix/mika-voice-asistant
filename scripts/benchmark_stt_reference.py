"""Compare unchanged recognition settings with reference speech before or after saved audio."""

import argparse
import io
import json
from pathlib import Path
import sys
import time
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from mika.recognition_backend import RecognitionBackend
from mika.recognition_reference import (
    join_reference,
    crop_words,
    read_pcm,
    write_pcm,
    target_segments,
)
from mika.stt_quality import transcription_quality


def text_key(text):
    return " ".join(
        "".join(
            char if char.isalnum() else " " for char in unicodedata.normalize("NFC", text.lower())
        ).split()
    )


def benchmark(reference, records, output, expected, model=None):
    backend = RecognitionBackend(ROOT)
    output.mkdir(parents=True, exist_ok=True)
    reference_data = reference.read_bytes()
    (output / "reference.wav").write_bytes(reference_data)
    snapshots = []
    # Freeze all inputs before inference; live diagnostic retention may rotate them.
    for path in records:
        record = json.loads(path.read_text(encoding="utf-8"))
        target = (ROOT / record["audio_file"]).read_bytes()
        destination = output / f"{record['id']}-original.wav"
        destination.write_bytes(target)
        record["audio_file"] = destination.resolve().relative_to(ROOT).as_posix()
        (output / f"{record['id']}.json").write_text(
            json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        snapshots.append((record, target))
    report = []
    try:
        for record, target in snapshots:
            options = record["options"]
            tuning = options["tuning"]
            name, device = model or options["model"], options["device"]
            if not backend.prepare(name, device, True):
                raise RuntimeError("The selected recognition model is not cached.")
            # Use the same context for all placements, based on the original request.
            context = {}
            if record["result"].get("command_context_applied"):
                context["initial_prompt"] = options["context"]
            elif options.get("automatic") and options.get("hints"):
                context["hotwords"] = options["hints"]
            for control in (False, True):
                audio = write_pcm(bytes(len(read_pcm(target)))) if control else target
                for mode in ("original", "before", "after"):
                    if mode == "original":
                        combined, start, end = audio, 0, len(read_pcm(audio)) / 32000
                    else:
                        combined, start, end = join_reference(audio, reference_data, mode)
                    started = time.perf_counter()
                    segments, info = backend.transcribe(
                        io.BytesIO(combined),
                        language=options["language"],
                        task="transcribe",
                        beam_size=tuning["beamSize"],
                        temperature=tuning["temperature"],
                        condition_on_previous_text=tuning["conditionOnPreviousText"],
                        vad_filter=options["vad"],
                        word_timestamps=True,
                        vad_parameters={
                            "threshold": tuning["vadThreshold"],
                            "min_speech_duration_ms": tuning["vadMinSpeechMs"],
                            "min_silence_duration_ms": tuning["vadSilenceMs"],
                            "speech_pad_ms": tuning["vadSpeechPadMs"],
                        },
                        **context,
                    )
                    segments = list(segments)
                    text, words, ambiguous = crop_words(segments, start, end)
                    measured = segments
                    if mode == "after":
                        measured, ambiguous = target_segments(segments, end)
                    _, quality_warning = transcription_quality(
                        measured, options["quality"], tuning["qualityLevels"]
                    )
                    item = {
                        "id": record["id"],
                        "mode": mode,
                        "silence_control": control,
                        "model": name,
                        "text": text,
                        "boundary_ambiguous": ambiguous,
                        "quality_warning": quality_warning,
                        "accepted": not ambiguous and not quality_warning,
                        "exact_match": not ambiguous
                        and text_key(text) == text_key("" if control else expected),
                        "full_text": " ".join(part.text.strip() for part in segments),
                        "words": words,
                        "seconds": round(time.perf_counter() - started, 3),
                    }
                    report.append(item)
                    (output / "results.json").write_text(
                        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
                    )
                    print(
                        json.dumps(
                            {
                                key: value
                                for key, value in item.items()
                                if key not in ("words", "full_text")
                            },
                            ensure_ascii=True,
                        ),
                        flush=True,
                    )
    finally:
        backend.close()
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--records", type=Path, nargs="+", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--expected", required=True)
    parser.add_argument("--model", choices=("turbo", "large-v3"))
    args = parser.parse_args()
    benchmark(args.reference, args.records, args.output, args.expected, args.model)


if __name__ == "__main__":
    main()
