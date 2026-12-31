from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.package_mobile_avatar import mobile_themes, package_avatar


class PackageMobileAvatarTests(unittest.TestCase):
    def test_mobile_palettes(self) -> None:
        palettes = mobile_themes(Path(__file__).resolve().parents[1] / "web")
        self.assertEqual(len(palettes), 14)
        self.assertEqual(palettes["dark-turquoise"]["accent"], "#18c8e6")
        self.assertEqual(palettes["light-green"]["card"], "#ffffff")
        for palette in palettes.values():
            for value in palette.values():
                self.assertRegex(value, "^#[a-fA-F0-9]{6}$")
        for mode in ("dark", "light"):
            for value in palettes[mode + "-gray"].values():
                self.assertEqual(value[1:3], value[3:5])
                self.assertEqual(value[3:5], value[5:])

    def test_copies_web_screen_and_avatar_into_android_assets(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "web/styles").mkdir(parents=True)
            css = Path(__file__).resolve().parents[1] / "web/styles/theme.css"
            (root / "web/styles/theme.css").write_bytes(css.read_bytes())
            (root / "web" / "assets" / "avatars").mkdir(parents=True)
            (root / "web" / "assets" / "avatars" / "avatar.vrm").write_bytes(b"vrm")
            (root / "web" / "mobile-dance.html").write_text("<main>dance</main>", encoding="utf-8")
            esbuild = root / "node_modules" / "esbuild" / "bin" / "esbuild"
            esbuild.parent.mkdir(parents=True)
            esbuild.write_text("", encoding="utf-8")
            assets = root / "mobile" / "app" / "src" / "main" / "assets"

            with (
                patch("scripts.package_mobile_avatar.shutil.which", return_value="node"),
                patch("scripts.package_mobile_avatar.subprocess.run") as run,
            ):
                bundle = package_avatar(root, assets)

            self.assertEqual((assets / "assets" / "avatars" / "avatar.vrm").read_bytes(), b"vrm")
            self.assertEqual(
                (assets / "mobile-dance.html").read_text(encoding="utf-8"), "<main>dance</main>"
            )
            self.assertEqual(bundle, assets / "mobile-dance.bundle.js")
            self.assertTrue(run.called)

    def test_missing_model_fails_before_build(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "web" / "assets" / "avatars").mkdir(parents=True)
            with self.assertRaises(FileNotFoundError):
                package_avatar(root, root / "assets", build=False)


if __name__ == "__main__":
    unittest.main()
