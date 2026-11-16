"""Synthetic native capture and HTTP checks; no real sound device is opened."""

import json
import socket
from concurrent.futures import ThreadPoolExecutor
import threading
import time
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np
from mika import server
from mika.music_capture import MusicCapture, MusicCaptureError, MusicCaptureBusy, WindowsLoopback

SESSION = "music-session-owner-001"
OTHER = "music-session-other-002"


class FakeProvider:
    label = "Test native source"

    def devices(self):
        return [{"id": "headphones", "name": "Test headphones", "default": True}]

    def open(self, device, on_frame, on_error):
        self.device, self.on_frame, self.on_error = device, on_frame, on_error
        self.handle = Mock()
        self.handle.active.return_value = True
        return self.handle


class CaptureTests(unittest.TestCase):
    def setUp(self):
        self.now = 100.0
        self.provider = FakeProvider()
        self.capture = MusicCapture({"test-native": self.provider}, clock=lambda: self.now)
        self.addCleanup(self.capture.close)

    def start(self):
        return self.capture.start(SESSION, "test-native", "headphones")

    def test_registry_frames_and_owner(self):
        self.assertTrue(self.capture.sources()["sources"][0]["available"])
        self.assertIsNone(self.capture.session)
        self.assertEqual(self.start()["session"], SESSION)
        self.assertEqual(self.provider.device, "headphones")
        self.now += 0.05
        self.provider.on_frame(0.2, [-30] * 1024, 44100)
        frame = self.capture.snapshot(SESSION)["frame"]
        self.assertAlmostEqual(frame["time"], 0.05)
        self.assertEqual(frame["sampleRate"], 44100)
        self.assertEqual(frame["sequence"], 1)
        self.assertNotIn("samples", frame)
        with self.assertRaises(MusicCaptureBusy):
            self.capture.start(OTHER, "test-native")
        with self.assertRaises(MusicCaptureError):
            self.capture.snapshot(OTHER)
        self.capture.stop(OTHER)
        self.provider.handle.close.assert_not_called()
        self.capture.stop(SESSION)
        self.provider.handle.close.assert_called_once()
        with self.assertRaises(MusicCaptureError):
            self.capture.snapshot(SESSION)

    def test_discovery_waits_for_other_native_operations(self):
        entered = threading.Event()
        original = self.provider.devices

        def devices():
            entered.set()
            return original()

        self.provider.devices = devices
        with ThreadPoolExecutor(max_workers=2) as workers:
            for operation in (self.capture.sources, self.start):
                entered.clear()
                attempted = threading.Event()

                def discover():
                    attempted.set()
                    return self.capture.sources()

                # start/stop already hold this lock while operating on PortAudio.
                with self.capture.lock:
                    future = workers.submit(discover)
                    self.assertTrue(attempted.wait(1))
                    try:
                        self.assertFalse(
                            entered.wait(0.1), "Device discovery must wait for native operations"
                        )
                        operation()
                    finally:
                        entered.clear()
                self.assertTrue(future.result(timeout=2)["sources"][0]["available"])
                self.assertTrue(entered.is_set())

        self.capture.stop(SESSION)

    def test_lease_silence_and_late_callbacks(self):
        self.start()
        self.now += 0.3
        silent = self.capture.snapshot(SESSION)["frame"]
        self.assertEqual(silent["rms"], 0)
        self.assertEqual(len(silent["spectrum"]), 1024)
        self.now += 4
        self.capture.snapshot(SESSION)
        self.now += 4
        self.capture.snapshot(SESSION)
        self.now += 6
        with self.assertRaises(MusicCaptureError):
            self.capture.snapshot(SESSION)
        self.provider.handle.close.assert_called_once()
        self.provider.on_frame(0.4, [-20] * 1024, 48000)
        self.assertIsNone(self.capture.frame)

    def test_batch_cursor_and_bounded_backlog(self):
        self.start()
        for _ in range(3):
            self.now += 0.04
            self.provider.on_frame(0.2, [-30] * 1024, 48000)
        batch = self.capture.snapshot(SESSION, "0")
        self.assertEqual([frame["sequence"] for frame in batch["frames"]], [1, 2, 3])
        self.assertEqual(batch["dropped"], 0)
        self.assertEqual(
            [frame["sequence"] for frame in self.capture.snapshot(SESSION, "2")["frames"]], [3]
        )
        self.assertEqual(self.capture.snapshot(SESSION, "3")["frames"], [])
        for cursor in ("-1", "4", "bad"):
            with self.subTest(cursor=cursor), self.assertRaises(ValueError):
                self.capture.snapshot(SESSION, cursor)
        for _ in range(97):
            self.now += 0.04
            self.provider.on_frame(0.2, [-30] * 1024, 48000)
        batch = self.capture.snapshot(SESSION, "0")
        self.assertEqual(len(batch["frames"]), 96)
        self.assertEqual(batch["dropped"], 4)
        self.capture.stop(SESSION)
        self.assertFalse(self.capture.frames)

    def test_stop_before_start_and_validation(self):
        self.capture.stop(SESSION)
        with self.assertRaisesRegex(MusicCaptureError, "cancelled"):
            self.start()
        for session, source, device in [
            (None, "test-native", ""),
            ("short", "test-native", ""),
            (OTHER, "bad", ""),
            (OTHER, "test-native", []),
        ]:
            with self.subTest(session=session), self.assertRaises(ValueError):
                self.capture.start(session, source, device)

    def test_watchdog_releases_capture_without_more_requests(self):
        provider = FakeProvider()
        capture = MusicCapture({"test-native": provider}, lease=0.05)
        self.addCleanup(capture.close)
        capture.start(SESSION, "test-native")
        closed = threading.Event()
        provider.handle.close.side_effect = closed.set
        self.assertTrue(
            closed.wait(1.5), "An abandoned capture must close without a further HTTP request"
        )
        self.assertIsNone(capture.session)

    def test_device_error_and_failed_open(self):
        self.provider.open = Mock(side_effect=OSError("Device unavailable"))
        with self.assertRaisesRegex(MusicCaptureError, "Could not open"):
            self.start()
        self.assertIsNone(self.capture.session)
        self.provider.open = FakeProvider.open.__get__(self.provider)
        self.start()
        self.provider.on_error("Device disconnected")
        with self.assertRaisesRegex(MusicCaptureError, "Device disconnected"):
            self.capture.snapshot(SESSION)
        self.capture.stop(SESSION)
        self.provider.handle.close.assert_called_once()

    def test_unavailable_platform_or_dependency(self):
        provider = WindowsLoopback()
        with (
            patch("mika.music_capture.sys.platform", "linux"),
            self.assertRaisesRegex(MusicCaptureError, "only available"),
        ):
            provider.module()
        with (
            patch("mika.music_capture.sys.platform", "win32"),
            patch("mika.music_capture.importlib.import_module", side_effect=ImportError),
            self.assertRaisesRegex(MusicCaptureError, "setup.cmd"),
        ):
            provider.module()

    def test_stereo_spectrum_without_phase_cancellation(self):
        provider, module, audio, stream = WindowsLoopback(), Mock(), Mock(), Mock()
        module.PyAudio.return_value = audio
        device = {
            "index": 2,
            "isLoopbackDevice": True,
            "maxInputChannels": 2,
            "defaultSampleRate": 48000,
        }
        audio.get_loopback_device_info_generator.return_value = iter([device])
        audio.open.return_value = stream
        signal = 0.5 * np.sin(2 * np.pi * 1000 * np.arange(2048) / 48000)
        data = np.column_stack((signal, -signal)).astype(np.float32).tobytes()
        frames, errors = [], []
        with patch.object(provider, "module", return_value=module):
            handle = provider.open("2", lambda *frame: frames.append(frame), errors.append)
        callback = audio.open.call_args.kwargs["stream_callback"]
        callback(data, 2048, {}, 0)
        rms, spectrum, rate = frames[0]
        self.assertGreater(rms, 0.3)
        self.assertEqual(rate, 48000)
        self.assertEqual(len(spectrum), 1024)
        self.assertAlmostEqual(int(np.argmax(spectrum)) * 48000 / 2048, 1000, delta=25)
        self.assertFalse(errors)
        handle.close()
        stream.close.assert_called_once()
        audio.terminate.assert_called_once()


