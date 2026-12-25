"""Install the optional, pinned map and research components within Mika's local data."""

import argparse
import hashlib
import os
from pathlib import Path
import platform
import socket
import subprocess
import shutil
from urllib.request import urlretrieve
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / ".local"
COMPONENTS = {
    "world": (
        "gods-eye-view",
        "https://github.com/bilawalsidhu/gods-eye-view.git",
        "d2e5075e7addbf9214132bcb3e42492659576121",
    ),
    "research": (
        "last30days",
        "https://github.com/mvanhorn/last30days-skill.git",
        "d95277f2d684b4004383158cd71772e82dfd5cdb",
    ),
}
NODE_VERSION = "24.24.0"
WORLD_DEPENDENCIES_PATCH = ROOT / "data/world_map_dependencies.patch"
RESEARCH_ARXIV_PATCH = ROOT / "data/last30days_arxiv_rate.patch"
RESEARCH_HELPERS = (
    "github.com/mvanhorn/printing-press-library/library/other/arxiv/cmd/arxiv-pp-cli@b815f4cc4ec8054b6fec93c9f9a2e7f2220153ff",
    "github.com/mvanhorn/printing-press-library/library/media-and-entertainment/news-rss/cmd/news-rss-pp-cli@c511d152aa07135f3cbf100e9da6e2c7d1dc9ede",
)
GO_ARCHIVE = "go1.27.5.windows-amd64.zip"
GO_SHA256 = "d32fac0b088b92c35df5c230fd5e8a71f3b68c5196c5c53dd349cbcb989e1847"


def run(command, **kwargs):
    return subprocess.run(command, check=True, **kwargs)


def checkout(component):
    folder, url, revision = COMPONENTS[component]
    target = LOCAL / folder
    if target.exists():
        current = run(
            ["git", "-C", str(target), "rev-parse", "HEAD"], capture_output=True, text=True
        ).stdout.strip()
        if current != revision:
            raise RuntimeError(
                f"Existing installation at {target} uses a different revision. Keep or relocate it before installing the pinned version."
            )
    else:
        run(["git", "clone", "--no-checkout", "--depth", "1", url, str(target)])
        run(["git", "-C", str(target), "fetch", "--depth", "1", "origin", revision])
        run(["git", "-C", str(target), "checkout", "--detach", revision])
    return target


def patch_world_dependencies(target):
    apply_component_patch(target, WORLD_DEPENDENCIES_PATCH)


def apply_component_patch(target, patch):
    command = ["git", "-C", str(target), "apply"]
    applied = subprocess.run(
        [*command, "--reverse", "--check", str(patch)],
        capture_output=True,
    )
    if applied.returncode == 0:
        return
    run([*command, "--check", str(patch)])
    run([*command, str(patch)])


def install_world():
    with socket.socket() as connection:
        connection.settimeout(0.5)
        if connection.connect_ex(("127.0.0.1", 4173)) == 0:
            raise RuntimeError(
                "Exit Mika or stop the running world map before updating its dependencies."
            )
    target = checkout("world")
    patch_world_dependencies(target)
    runtime = LOCAL / "gods-eye-runtime"
    node = runtime / "node_modules" / "node" / "bin" / "node.exe"
    if not node.exists():
        run(["npm.cmd", "install", "--prefix", str(runtime), f"node@{NODE_VERSION}"])
    if (
        run([str(node), "--version"], capture_output=True, text=True).stdout.strip()
        != f"v{NODE_VERSION}"
    ):
        raise RuntimeError("The local map runtime uses a different Node.js version.")
    command = shutil.which("npm.cmd")
    if not command:
        raise RuntimeError("npm is required to install the local map runtime.")
    npm = Path(command).parent / "node_modules" / "npm" / "bin" / "npm-cli.js"
    if not npm.is_file():
        npm_root = run([command, "root", "-g"], capture_output=True, text=True).stdout.strip()
        npm = Path(npm_root) / "npm" / "bin" / "npm-cli.js"
    if not npm.is_file():
        raise RuntimeError("The npm command line could not be located.")
    env = dict(os.environ, PATH=str(node.parent) + os.pathsep + os.environ.get("PATH", ""))
    run([str(node), str(npm), "ci"], cwd=target, env=env)
    run([str(node), str(ROOT / "scripts/start-world-map.mjs"), "--build"], cwd=target, env=env)


def install_research_extras():
    apply_component_patch(checkout("research"), RESEARCH_ARXIV_PATCH)
    target = LOCAL / "last30days-tools"
    target.mkdir(exist_ok=True)
    go = target / "go" / "bin" / "go.exe"
    if not go.is_file():
        if os.name != "nt" or platform.machine().lower() not in {"amd64", "x86_64"}:
            raise RuntimeError("The portable research helper installation requires Windows x64.")
        archive = target / GO_ARCHIVE
        if not archive.is_file():
            urlretrieve(f"https://go.dev/dl/{GO_ARCHIVE}", archive)
        with archive.open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != GO_SHA256:
                raise RuntimeError("The Go runtime archive checksum does not match.")
        with ZipFile(archive) as source:
            source.extractall(target)
    env = dict(
        os.environ,
        PATH=str(go.parent) + os.pathsep + os.environ.get("PATH", ""),
        GOPATH=str(target / "gopath"),
        GOCACHE=str(target / "go-cache"),
        GOBIN=str(target),
        GOTOOLCHAIN="local",
    )
    for helper in RESEARCH_HELPERS:
        run([str(go), "install", helper], env=env)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("component", choices=["world", "research", "research-extras", "all"])
    args = parser.parse_args()
    LOCAL.mkdir(exist_ok=True)
    if args.component in ("world", "all"):
        install_world()
    if args.component in ("research", "all"):
        checkout("research")
    if args.component == "research-extras":
        install_research_extras()
