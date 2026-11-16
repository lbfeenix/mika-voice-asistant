"""Install the isolated, pinned CosyVoice listening environment on Windows."""

import os
from pathlib import Path
import subprocess
import sys
import venv

from vocal_reaction_lab import ROOT, settings
from lab_resources import child_flags, limit_resources


def run(command, name, env):
    log = ROOT / "logs" / ("cosyvoice-" + name + ".log")
    log.parent.mkdir(exist_ok=True)
    print("Running " + name + "; log: " + str(log), flush=True)
    with log.open("w", encoding="utf-8") as output:
        result = subprocess.run(
            [str(arg) for arg in command],
            cwd=ROOT,
            env=env,
            stdout=output,
            stderr=subprocess.STDOUT,
            creationflags=child_flags(),
        )
    if result.returncode:
        print(log.read_text(encoding="utf-8", errors="replace")[-6000:])
        raise RuntimeError(name + " failed. See " + str(log))


def main():
    limit_resources()
    print(
        "Installation may take several minutes. CPU affinity is limited to one logical processor at below-normal priority.",
        flush=True,
    )
    if os.name != "nt":
        raise RuntimeError("This installer currently supports Windows only.")
    options, _ = settings()
    base = ROOT / ".local/cosyvoice"
    source = ROOT / options["sourceDirectory"]
    bootstrap = base / "bootstrap/Scripts/python.exe"
    env = dict(
        os.environ,
        UV_CACHE_DIR=str(base / "cache"),
        UV_PYTHON_INSTALL_DIR=str(base / "python"),
        HF_HUB_DISABLE_TELEMETRY="1",
    )
    if not bootstrap.is_file():
        venv.EnvBuilder(with_pip=True).create(bootstrap.parent.parent)
    uv = bootstrap.parent / "uv.exe"
    if not uv.is_file():
        run([bootstrap, "-m", "pip", "install", "uv"], "bootstrap", env)
    if not source.exists():
        run(["git", "clone", "https://github.com/QwenAudio/CosyVoice.git", source], "clone", env)
        run(["git", "-C", source, "checkout", options["sourceRevision"]], "checkout", env)
    revision = subprocess.check_output(
        ["git", "-C", str(source), "rev-parse", "HEAD"], text=True
    ).strip()
    if revision != options["sourceRevision"]:
        raise RuntimeError(
            "Existing CosyVoice checkout differs from the configured revision; preserve it and select another sourceDirectory."
        )
    run(["git", "-C", source, "submodule", "update", "--init", "--recursive"], "submodules", env)
    python = ROOT / options["pythonPath"]
    if not python.is_file():
        run([uv, "venv", "--python", "3.11", python.parent.parent], "python", env)
    run(
        [
            uv,
            "pip",
            "install",
            "--python",
            python,
            "torch==2.3.1",
            "torchaudio==2.3.1",
            "--index-url",
            "https://download.pytorch.org/whl/cu121",
        ],
        "torch-install",
        env,
    )
    run(
        [
            uv,
            "pip",
            "install",
            "--python",
            python,
            "-r",
            ROOT / "scripts/cosyvoice-requirements.txt",
        ],
        "dependencies",
        env,
    )
    run([python, ROOT / "scripts/vocal_reaction_lab.py", "--download"], "model-download", env)
    print("Installation complete. Run vocal_reactions.cmd to generate the listening report.")


if __name__ == "__main__":
    main()
