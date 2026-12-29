"""Keep the WASAPI callback independent of Python work in the server."""

from pathlib import Path
import os
import queue
import struct
import subprocess
import sys
import threading
import time

from mika.process_tree import close_owned_process_tree, start_owned_process


HEADER = struct.Struct("<QII")
READY = b"READY\n"


def open_native(audio, module, device, callback):
    rate = int(device["defaultSampleRate"])
    return audio.open(
        format=module.paFloat32,
        channels=int(device["maxInputChannels"]),
        rate=rate,
        input=True,
        input_device_index=device["index"],
        frames_per_buffer=round(rate / 100),
        stream_callback=callback,
        start=False,
    )


def run(device_id, rate, channels):
    import pyaudiowpatch as module

    packets = queue.Queue(maxsize=200)
    stopped = threading.Event()

    def receive(data, frames, timing, status):
        captured = time.perf_counter_ns()
        try:
            packets.put_nowait((captured, status, data))
        except queue.Full:
            # Never silently splice non-contiguous audio into a continuous stream.
            stopped.set()
            return None, module.paAbort
        return None, module.paContinue

    def wait_for_parent():
        os.read(sys.stdin.fileno(), 1)
        stopped.set()

    with module.PyAudio() as audio:
        device = audio.get_device_info_by_index(device_id)
        if (
            not device.get("isLoopbackDevice")
            or int(device["defaultSampleRate"]) != rate
            or int(device["maxInputChannels"]) != channels
        ):
            raise RuntimeError("The selected Windows output changed before capture started.")
        stream = open_native(audio, module, device, receive)
        try:
            stream.start_stream()
            pipe = sys.stdout.buffer
            pipe.write(READY)
            pipe.flush()
            threading.Thread(target=wait_for_parent, daemon=True).start()
            while not stopped.is_set() and stream.is_active():
                try:
                    captured, status, data = packets.get(timeout=0.1)
                except queue.Empty:
                    continue
                pipe.write(HEADER.pack(captured, status, len(data)) + data)
                pipe.flush()
        finally:
            stream.close()


class LoopbackWorker:
    """PortAudio stream interface backed by a private, process-owned pipe."""

    def __init__(self, device, deliver, failed):
        self.device = device
        self.deliver = deliver
        self.failed = failed
        self.process = None
        self.reader = None
        self.ready = threading.Event()
        self.running = False

    def start_stream(self):
        self.process = start_owned_process(
            [
                sys.executable,
                "-m",
                "mika.loopback_worker",
                str(self.device["index"]),
                str(int(self.device["defaultSampleRate"])),
                str(int(self.device["maxInputChannels"])),
            ],
            cwd=Path(__file__).resolve().parents[1],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        self.reader = threading.Thread(
            target=self._read, args=(self.process.stdout,), name="windows-loopback", daemon=True
        )
        self.reader.start()
        if not self.ready.wait(5) or not self.running:
            raise RuntimeError("Windows audio capture could not start. Check the output device.")

    def _read(self, pipe):
        frame_size = 4 * int(self.device["maxInputChannels"])
        maximum = frame_size * int(self.device["defaultSampleRate"])
        try:
            if pipe.readline(64) != READY:
                return
            self.running = True
            self.ready.set()
            while self.running:
                header = pipe.read(HEADER.size)
                if len(header) != HEADER.size:
                    break
                captured, status, size = HEADER.unpack(header)
                if not 0 < size <= maximum or size % frame_size:
                    break
                data = pipe.read(size)
                if len(data) != size or not self.running:
                    break
                self.deliver(data, captured, status)
        except OSError as error:
            if self.running:
                print(f"Windows audio pipe failed: {error}")
        finally:
            notify = self.running
            self.running = False
            self.ready.set()
            if notify:
                self.failed()

    def is_active(self):
        return self.running and self.process.poll() is None

    def close(self):
        process, self.process = self.process, None
        if process is None:
            return
        self.running = False
        process.stdin.close()
        try:
            process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        finally:
            close_owned_process_tree(process)
            if (
                self.reader
                and self.reader.is_alive()
                and self.reader is not threading.current_thread()
            ):
                self.reader.join(timeout=1)
            process.stdout.close()


if __name__ == "__main__":
    run(*map(int, sys.argv[1:]))
