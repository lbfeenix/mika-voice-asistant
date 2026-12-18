import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.storage import Store, validated_settings
from mika.windows_pixy import WindowsPixy


class PixyTests(unittest.TestCase):
    def test_command_and_setting_validation(self):
        helper = WindowsPixy(Path.cwd())
        with patch.object(helper.helper, "request", return_value={"zoom": 100}) as request:
            for command in (
                [],
                {"zoom": True},
                {"zoom": 99},
                {"zoom": 151},
                {"tracking": 1},
                {"tracking": True, "pan": 10},
                {"pan": 10},
                {"pan": 151, "tilt": 0},
                {"pan": 0, "tilt": -91},
                {"pan": False, "tilt": 0},
                {"pan": 0, "tilt": 0.5},
            ):
                with self.subTest(command=command), self.assertRaises(ValueError):
                    helper.control(command)
            request.assert_not_called()
            helper.control({"zoom": 100})
            helper.control({"tracking": False})
            helper.control({"pan": -12, "tilt": 23})
            self.assertEqual(
                [call.args[0] for call in request.call_args_list],
                [{"zoom": 100}, {"tracking": False}, {"pan": -12, "tilt": 23}],
            )
        values = {
            "cameraPixyCenter": {"pan": 0, "tilt": -12},
            "cameraPixyZoom": 112,
            "cameraPixyTracking": True,
            "cameraPixyInvertX": True,
            "cameraPixyInvertY": False,
        }
        self.assertEqual(validated_settings(values), values)
        for invalid in ({"pan": 1}, {"pan": True, "tilt": 0}, {"pan": 0, "tilt": 91}):
            with self.subTest(center=invalid), self.assertRaises(ValueError):
                validated_settings({"cameraPixyCenter": invalid})

    def test_saved_rotation_is_loaded_by_another_store(self):
        with TemporaryDirectory() as directory:
            store = Store(Path(directory))
            self.assertIsNone(store.effective_settings()["cameraPixyCenter"])
            center = {"pan": 0, "tilt": 18}
            store.patch_settings({"cameraPixyCenter": center})
            self.assertEqual(
                Store(Path(directory)).effective_settings()["cameraPixyCenter"], center
            )

    def test_http_commands_require_local_token(self):
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        Thread(target=http.serve_forever, daemon=True).start()
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        url = f"http://127.0.0.1:{http.server_port}/api/camera/pixy"
        token = {"X-Local-Token": server.APP_TOKEN}
        body = b'{"tracking":true}'
        with patch.object(server, "WINDOWS_PIXY") as helper:
            for request in (
                Request(url),
                Request(url, body),
                Request(url, body, {**token, "Origin": "https://example.com"}),
            ):
                with self.assertRaises(HTTPError) as error:
                    urlopen(request)
                self.assertEqual(error.exception.code, 403)
            helper.control.assert_not_called()
            helper.status.return_value = {"pan": 1, "tilt": 2, "mode": "manual"}
            with urlopen(Request(url + "?mode=1", headers=token)) as reply:
                self.assertEqual(json.load(reply), helper.status.return_value)
            helper.status.assert_called_once_with(mode=True)
            helper.control.return_value = {"mode": "tracking"}
            with urlopen(Request(url, body, token)) as reply:
                self.assertEqual(json.load(reply), {"mode": "tracking"})
            helper.control.assert_called_once_with({"tracking": True})
            move = b'{"pan":-4,"tilt":22}'
            helper.control.return_value = {"pan": -4, "tilt": 22}
            with urlopen(Request(url, move, token)) as reply:
                self.assertEqual(json.load(reply), helper.control.return_value)
            helper.control.assert_called_with({"pan": -4, "tilt": 22})