class NativeHttpTests(unittest.TestCase):
    def setUp(self):
        self.provider = FakeProvider()
        self.capture = MusicCapture({"test-native": self.provider})
        self.addCleanup(self.capture.close)
        patched = patch.object(server, "MUSIC_CAPTURE", self.capture)
        patched.start()
        self.addCleanup(patched.stop)
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)
        self.url = f"http://127.0.0.1:{self.http.server_port}"

    def request(self, path, data=None, token=True, session="", origin=None, after=None):
        headers = {"Content-Type": "application/json", "X-Music-Session": session}
        if token:
            headers["X-Local-Token"] = server.APP_TOKEN
        if origin:
            headers["Origin"] = origin
        if after is not None:
            headers["X-Music-After"] = after
        request = Request(
            self.url + "/api/music/" + path,
            data=json.dumps(data).encode() if data is not None else None,
            headers=headers,
        )
        with urlopen(request) as response:
            return json.load(response)

    def test_token_origin_ownership_and_assets(self):
        for path, data in [
            ("sources", None),
            ("frame", None),
            ("stream", None),
            ("start", {"session": SESSION}),
            ("stop", {"session": SESSION}),
        ]:
            with self.subTest(path=path), self.assertRaises(HTTPError) as error:
                self.request(path, data, token=False)
            self.assertEqual(error.exception.code, 403)
        with self.assertRaises(HTTPError) as error:
            self.request(
                "start", {"session": SESSION, "source": "test-native"}, origin="https://example.com"
            )
        self.assertEqual(error.exception.code, 403)
        self.assertTrue(self.request("sources")["sources"][0]["available"])
        self.assertIsNone(self.capture.session)
        self.request(
            "start", {"session": SESSION, "source": "test-native", "deviceId": "headphones"}
        )
        self.provider.on_frame(0.2, [-30] * 1024, 48000)
        self.assertEqual(self.request("frame", session=SESSION)["frame"]["rms"], 0.2)
        self.assertEqual(len(self.request("frame", session=SESSION, after="0")["frames"]), 1)
        self.assertEqual(self.request("frame", session=SESSION, after="1")["frames"], [])
        with self.assertRaises(HTTPError) as error:
            self.request("frame", session=SESSION, after="bad")
        self.assertEqual(error.exception.code, 400)
        with self.assertRaises(HTTPError):
            self.request("frame", session=OTHER)
        with self.assertRaises(HTTPError):
            self.request("stream", session=OTHER)
        with self.assertRaises(HTTPError) as error:
            self.request("start", {"session": OTHER, "source": "test-native"})
        self.assertEqual(error.exception.code, 409)
        self.request("stop", {"session": SESSION})
        self.provider.handle.close.assert_called_once()
        for name in ("music-native.mjs", "music-sources.mjs"):
            with urlopen(self.url + "/" + name) as response:
                self.assertEqual(response.headers.get_content_type(), "text/javascript")

    def test_stream_delivers_new_frames_on_one_connection_and_stops(self):
        self.request("start", {"session": SESSION, "source": "test-native"})
        self.provider.on_frame(0.2, [-30] * 1024, 48000)
        request = Request(
            self.url + "/api/music/stream",
            headers={
                "X-Local-Token": server.APP_TOKEN,
                "X-Music-Session": SESSION,
                "X-Music-After": "0",
            },
        )
        with urlopen(request, timeout=2) as response:
            self.assertEqual(response.headers.get_content_type(), "application/x-ndjson")
            first = json.loads(response.readline())
            self.assertEqual(first["frames"][0]["sequence"], 1)
            self.provider.on_frame(0.4, [-20] * 1024, 48000)
            while True:
                packet = json.loads(response.readline())
                if packet["frames"]:
                    break
            self.assertEqual(packet["frames"][0]["sequence"], 2)
            self.request("stop", {"session": SESSION})
            while "error" not in json.loads(response.readline()):
                pass
            self.assertEqual(response.read(), b"")
        self.provider.handle.close.assert_called_once()

    def test_disconnected_stream_releases_capture(self):
        self.request("start", {"session": SESSION, "source": "test-native"})
        request = Request(
            self.url + "/api/music/stream",
            headers={"X-Local-Token": server.APP_TOKEN, "X-Music-Session": SESSION},
        )
        response = urlopen(request, timeout=2)
        response.readline()
        response.fp.raw._sock.shutdown(socket.SHUT_RDWR)
        response.close()
        deadline = time.monotonic() + 2
        while self.capture.session and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertIsNone(self.capture.session)
        self.provider.handle.close.assert_called_once()
