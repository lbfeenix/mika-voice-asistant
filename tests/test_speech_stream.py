"""HTTP streaming must flush the first PCM packet before generation completes."""

import json
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from mika import server
from mika.config_defaults import load_defaults


class SpeechStreamHttp(unittest.TestCase):
    def test_streaming_flushes_early_and_requires_opt_in_and_csrf(self):
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        release = threading.Event()
        values = load_defaults()["settings"]
        body = json.dumps({"voice": "xtts:cs:ana-florence", "text": "Test speech."}).encode()
        url = f"http://127.0.0.1:{http.server_port}/api/speech/stream"

        def packets(*args, **kwargs):
            yield {"ok": True, "event": "audio", "wav": "first"}
            if not release.wait(5):
                raise ValueError("The test did not release generation.")
            yield {"ok": True, "event": "done"}

        try:
            with urlopen(
                f"http://127.0.0.1:{http.server_port}/speech-stream.js", timeout=5
            ) as response:
                self.assertIn(b"HlasAudioStream", response.read())
            with (
                patch.object(server, "data_store") as store,
                patch.object(server.SPEECH, "stream", side_effect=packets) as stream,
            ):
                store.return_value.effective_settings.return_value = values
                store.return_value.boolean_setting.side_effect = values.__getitem__
                with self.assertRaises(HTTPError) as error:
                    urlopen(Request(url, data=body), timeout=5)
                self.assertEqual(error.exception.code, 403)
                with self.assertRaises(HTTPError) as error:
                    urlopen(
                        Request(url, data=body, headers={"X-Local-Token": server.APP_TOKEN}),
                        timeout=5,
                    )
                self.assertEqual(error.exception.code, 400)
                stream.assert_not_called()
                values["xttsAudioStreaming"] = True
                with urlopen(
                    Request(url, data=body, headers={"X-Local-Token": server.APP_TOKEN}), timeout=5
                ) as response:
                    self.assertIn("application/x-ndjson", response.headers["Content-Type"])
                    self.assertEqual(json.loads(response.readline())["wav"], "first")
                    self.assertFalse(release.is_set())
                    release.set()
                    self.assertEqual(json.loads(response.readline())["event"], "done")
                    self.assertEqual(response.read(), b"")
        finally:
            release.set()
            http.shutdown()
            http.server_close()


if __name__ == "__main__":
    unittest.main()
