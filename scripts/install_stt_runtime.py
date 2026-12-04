"""Install optional speech recognition without changing the application environment."""

import argparse
import os
from pathlib import Path
import subprocess
import venv

from mika.recognition_backend import RecognitionBackend
from mika.recognition_model import LOCAL_MODELS

ROOT = Path(__file__).resolve().parents[1]


def install(root=ROOT, model=None):
    root = Path(root)
    options = RecognitionBackend(root).options()
    if not options["pythonPath"]:
        raise ValueError("Speech recognition is disabled by an empty Python path.")
    python = (root / options["pythonPath"]).resolve()
    if not python.is_file():
        expected = (root / ".local/stt-venv/Scripts/python.exe").resolve()
        if python != expected:
            raise ValueError(
                "Create the custom recognition Python environment before installation."
            )
        venv.EnvBuilder(with_pip=True).create(python.parent.parent)
    incomplete = python.parent.parent / ".stt-install-incomplete"
    incomplete.write_text("Pending speech recognition installation.\n", encoding="utf-8")
    subprocess.run(
        [str(python), "-m", "pip", "install", "-r", str(root / "scripts/stt-requirements.txt")],
        check=True,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
    )
    subprocess.run(
        [str(python), "-c", "from faster_whisper import WhisperModel"],
        check=True,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
    )
    if model is not None:
        if model not in LOCAL_MODELS:
            raise ValueError("Unknown recognition model.")
        subprocess.run(
            [
                str(python),
                "-c",
                "from faster_whisper.utils import download_model; import sys; download_model(sys.argv[1])",
                model,
            ],
            env=dict(os.environ, HF_HOME=str(root / "models/huggingface")),
            check=True,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
    incomplete.unlink()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=LOCAL_MODELS)
    install(model=parser.parse_args().model)
