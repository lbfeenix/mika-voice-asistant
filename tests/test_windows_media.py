import json
from pathlib import Path
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.windows_media import MediaSessionError, WindowsMedia


class WindowsMediaTests(unittest.TestCase):
    def test_controller_validates_commands_and_session_ids(self):
        helper = WindowsMedia(Path.cwd())
        identifier = "a" * 32
        with patch.object(helper, "_request", return_value={"ok": True}) as request:
            for body in (
                {"id": identifier, "action": "list"},
                {"id": "0; command", "action": "pause"},
                {"id": identifier, "action": []},
                {"id": identifier, "action": "pause", "app": "Browser"},
            ):
                with self.subTest(body=body), self.assertRaises(MediaSessionError):
                    helper.control(body)
            request.assert_not_called()
            body = {"id": identifier, "action": "pause"}
            self.assertEqual(helper.control(body), {"ok": True})
            request.assert_called_once_with(body)

    def test_http_list_and_control_require_token_and_preserve_selected_id(self):
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        url = f"http://127.0.0.1:{http.server_port}/api/music/windows-media"
        token = {"X-Local-Token": server.APP_TOKEN}
        session = {"id": "b" * 32, "app": "Browser", "controls": {"play": True}}
        command = {"id": session["id"], "action": "play"}
        body = json.dumps(command).encode()
        with patch.object(server, "WINDOWS_MEDIA") as helper:
            helper.list.return_value = {"sessions": [session]}
            helper.control.return_value = {"ok": True}
            for request in (Request(url), Request(url, body)):
                with self.assertRaises(HTTPError) as error:
                    urlopen(request)
                self.assertEqual(error.exception.code, 403)
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(url, body, {**token, "Origin": "https://example.com"}))
            self.assertEqual(error.exception.code, 403)
            helper.control.assert_not_called()
            with urlopen(Request(url, headers=token)) as reply:
                self.assertEqual(json.load(reply), {"sessions": [session]})
            with urlopen(Request(url, body, token)) as reply:
                self.assertEqual(json.load(reply), {"ok": True})
            helper.control.assert_called_once_with(command)
            helper.control.side_effect = MediaSessionError(409, "The selected session has ended.")
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(url, body, token))
            self.assertEqual(error.exception.code, 409)
