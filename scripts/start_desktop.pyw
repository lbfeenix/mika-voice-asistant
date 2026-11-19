"""Launch the desktop prototype without keeping a console window open."""

import ctypes
import os
from pathlib import Path
import subprocess


def main():
    root = Path(__file__).resolve().parents[1]
    executable = root / "node_modules/electron/dist/electron.exe"
    try:
        if not executable.is_file():
            raise RuntimeError(
                "Desktop runtime is unavailable. Run npm ci and npm run setup:desktop."
            )
        environment = os.environ.copy()
        environment.pop("ELECTRON_RUN_AS_NODE", None)
        logs = root / "logs"
        logs.mkdir(exist_ok=True)
        with (logs / "desktop-launcher.log").open("ab") as output:
            subprocess.Popen(
                [str(executable), str(root / "scripts/desktop/main.cjs")],
                cwd=root,
                env=environment,
                stdin=subprocess.DEVNULL,
                stdout=output,
                stderr=output,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
    except (OSError, RuntimeError) as error:
        ctypes.windll.user32.MessageBoxW(None, str(error), "Mika desktop", 0x10)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
