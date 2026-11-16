"""Opt-in native music capture with a bounded in-memory spectral frame queue."""

from collections import deque
import importlib
import re
import sys
import threading
import time


class MusicCaptureError(Exception):
    pass


class MusicCaptureBusy(MusicCaptureError):
    pass


class WindowsLoopback:
    label = "Computer audio through Windows (WASAPI)"

    def module(self):
        if sys.platform != "win32":
            raise MusicCaptureError("Windows loopback is only available on Windows.")
        try:
            return importlib.import_module("pyaudiowpatch")
        except ImportError as exc:
            raise MusicCaptureError(
                "Windows audio capture needs PyAudioWPatch. Run setup.cmd and restart the server."
            ) from exc

    def devices(self):
        module = self.module()
        with module.PyAudio() as audio:
            devices = list(audio.get_loopback_device_info_generator())
            try:
                default = audio.get_default_wasapi_loopback()["index"]
            except (OSError, LookupError):
                default = None
            return [
                {
                    "id": str(device["index"]),
                    "name": device["name"],
                    "default": device["index"] == default,
                }
                for device in devices
                if device["maxInputChannels"] > 0
            ]

    def open(self, device_id, on_frame, on_error):
        import numpy as np

        module = self.module()
        audio = module.PyAudio()
        stream = None
        try:
            devices = list(audio.get_loopback_device_info_generator())
            if device_id:
                device = next((item for item in devices if str(item["index"]) == device_id), None)
            else:
                device = audio.get_default_wasapi_loopback()
            if not device or not device["isLoopbackDevice"] or device["maxInputChannels"] < 1:
                raise MusicCaptureError(
                    "The selected Windows audio output is unavailable. Refresh the output list."
                )
            rate, channels = int(device["defaultSampleRate"]), int(device["maxInputChannels"])
            window = np.hanning(2048).astype(np.float32)
            history = np.zeros((2048, channels), dtype=np.float32)

            def callback(data, frame_count, timing, status):
                nonlocal history
                try:
                    block = np.frombuffer(data, dtype=np.float32).reshape(-1, channels)
                    block = np.clip(np.nan_to_num(block), -1, 1)
                    history = np.concatenate((history, block), axis=0)[-2048:]
                    # Average channel powers to preserve opposite-phase stereo.
                    magnitude = (
                        np.sqrt(
                            np.mean(
                                np.abs(np.fft.rfft(history * window[:, None], axis=0)) ** 2, axis=1
                            )
                        )
                        / window.sum()
                    )
                    spectrum = (20 * np.log10(np.maximum(magnitude[:1024], 1e-6))).clip(-120, 0)
                    on_frame(float(np.sqrt(np.mean(history**2))), spectrum.tolist(), rate)
                    return (None, module.paContinue)
                except Exception:
                    on_error(
                        "Windows audio capture failed. Check the output device and start again."
                    )
                    return (None, module.paAbort)

            stream = audio.open(
                format=module.paFloat32,
                channels=channels,
                rate=rate,
                input=True,
                input_device_index=device["index"],
                frames_per_buffer=2048,
                stream_callback=callback,
                start=False,
            )
            stream.start_stream()
            return WindowsLoopbackStream(audio, stream)
        except Exception:
            if stream is not None:
                stream.close()
            audio.terminate()
            raise


class WindowsLoopbackStream:
    def __init__(self, audio, stream):
        self.audio, self.stream = audio, stream

    def active(self):
        return self.stream.is_active()

    def close(self):
        try:
            self.stream.close()
        finally:
            self.audio.terminate()


