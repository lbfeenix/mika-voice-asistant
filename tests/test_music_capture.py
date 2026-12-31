"""Synthetic native capture and HTTP checks; no real sound device is opened."""

import io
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
from mika import loopback_worker, server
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


class LoopbackWorkerTests(unittest.TestCase):
    def setUp(self):
        self.deliver = Mock()
        self.failed = Mock()
        self.worker = loopback_worker.LoopbackWorker(
            {"index": 2, "defaultSampleRate": 48000, "maxInputChannels": 2},
            self.deliver,
            self.failed,
        )

    def test_pipe_keeps_original_capture_time_status_and_frame_boundaries(self):
        first = loopback_worker.HEADER.pack(1234000, 2, 8) + bytes(8)
        second = loopback_worker.HEADER.pack(4567000, 0, 16) + bytes(16)
        self.worker._read(io.BytesIO(loopback_worker.READY + first + second))
        self.assertEqual(self.deliver.call_args_list[0].args, (bytes(8), 1234000, 2))
        self.assertEqual(self.deliver.call_args_list[1].args, (bytes(16), 4567000, 0))
        self.failed.assert_called_once()
        self.assertFalse(self.worker.is_active())

    def test_truncated_block_does_not_reach_playback(self):
        packet = loopback_worker.HEADER.pack(1234000, 0, 3840) + bytes(128)
        self.worker._read(io.BytesIO(loopback_worker.READY + packet))
        self.deliver.assert_not_called()
        self.failed.assert_called_once()

    def test_failed_start_releases_the_worker_and_device(self):
        process = Mock(stdin=io.BytesIO(), stdout=io.BytesIO())
        provider = WindowsLoopback(isolated=True)
        module = Mock()
        audio = module.PyAudio.return_value
        audio.get_default_wasapi_loopback.return_value = {
            "index": 2,
            "isLoopbackDevice": True,
            "maxInputChannels": 2,
            "defaultSampleRate": 48000,
        }
        with (
            patch.object(provider, "module", return_value=module),
            patch.object(loopback_worker, "start_owned_process", return_value=process),
            patch.object(loopback_worker, "close_owned_process_tree") as release,
            self.assertRaisesRegex(RuntimeError, "capture could not start"),
        ):
            provider.open("", self.fail, self.fail, pcm=True)
        release.assert_called_once_with(process)
        self.assertTrue(process.stdin.closed)
        self.assertTrue(process.stdout.closed)
        self.assertFalse(provider.outputs)
        audio.terminate.assert_called_once()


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

    def test_phone_reads_only_fresh_features_without_extending_the_desktop_lease(self):
        self.assertIsNone(self.capture.mobile_features()["frame"])
        self.start()
        deadline = self.capture.deadline
        self.provider.on_frame(0.1, [-45] * 1024, 48000)
        packet = self.capture.mobile_features()["frame"]
        self.assertEqual(packet["rms"], 0.1)
        self.assertNotIn("samples", packet)
        self.now += 0.4
        self.assertIsNone(self.capture.mobile_features()["frame"])
        self.assertEqual(self.capture.deadline, deadline)
        self.now = deadline + 0.1
        self.assertIsNone(self.capture.mobile_features()["frame"])
        self.assertIsNone(self.capture.session)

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

    def test_headset_pcm_keeps_stereo_bytes_and_selects_front_channels(self):
        for channels in (1, 2, 6):
            provider, module, audio = WindowsLoopback(), Mock(), Mock()
            module.PyAudio.return_value = audio
            audio.get_loopback_device_info_generator.return_value = iter([])
            audio.get_default_wasapi_loopback.return_value = {
                "index": 2,
                "isLoopbackDevice": True,
                "maxInputChannels": channels,
                "defaultSampleRate": 48000,
            }
            received = []
            with patch.object(provider, "module", return_value=module):
                capture = provider.open("", received.append, self.fail, pcm=True)
            samples = np.linspace(-1, 1, 480 * channels, dtype=np.float32).reshape(-1, channels)
            packet = samples.tobytes()
            callback = audio.open.call_args.kwargs["stream_callback"]
            self.assertEqual(callback(packet, 480, {}, 0), (None, module.paContinue))
            self.assertEqual(received, [samples[:, :2].tobytes()])
            self.assertEqual(capture.channels, min(2, channels))
            capture.close()

    def test_analysis_and_headset_share_one_output_in_either_start_order(self):
        device = {
            "index": 2,
            "name": "Speakers",
            "isLoopbackDevice": True,
            "maxInputChannels": 2,
            "defaultSampleRate": 48000,
        }
        for pcm_first in (True, False):
            with self.subTest(pcm_first=pcm_first):
                provider, module, audio, stream = WindowsLoopback(), Mock(), Mock(), Mock()
                module.PyAudio.return_value = audio
                audio.get_loopback_device_info_generator.side_effect = lambda: iter([device])
                audio.get_default_wasapi_loopback.return_value = device
                audio.open.return_value = stream
                frames, packets, errors = [], [], []
                ready = threading.Event()

                def analyse(*frame):
                    frames.append(frame)
                    ready.set()

                with patch.object(provider, "module", return_value=module):
                    if pcm_first:
                        headset = provider.open("", packets.append, errors.append, pcm=True)
                    analysis = provider.open("2", analyse, errors.append)
                    if not pcm_first:
                        headset = provider.open("", packets.append, errors.append, pcm=True)
                    self.assertTrue(provider.devices()[0]["default"])
                self.addCleanup(headset.close)
                self.addCleanup(analysis.close)
                module.PyAudio.assert_called_once()
                audio.open.assert_called_once()
                stream.start_stream.assert_called_once()
                callback = audio.open.call_args.kwargs["stream_callback"]
                packet = np.full((480, 2), 0.25, dtype=np.float32).tobytes()
                for _ in range(5):
                    callback(packet, 480, {}, 0)
                self.assertTrue(ready.wait(2))
                self.assertAlmostEqual(frames[0][0], 0.25)
                self.assertEqual(packets, [packet] * 5)
                first, second = (analysis, headset) if pcm_first else (headset, analysis)
                first.close()
                first.close()
                stream.close.assert_not_called()
                audio.terminate.assert_not_called()
                self.assertTrue(second.active())
                ready.clear()
                for _ in range(5):
                    callback(packet, 480, {}, 0)
                if pcm_first:
                    self.assertEqual(len(packets), 10)
                    self.assertEqual(len(frames), 1)
                else:
                    self.assertTrue(ready.wait(2))
                    self.assertEqual(len(packets), 5)
                second.close()
                stream.close.assert_called_once()
                audio.terminate.assert_called_once()
                self.assertFalse(errors)

    def test_failed_open_of_another_output_preserves_pcm_and_allows_retry(self):
        provider, module, audio = WindowsLoopback(), Mock(), Mock()
        module.PyAudio.return_value = audio
        device = {
            "index": 2,
            "isLoopbackDevice": True,
            "maxInputChannels": 2,
            "defaultSampleRate": 48000,
        }
        audio.get_default_wasapi_loopback.return_value = device
        audio.get_loopback_device_info_generator.side_effect = lambda: iter([dict(device, index=3)])
        primary, failed, replacement = Mock(), Mock(), Mock()
        failed.start_stream.side_effect = OSError("Device unavailable")
        audio.open.side_effect = [primary, failed, replacement]
        packets = []
        with patch.object(provider, "module", return_value=module):
            headset = provider.open("", packets.append, self.fail, pcm=True)
            self.addCleanup(headset.close)
            with self.assertRaises(OSError):
                provider.open("3", self.fail, self.fail)
            failed.close.assert_called_once()
            primary.close.assert_not_called()
            audio.terminate.assert_not_called()
            audio.open.call_args_list[0].kwargs["stream_callback"](bytes(3840), 480, {}, 0)
            self.assertEqual(packets, [bytes(3840)])
            analysis = provider.open("3", self.fail, self.fail)
            self.addCleanup(analysis.close)
        headset.close()
        primary.close.assert_called_once()
        self.assertTrue(analysis.active())
        analysis.close()
        replacement.close.assert_called_once()
        audio.terminate.assert_called_once()

    def test_stereo_spectrum_without_phase_cancellation(self):
        provider, module, audio, stream = WindowsLoopback(), Mock(), Mock(), Mock()
        module.PyAudio.return_value = audio
        device = {
            "index": 2,
            "isLoopbackDevice": True,
            "maxInputChannels": 2,
            "defaultSampleRate": 48000,
        }
        audio.get_loopback_device_info_generator.side_effect = lambda: iter([device])
        audio.open.return_value = stream
        signal = 0.5 * np.sin(2 * np.pi * 1000 * np.arange(2048) / 48000)
        data = np.column_stack((signal, -signal)).astype(np.float32).tobytes()
        frames, errors = [], []
        ready = threading.Event()

        def receive(*frame):
            frames.append(frame)
            ready.set()

        with patch.object(provider, "module", return_value=module):
            handle = provider.open("2", receive, errors.append)
        self.addCleanup(handle.close)
        callback = audio.open.call_args.kwargs["stream_callback"]
        callback(data, 2048, {}, 0)
        self.assertTrue(ready.wait(2))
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
