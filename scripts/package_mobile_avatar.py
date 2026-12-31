"""Package the offline VRM dance screen into an Android app's assets directory."""

from __future__ import annotations

import argparse
import colorsys
import json
import re
import shutil
import subprocess
from pathlib import Path


def palette_color(value: str, tokens: dict[str, str]) -> str:
    """Resolve the hex and HSL forms used by the shared theme."""
    if value.startswith("#"):
        if len(value) == 4:
            return "#" + "".join(channel * 2 for channel in value[1:])
        return value
    hue = float(tokens["hue"])
    saturation = float(tokens["saturation"].removesuffix("%"))
    factor = float(tokens["palette-saturation-factor"])
    match = re.fullmatch(
        r"hsl\(var\(--hue\) (?:var\(--saturation\)|calc\((\d+)% \* var\(--palette-saturation-factor\)\)) (\d+)%\)",
        value,
    )
    if not match:
        raise ValueError(f"Unsupported mobile color: {value}")
    if match[1]:
        saturation = int(match[1]) * factor
    rgb = colorsys.hls_to_rgb(hue / 360, int(match[2]) / 100, saturation / 100)
    return "#" + "".join(f"{round(channel * 255):02x}" for channel in rgb)


def mobile_themes(web_dir: Path) -> dict:
    """Resolve the web palettes once for native Android controls."""
    css = (web_dir / "styles/theme.css").read_text(encoding="utf-8")
    rules = {
        selector.strip(): dict(re.findall(r"--([\w-]+):\s*([^;]+);", body))
        for selector, body in re.findall(r":root([^{}]*)\{([^{}]*)\}", css)
    }
    colors = re.findall(r":root\[data-color='(\w+)'\]\s*\{", css)
    names = (
        "bg card surface line text muted accent accent-ink accent-border field-border "
        "button-border disabled-bg disabled-text disabled-border user-bg user-border status-bg"
    ).split()
    result = {}
    for mode in ("dark", "light"):
        for color in colors:
            selector = f"[data-color='{color}']"
            tokens = rules[""].copy()
            tokens.update(rules[selector])
            if mode == "light":
                tokens.update(rules["[data-theme='light']"])
            else:
                tokens.update(rules.get(selector + ":not([data-theme='light'])", {}))
            result[f"{mode}-{color}"] = {
                name: palette_color(tokens[name], tokens) for name in names
            }
    return result


def package_avatar(project_root: Path, assets_dir: Path, build: bool = True) -> Path:
    web_dir = project_root / "web"
    source_avatar = web_dir / "assets" / "avatars" / "avatar.vrm"
    if not source_avatar.is_file():
        raise FileNotFoundError(f"Offline avatar model not found: {source_avatar}")

    assets_dir.mkdir(parents=True, exist_ok=True)
    (assets_dir / "assets" / "avatars").mkdir(parents=True, exist_ok=True)
    shutil.copy2(source_avatar, assets_dir / "assets" / "avatars" / source_avatar.name)
    shutil.copy2(web_dir / "mobile-dance.html", assets_dir / "mobile-dance.html")
    shutil.copy2(web_dir / "styles/theme.css", assets_dir / "theme.css")
    (assets_dir / "themes.json").write_text(json.dumps(mobile_themes(web_dir)), encoding="utf-8")

    bundle = assets_dir / "mobile-dance.bundle.js"
    if build:
        node = shutil.which("node")
        esbuild = project_root / "node_modules" / "esbuild" / "bin" / "esbuild"
        if not node or not esbuild.is_file():
            raise RuntimeError(
                "Node.js and the pinned npm dependencies are required to bundle the avatar."
            )
        subprocess.run(
            [
                node,
                str(esbuild),
                str(web_dir / "mobile-dance.mjs"),
                "--bundle",
                "--format=iife",
                f"--outfile={bundle}",
            ],
            cwd=project_root,
            check=True,
        )
    return bundle


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument(
        "--assets-dir",
        type=Path,
        help="Android app assets directory (defaults to mobile/app/src/main/assets).",
    )
    args = parser.parse_args()
    assets_dir = args.assets_dir or args.project_root / "mobile" / "app" / "src" / "main" / "assets"
    result = package_avatar(args.project_root.resolve(), assets_dir.resolve())
    print(f"Packaged offline dance assets in {result.parent}")


if __name__ == "__main__":
    main()
