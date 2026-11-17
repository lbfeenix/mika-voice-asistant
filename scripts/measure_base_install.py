"""Build and measure a fresh base without copying user data or optional voice runtimes."""

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import venv

from mika.install_sizes import tree_size

ROOT = Path(__file__).resolve().parents[1]

SMOKE_SCRIPT = """
import importlib.util
import json
from pathlib import Path
from mika import server

assert server.MODEL is None and server.RECOGNITION.process is None
for package in ('faster_whisper', 'torch', 'TTS', 'cosyvoice'):
    assert importlib.util.find_spec(package) is None, package
for language, voice in [('cs', 'cs_CZ-kasandra-medium'), ('en', 'en_US-amy-medium')]:
    samples = json.loads(Path(f'data/tts-listening-samples.{language}.json').read_text(encoding='utf-8'))
    audio, timing = server.SPEECH.synthesize(samples['samples'][0]['text'], voice)
    assert audio.startswith(b'RIFF') and len(audio) > 44
    print(voice, len(audio), timing)
print('Base server and both Piper voices work without optional voice engines.')
"""


def measure(directory):
    directory = Path(directory).resolve()
    allowed = (ROOT / "test-output").resolve()
    if not directory.is_relative_to(allowed) or directory == allowed or directory.exists():
        raise ValueError("Choose a new directory inside test-output for the clean installation.")
    directory.mkdir(parents=True)
    log_directory = ROOT / "logs"
    log_directory.mkdir(exist_ok=True)
    log_path = log_directory / ("clean-base-" + directory.name + ".log")
    files = subprocess.check_output(
        [
            "git",
            "ls-files",
            "--cached",
            "--others",
            "--exclude-standard",
            "--",
            "mika",
            "scripts",
            "data",
            "web",
            "config.defaults.json",
            "requirements.txt",
            "start.cmd",
            "setup.cmd",
            "setup_stt.cmd",
            "setup_xtts.cmd",
            "setup_cosyvoice.cmd",
        ],
        cwd=ROOT,
        text=True,
    ).splitlines()
    excluded = json.loads((ROOT / "data/base-installation.json").read_text(encoding="utf-8"))[
        "excludedDataFiles"
    ]
    for name in files:
        if name.startswith("data/") and Path(name).name in excluded:
            continue
        source = ROOT / name
        if source.is_file():
            destination = directory / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
    print("Creating clean Python environment: " + str(directory), flush=True)
    venv.EnvBuilder(with_pip=True).create(directory / ".venv")
    python = directory / ".venv/Scripts/python.exe"

    commands = [
        [
            python,
            "-m",
            "pip",
            "install",
            "--no-cache-dir",
            "--report",
            directory / "dependencies.json",
            "-r",
            directory / "requirements.txt",
        ],
        [
            python,
            "-m",
            "piper.download_voices",
            "--download-dir",
            directory / "models/piper",
            "cs_CZ-kasandra-medium",
            "en_US-amy-medium",
        ],
        [
            python,
            "-c",
            SMOKE_SCRIPT,
        ],
    ]
    with log_path.open("w", encoding="utf-8") as output:
        for command in commands:
            print("Running: " + " ".join(str(part) for part in command), flush=True)
            subprocess.run(
                [str(part) for part in command],
                cwd=directory,
                check=True,
                stdout=output,
                stderr=subprocess.STDOUT,
                env=dict(os.environ, PYTHONUNBUFFERED="1", PIP_NO_INPUT="1"),
            )
    payload = tree_size(directory)
    # A venv uses the host Python installation; include it separately, without counting it as copied.
    base_python = tree_size(Path(sys.base_prefix))
    report = {
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "pythonVersion": sys.version,
        "installation": str(directory),
        "payload": payload,
        "environment": tree_size(directory / ".venv"),
        "voices": tree_size(directory / "models/piper"),
        "hostPython": base_python,
        "payloadPlusHostPythonFileBytes": payload["fileBytes"] + base_python["fileBytes"],
        "limitations": [
            "The virtual environment depends on host Python; no standalone Python runtime or desktop wrapper has been built.",
            "Disk allocation is measured per tree; cross-tree hard links are not deduplicated.",
            "No optional STT, XTTS, CosyVoice, camera downloads, experimental evaluation data, user settings, user audio or history were copied.",
        ],
        "logFile": str(log_path),
    }
    report_path = directory.parent / (directory.name + "-sizes.json")
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    measure(parser.parse_args().directory)
