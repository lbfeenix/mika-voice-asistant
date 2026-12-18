"""Private JSON protocol for an interruptible local Whisper model."""

import base64
import contextlib
import io
import json
import gc
import os
from pathlib import Path
import sys

from mika.recognition_model import model_path, create_model


def main():
    root = Path(__file__).resolve().parents[1]
    os.environ.setdefault("HF_HOME", str(root / "models/huggingface"))
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
    handles = []
    if os.name == "nt":
        for package in ("cublas", "cudnn", "cuda_nvrtc"):
            directory = Path(sys.prefix) / "Lib/site-packages/nvidia" / package / "bin"
            if directory.is_dir():
                handles.append(os.add_dll_directory(str(directory)))
                os.environ["PATH"] = str(directory) + os.pathsep + os.environ.get("PATH", "")
    model = None
    key = None

    protocol = sys.stdout
    with contextlib.redirect_stdout(sys.stderr):
        for line in sys.stdin.buffer:
            try:
                if len(line) > 8 * 1024 * 1024:
                    raise ValueError("The recognition request is too large.")
                request = json.loads(line)
                if request["action"] == "prepare":
                    requested = (request["model"], request["device"])
                    if key != requested:
                        path = model_path(request["model"], request["cached_only"])
                        if path is not None:
                            model = None
                            key = None
                            gc.collect()
                            model = create_model(path, request["device"])
                            key = requested
                    result = {"loaded": key == requested}
                elif request["action"] == "transcribe":
                    if model is None:
                        raise ValueError("The recognition model is not loaded.")
                    segments, info = model.transcribe(
                        io.BytesIO(base64.b64decode(request["audio"])), **request["options"]
                    )
                    fields = (
                        "start",
                        "end",
                        "text",
                        "avg_logprob",
                        "no_speech_prob",
                        "compression_ratio",
                    )
                    result = {
                        "segments": [
                            {
                                **{key: getattr(part, key) for key in fields},
                                **(
                                    {
                                        "words": [
                                            {
                                                "start": word.start,
                                                "end": word.end,
                                                "word": word.word,
                                                "probability": word.probability,
                                            }
                                            for word in part.words
                                        ]
                                    }
                                    if part.words is not None
                                    else {}
                                ),
                            }
                            for part in segments
                        ],
                        "language": info.language,
                    }
                else:
                    raise ValueError("Unknown recognition action.")
                result["ok"] = True
            except Exception as error:
                result = {"ok": False, "error": str(error)}
            protocol.write(json.dumps(result) + "\n")
            protocol.flush()


if __name__ == "__main__":
    main()
