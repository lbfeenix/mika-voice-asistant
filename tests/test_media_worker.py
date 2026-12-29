"""Exercise the inherited media pipes without pairing hardware or capturing real audio."""

import base64
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from mika.media_worker import MediaProcess, MediaHost
from mika.music_capture import MusicCaptureError


class MediaWorkerTests(unittest.TestCase):
    def setUp(self):
        directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.directory = directory / "quest"
        self.media = MediaProcess(self.directory)
        self.addCleanup(self.media.close)

    def test_control_pipe_reuses_worker_and_recovers_after_exit(self):
        self.media.music.pause()
        self.assertIsNone(self.media.process)
        state = self.media.settings({"action": "status"}, 8000)
        self.assertFalse(state.get("url"))
        first = self.media.process
        self.assertIsNone(self.media.desktop("desktop", {}, {}))
        with self.assertRaises(ValueError):
            self.media.music.start("invalid", "unknown")
        with self.assertRaises(MusicCaptureError):
            self.media.music.snapshot("missing")
        self.assertIs(self.media.process, first)
        self.assertIsNone(next(self.media._desktop_pcm("no-consent"), None))
        first.kill()
        first.wait(timeout=5)
        self.assertEqual(self.media.settings({"action": "status"}, 8000), state)
        self.assertIsNot(self.media.process, first)
        self.assertTrue(first.stdout.closed)
        second = self.media.process
        self.media.close()
        self.assertEqual(second.poll(), 0)
        with self.assertRaises(MusicCaptureError):
            self.media.settings({"action": "status"}, 8000)

    def test_owner_abort_does_not_close_a_replacement_stream(self):
        owner = Mock()
        owner.poll.return_value = None
        replacement = Mock()
        self.media.process = owner
        self.addCleanup(setattr, self.media, "process", None)
        with patch.object(self.media, "request", return_value=["id", 48000, 2]) as request:
            generator = self.media._desktop_pcm("page")
            self.assertEqual(next(generator), ["id", 48000, 2])
            self.media.process = replacement
            self.assertIsNone(next(generator, None))
            request.assert_called_once_with("open_pcm", "page")

    def test_shared_source_and_desktop_permission_rechecked_for_each_delivery(self):
        host = MediaHost(self.directory)
        self.addCleanup(host.close)
        self.assertIs(host.quest.loopback, host.music.providers["windows-loopback"])
        capture = Mock(rate=48000, channels=2, device_id="18")
        capture.active.return_value = True
        packet = bytes(range(128))

        def capture_output(device, receive, on_error, *, pcm, timed):
            self.assertTrue(pcm)
            self.assertFalse(timed)
            receive(packet)
            receive(packet)
            return capture

        with (
            patch.object(host.quest.loopback, "open", side_effect=capture_output) as opened,
            patch.object(host.quest, "allowed", return_value=False) as allowed,
        ):
            self.assertIsNone(host.open_pcm("other"))
            opened.assert_not_called()
            allowed.return_value = True
            self.assertEqual(host.open_pcm("page"), ("18", 48000, 2))
            self.assertEqual(base64.b64decode(host.read_pcm()), packet)
            allowed.return_value = False
            self.assertIsNone(host.read_pcm())
            host.close_pcm()
            capture.close.assert_called_once()

    def test_desktop_connection_is_released_when_reader_closes(self):
        capture = Mock()
        capture.request.side_effect = [["id", 48000, 2], "AQIDBA==", None]
        self.media.process = capture
        self.addCleanup(setattr, self.media, "process", None)
        capture.poll.return_value = None
        with patch.object(self.media, "request", capture.request):
            stream = self.media._desktop_pcm("page")
            self.assertEqual(next(stream), ["id", 48000, 2])
            self.assertEqual(next(stream), bytes([1, 2, 3, 4]))
            stream.close()
            capture.request.assert_called_with("close_pcm")
