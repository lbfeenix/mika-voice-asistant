"""Install the optional local voice engine without changing Mika's main environment."""

import argparse
import os
from pathlib import Path
import subprocess
import venv

ROOT = Path(__file__).resolve().parents[1]


def install(python):
    python = Path(python).resolve()
    if not python.is_file():
        expected = (ROOT / ".local/xtts-venv/Scripts/python.exe").resolve()
        if python != expected:
            raise ValueError(
                "The custom XTTS Python environment is missing. Create it before selecting an XTTS voice."
            )
        venv.EnvBuilder(with_pip=True).create(python.parent.parent)
    incomplete = python.parent.parent / ".voice-install-incomplete"
    incomplete.write_text("Pending local voice engine installation.\n", encoding="utf-8")
    for arguments in (
        [
            "torch==2.8.0",
            "torchaudio==2.8.0",
            "--index-url",
            "https://download.pytorch.org/whl/cu126",
        ],
        ["-r", str(ROOT / "scripts/xtts-requirements.txt")],
    ):
        subprocess.run(
            [str(python), "-m", "pip", "install", *arguments],
            check=True,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
    incomplete.unlink()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--python-path", type=Path, default=ROOT / ".local/xtts-venv/Scripts/python.exe"
    )
    install(parser.parse_args().python_path)
