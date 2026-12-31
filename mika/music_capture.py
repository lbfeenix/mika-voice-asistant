"""Opt-in native music capture with a bounded in-memory spectral frame queue."""

from collections import deque
import importlib
import queue
import re
import sys
import threading
import time

from mika.loopback_worker import LoopbackWorker, open_native


class MusicCaptureError(Exception):
    pass


class MusicCaptureBusy(MusicCaptureError):
    pass


class WindowsLoopback:
    label = "Computer audio through Windows (WASAPI)"

    def __init__(self, *, isolated=False):
        self.isolated = isolated
        self.lock = threading.Lock()
        self.audio = None
        self.outputs = {}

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
        with self.lock:
            if self.audio is not None:
                return self._devices(self.audio)
            with self.module().PyAudio() as audio:
                return self._devices(audio)

    @staticmethod
    def _devices(audio):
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

    def _select(self, device_id):
        if not device_id:
            device = self.audio.get_default_wasapi_loopback()
        else:
            device = next(
                (
                    item
                    for item in self.audio.get_loopback_device_info_generator()
                    if str(item["index"]) == device_id
                ),
                None,
            )
        if not device or not device["isLoopbackDevice"] or device["maxInputChannels"] < 1:
            raise MusicCaptureError(
                "The selected Windows audio output is unavailable. Refresh the output list."
            )
        return device

    def open(self, device_id, on_frame, on_error, *, pcm=False, timed=False):
        with self.lock:
            module = self.module()
            if self.audio is None:
                self.audio = module.PyAudio()
            try:
                # Resolve the current default on every new request. An explicit selection
                # of the same endpoint must share the stream opened with the empty ID.
                device = self._select(device_id)
                output = self.outputs.get(str(device["index"]))
                if output is None:
                    output = WindowsLoopbackStream(self.audio, module, device, self.isolated)
                    self.outputs[output.device_id] = output
                elif not output.stream.is_active():
                    raise MusicCaptureError(
                        "Windows audio capture stopped. Check the output device and start again."
                    )
                return output.subscribe(self, on_frame, on_error, pcm, timed)
            except Exception:
                self._release_unused()
                raise

    def _release_unused(self):
        try:
            for device_id, output in list(self.outputs.items()):
                if not output.listeners:
                    del self.outputs[device_id]
                    output.stream.close()
        finally:
            if not self.outputs and self.audio is not None:
                audio, self.audio = self.audio, None
                audio.terminate()

    def unsubscribe(self, output, listener):
        with self.lock:
            output.listeners = tuple(item for item in output.listeners if item is not listener)
            self._release_unused()


class WindowsLoopbackStream:
    """One WASAPI stream per physical output, regardless of subscriber start order."""

    def __init__(self, audio, module, device, isolated):
        self.device_id = str(device["index"])
        self.rate = int(device["defaultSampleRate"])
        self.channels = int(device["maxInputChannels"])
        self.listeners = ()
        self.module = module
        if isolated:
            self.stream = LoopbackWorker(device, self._deliver, self._failed)
        else:
            self.stream = open_native(audio, module, device, self._receive)

    def subscribe(self, provider, on_frame, on_error, pcm, timed):
        listener = LoopbackSubscription(provider, self, on_frame, on_error, pcm, timed)
        first = not self.listeners
        self.listeners = (*self.listeners, listener)
        try:
            if first:
                self.stream.start_stream()
        except Exception:
            self.listeners = ()
            listener.stop_analysis()
            raise
        return listener

    def _receive(self, data, frame_count, timing, status):
        # Never acquire the lifecycle lock here: closing PortAudio waits for this callback.
        try:
            self._deliver(data, time.perf_counter_ns(), status)
            return (None, self.module.paContinue)
        except Exception:
            self._failed()
            return (None, self.module.paAbort)

    def _deliver(self, data, captured, status):
        for listener in self.listeners:
            listener.receive(data, captured, status)

    def _failed(self):
        for listener in self.listeners:
            listener.on_error(
                "Windows audio capture failed. Check the output device and start again."
            )


class LoopbackSubscription:
    def __init__(self, provider, output, on_frame, on_error, pcm, timed):
        self.provider, self.output = provider, output
        self.device_id = output.device_id
        self.rate, self.channels = output.rate, min(2, output.channels)
        self.on_frame, self.on_error = on_frame, on_error
        self.timed = timed
        self.closed = False
        self.analysis = None
        if not pcm or output.channels > 2:
            import numpy as np

            self.np = np
        if not pcm:
            self.packets = queue.Queue(maxsize=12)
            self.analysis = threading.Thread(target=self._analyse, daemon=True)
            self.analysis.start()

    def receive(self, data, captured, status):
        if self.closed:
            return
        if self.analysis:
            try:
                self.packets.put_nowait(data)
            except queue.Full:
                # A delayed FFT must never stall headset audio.
                return
        else:
            if self.output.channels > 2:
                samples = self.np.frombuffer(data, dtype=self.np.float32)
                data = samples.reshape(-1, self.output.channels)[:, :2].tobytes()
            if self.timed:
                self.on_frame(data, captured, status)
            else:
                self.on_frame(data)

    def _analyse(self):
        np = self.np

        channels = self.output.channels
        size = 2048 * channels * np.dtype(np.float32).itemsize
        window = np.hanning(2048).astype(np.float32)
        pending = bytearray()
        try:
            while not self.closed:
                packet = self.packets.get()
                if packet is None:
                    return
                pending.extend(packet)
                while len(pending) >= size and not self.closed:
                    block = np.frombuffer(pending[:size], dtype=np.float32).reshape(-1, channels)
                    del pending[:size]
                    block = np.clip(np.nan_to_num(block), -1, 1)
                    # Average channel powers to preserve opposite-phase stereo.
                    magnitude = (
                        np.sqrt(
                            np.mean(
                                np.abs(np.fft.rfft(block * window[:, None], axis=0)) ** 2, axis=1
                            )
                        )
                        / window.sum()
                    )
                    spectrum = (20 * np.log10(np.maximum(magnitude[:1024], 1e-6))).clip(-120, 0)
                    self.on_frame(float(np.sqrt(np.mean(block**2))), spectrum.tolist(), self.rate)
        except Exception:
            self.on_error("Windows audio capture failed. Check the output device and start again.")

    def active(self):
        return not self.closed and self.output.stream.is_active()

    def stop_analysis(self):
        self.closed = True
        if self.analysis:
            try:
                self.packets.put_nowait(None)
            except queue.Full:
                # The worker already has data to wake it and check the closed flag.
                pass
            if threading.current_thread() is not self.analysis:
                self.analysis.join()

    def close(self):
        if self.closed:
            return
        self.stop_analysis()
        self.provider.unsubscribe(self.output, self)


class MusicCapture:
    """Provider registry; future Linux monitor sources use the same contract.

    Providers expose label, devices() and open(device_id, on_frame, on_error).
    Returned handles expose active() and close(). Only the owning session may
    read or stop a capture. Polling renews a short lease; capture never autostarts.
    """

    def __init__(self, providers=None, clock=time.monotonic, lease=5):
        self.providers = (
            providers
            if providers is not None
            else {"windows-loopback": WindowsLoopback(isolated=True)}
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

    def mobile_features(self):
        """Read a recent spectrum without acquiring or extending the desktop's capture lease."""
        with self.lock:
            self._expire()
            with self.frame_lock:
                if not self.session or self.error or self.clock() - self.last_frame > 0.3:
                    return {"frame": None}
                return {"frame": self.frame}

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