class MusicCapture:
    """Provider registry; future Linux monitor sources use the same contract.

    Providers expose label, devices() and open(device_id, on_frame, on_error).
    Returned handles expose active() and close(). Only the owning session may
    read or stop a capture. Polling renews a short lease; capture never autostarts.
    """

    def __init__(self, providers=None, clock=time.monotonic, lease=5):
        self.providers = (
            providers if providers is not None else {"windows-loopback": WindowsLoopback()}
        )
        self.clock, self.lease = clock, lease
        self.lock = threading.RLock()
        self.frame_lock = threading.Lock()
        self.session = None
        self.handle = None
        self.cancelled = {}
        self.shutdown = threading.Event()
        self.watcher = None
        self.frames = deque(maxlen=96)

    def sources(self):
        # PortAudio initialization/termination must not overlap across HTTP requests,
        # including device discovery while capture starts or stops.
        with self.lock:
            result = []
            for identifier, provider in self.providers.items():
                try:
                    devices = provider.devices()
                    result.append(
                        {
                            "id": identifier,
                            "label": provider.label,
                            "available": bool(devices),
                            "devices": devices,
                            "error": "" if devices else "No loopback audio outputs were found.",
                        }
                    )
                except Exception as exc:
                    result.append(
                        {
                            "id": identifier,
                            "label": provider.label,
                            "available": False,
                            "devices": [],
                            "error": str(exc)
                            if isinstance(exc, MusicCaptureError)
                            else "Could not list Windows audio outputs.",
                        }
                    )
            return {"sources": result}

    def start(self, session_id, source, device_id=""):
        if not isinstance(session_id, str) or not re.fullmatch(
            r"[a-zA-Z0-9_-]{16,128}", session_id
        ):
            raise ValueError("Invalid music capture session.")
        if (
            not isinstance(source, str)
            or source not in self.providers
            or not isinstance(device_id, str)
            or len(device_id) > 256
        ):
            raise ValueError("Unknown native music source or output.")
        with self.lock:
            now = self.clock()
            self.cancelled = {key: value for key, value in self.cancelled.items() if value > now}
            if session_id in self.cancelled:
                raise MusicCaptureError("Music capture start was cancelled.")
            self._expire()
            if self.session:
                raise MusicCaptureBusy(
                    "Native music capture is already active in another session. Stop it there first."
                )
            self.session = session_id
            self.deadline, self.started = now + self.lease, now
            with self.frame_lock:
                self.frame, self.error, self.sequence, self.last_frame = None, "", 0, now
                self.frames.clear()

            def on_frame(rms, spectrum, rate):
                with self.frame_lock:
                    if self.session != session_id:
                        return
                    self.sequence += 1
                    self.last_frame = self.clock()
                    self.frame = {
                        "sequence": self.sequence,
                        "time": self.last_frame - self.started,
                        "rms": rms,
                        "spectrum": spectrum,
                        "sampleRate": rate,
                    }
                    self.frames.append(self.frame)

            def on_error(message):
                with self.frame_lock:
                    if self.session == session_id:
                        self.error = message

            try:
                self.handle = self.providers[source].open(device_id, on_frame, on_error)
                self.deadline = self.clock() + self.lease
            except Exception as exc:
                self.session = None
                if isinstance(exc, MusicCaptureError):
                    raise
                raise MusicCaptureError(
                    "Could not open Windows audio capture. Check the output device and start again."
                ) from exc
            if self.watcher is None:
                self.watcher = threading.Thread(target=self._watch, daemon=True)
                self.watcher.start()
            return {"session": session_id}

    def snapshot(self, session_id, after=None):
        with self.lock:
            self._expire()
            if not session_id or session_id != self.session:
                raise MusicCaptureError("Native music capture ended. Start the analysis again.")
            if after is not None:
                try:
                    after = int(after)
                except (ValueError, TypeError):
                    raise ValueError("Invalid music capture cursor.") from None
                if after < 0 or after > self.sequence:
                    raise ValueError("Invalid music capture cursor.")
            if not self.handle.active():
                raise MusicCaptureError(
                    "Windows audio capture stopped. Check the output device and start again."
                )
            self.deadline = self.clock() + self.lease
            with self.frame_lock:
                if self.error:
                    raise MusicCaptureError(self.error)
                # WASAPI may not deliver packets while the output is silent.
                if self.clock() - self.last_frame > 0.2:
                    self.sequence += 1
                    self.last_frame = self.clock()
                    self.frame = {
                        "sequence": self.sequence,
                        "time": self.last_frame - self.started,
                        "rms": 0,
                        "spectrum": [-120.0] * 1024,
                        "sampleRate": 48000,
                    }
                    self.frames.append(self.frame)
                if after is None:
                    return {"frame": self.frame}
                frames = [frame for frame in self.frames if frame["sequence"] > after]
                dropped = max(0, frames[0]["sequence"] - after - 1) if frames else 0
                return {"frames": frames, "dropped": dropped}

    def stop(self, session_id):
        if not isinstance(session_id, str) or not re.fullmatch(
            r"[a-zA-Z0-9_-]{16,128}", session_id
        ):
            raise ValueError("Invalid music capture session.")
        with self.lock:
            # Remember cancellation even if its POST reaches us before start.
            self.cancelled[session_id] = self.clock() + 30
            self.cancelled = dict(list(self.cancelled.items())[-128:])
            if self.session == session_id:
                self._stop()
        return {"stopped": True}

    def _stop(self):
        handle, self.handle = self.handle, None
        self.session = None
        with self.frame_lock:
            self.frame = None
            self.frames.clear()
        if handle is not None:
            try:
                handle.close()
            except Exception:
                pass

    def _expire(self):
        if self.session and self.clock() > self.deadline:
            self._stop()

    def _watch(self):
        while not self.shutdown.wait(0.5):
            with self.lock:
                self._expire()

    def pause(self):
        with self.lock:
            self._stop()

    def close(self):
        self.shutdown.set()
        self.pause()
