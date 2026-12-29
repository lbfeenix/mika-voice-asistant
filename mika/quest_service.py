"""Local-only headset listener and WebRTC rendezvous for one paired browser."""

import ipaddress
import json
import os
import queue
import secrets
import socket
import struct
import subprocess
import threading
import time

from mika.music_capture import MusicCaptureError, WindowsLoopback
from mika.quest_trace import AudioTrace
from mika.quest import (
    NETWORKS,
    Mika,
    QuestError,
    QuestHandler,
    QuestServer,
    Session,
    load_assets,
    tls_context,
)


def addresses():
    return sorted(
        {
            ip
            for ip in socket.gethostbyname_ex(socket.gethostname())[2]
            if any(ipaddress.ip_address(ip) in network for network in NETWORKS)
        }
    )


class QuestService:
    def __init__(self, directory, loopback=None):
        self.directory = directory
        self.trace_directory = directory.parent.parent / "logs"
        self.loopback = loopback if loopback is not None else WindowsLoopback(isolated=True)
        self.record = directory / "pairing.json"
        self.lock = threading.RLock()
        self.server = None
        self.error = ""
        self.last_seen = 0
        self.reset()

    def reset(self):
        self.epoch = secrets.token_hex(16)
        self.client = None
        self.offer = None
        self.answer = None
        self.connected = False
        self.direct = False
        self.playback = None
        self.listener = None
        self.deadline = 0
        self.options = {}
        self.pcm_limits = {}
        self.page = None

    def save(self, address, port, token):
        self.directory.mkdir(parents=True, exist_ok=True)
        temporary = self.record.with_suffix(".tmp")
        temporary.write_text(
            json.dumps({"address": address, "port": port, "token": token}), encoding="utf-8"
        )
        temporary.replace(self.record)

    def start(self, port, address=None, headset_port=None):
        with self.lock:
            if self.server:
                return
            try:
                saved = (
                    json.loads(self.record.read_text(encoding="utf-8"))
                    if self.record.exists()
                    else {}
                )
                if not address and not saved:
                    return
                headset_port = headset_port or saved.get("port", 8766)
                if type(headset_port) is not int or not 1024 <= headset_port <= 65535:
                    raise QuestError("Invalid headset port.")
                available = addresses()
                address = address or saved["address"]
                if address not in available:
                    raise QuestError("Select the PC address on your home network.")
                ip = ipaddress.IPv4Address(address)
                mika = Mika(port)
                mika.configure(audio_only=True)
                assets = load_assets()
                self.directory.mkdir(parents=True, exist_ok=True)
                context, fingerprint = tls_context(ip, self.directory)
                session = Session(mika)
                session.token = saved.get("token")

                def remember(token):
                    with self.lock:
                        if self.server is not server:
                            raise QuestError("Pair the headset again.")
                        self.save(address, headset_port, token)

                session.persist = remember
                server = QuestServer((address, headset_port), QuestHandler)
                try:
                    self.save(address, headset_port, session.token)
                except OSError:
                    server.server_close()
                    raise
                server.session = session
                server.assets = assets
                server.context = context
                server.fingerprint = fingerprint
                server.authority = f"{address}:{server.server_port}"
                server.origin = "https://" + server.authority
                server.link = self.headset
                server.speakers = self.speakers
                self.server = server
                self.error = ""
                threading.Thread(target=server.serve_forever, daemon=True).start()
            except (
                OSError,
                ValueError,
                KeyError,
                QuestError,
                subprocess.SubprocessError,
                TypeError,
            ) as error:
                self.error = str(error)
                print("Could not start the VR headset listener:", error)

    def close(self):
        with self.lock:
            if self.server:
                self.server.revoked = True
                self.server.session.token = None
                self.server.shutdown()
                self.server.server_close()
                self.server = None
            self.reset()
            self.last_seen = 0

    def settings(self, data, port):
        with self.lock:
            action = data.get("action")
            if action == "forget":
                self.error = ""
                self.close()
                self.record.unlink(missing_ok=True)
            elif action == "enable":
                self.start(port, data.get("address"), data.get("port"))
            elif action != "status":
                raise ValueError("Invalid headset action.")
            if not self.server:
                try:
                    available = addresses()
                except OSError as error:
                    available = []
                    self.error = str(error)
                return {"addresses": available, "error": self.error, "saved": self.record.exists()}
            session = self.server.session
            return {
                "url": self.server.origin,
                "fingerprint": self.server.fingerprint,
                "paired": bool(session.token),
                "code": "" if session.token else session.code,
                "locked": not session.attempts and not session.token,
                "online": time.monotonic() < self.last_seen,
                "connected": (self.connected or bool(self.direct and self.listener))
                and time.monotonic() < min(self.last_seen, self.deadline),
            }

    def headset(self, session, data):
        with self.lock:
            if not self.server or self.server.session is not session:
                raise QuestError("Pair the headset again.")
            now = time.monotonic()
            client = data.get("client")
            if not isinstance(client, str) or len(client) != 36:
                raise QuestError("Invalid headset connection.")
            if self.client != client and self.last_seen > now:
                raise QuestError("Close the other headset tab first.")
            if self.client != client or self.last_seen <= now:
                self.reset()
                self.client = client
            self.last_seen = now + 6
            if self.deadline <= now:
                self.options = {}
                self.answer = None
            offer = data.get("offer")
            if not offer:
                self.answer = None
                self.offer = None
            elif (
                isinstance(offer, dict)
                and isinstance(offer.get("sdp"), str)
                and isinstance(offer.get("id"), str)
                and len(offer["id"]) <= 64
                and len(offer["sdp"]) <= 24000
            ):
                if offer != self.offer:
                    self.answer = None
                self.offer = {"id": offer["id"], "sdp": offer["sdp"]}
            else:
                raise QuestError("Invalid audio offer.")
            self.direct = bool(self.options.get("speakers") and data.get("direct") is True)
            if not self.direct:
                self.listener = None
            self.playback = None
            stats = data.get("playback")
            if self.direct and data.get("epoch") == self.epoch and isinstance(stats, dict):
                fields = ("interruptions", "overflows", "gap", "reserve", "incoming")
                if all(type(stats.get(key)) is int and 0 <= stats[key] < 2**31 for key in fields):
                    self.playback = {key: stats[key] for key in fields}
                if isinstance(self.listener, AudioTrace):
                    reports = data.get("measurements")
                    if isinstance(reports, list):
                        for report in reports[:3]:
                            self.listener.playback(report)
            self.connected = bool(
                self.answer and data.get("connected") is True and self.deadline > now
            )
            return {
                "language": session.mika.language,
                "epoch": self.epoch,
                "direct": self.direct,
                **self.options,
                **(self.pcm_limits if self.direct else {}),
                "answer": self.answer,
            }

    def desktop(self, page, data, settings):
        with self.lock:
            now = time.monotonic()
            if not self.server or self.last_seen <= now:
                self.reset()
                return None
            options = {
                "speakers": settings["vrSpeakers"] is True,
                "microphone": settings["vrMicrophone"] is True,
            }
            if options != self.options or self.page != page or self.deadline <= now:
                self.epoch = secrets.token_hex(16)
                self.offer = self.answer = None
                self.connected = False
                self.direct = False
                self.listener = None
                self.playback = None
            self.page = page
            self.deadline = now + 6
            self.options = options
            # A timing adjustment must not renew permissions or tear down the microphone.
            self.pcm_limits = {}
            if "vrAudioReserveMs" in settings and "vrAudioLimitMs" in settings:
                self.pcm_limits = {
                    "reserveMs": settings["vrAudioReserveMs"],
                    "limitMs": settings["vrAudioLimitMs"],
                }
            answer = data.get("answer")
            if (
                self.offer
                and answer
                and answer.get("id") == self.offer["id"]
                and isinstance(answer.get("sdp"), str)
                and len(answer["sdp"]) <= 24000
            ):
                self.answer = {"id": answer["id"], "sdp": answer["sdp"]}
            return {
                **options,
                # The desktop sends a WebRTC speaker track only when PCM is inactive.
                "direct": self.direct,
                "speakers": options["speakers"] and not self.direct,
                "playback": self.playback,
                "offer": self.offer,
                "connected": self.connected,
            }

    def allowed(self, page):
        with self.lock:
            return (
                self.page == page
                and not self.direct
                and self.connected
                and self.options.get("speakers")
                and time.monotonic() < min(self.deadline, self.last_seen)
            )

    def stream(self, handler, page):
        return send_stream(handler, self.desktop_pcm(page), handler.reply)

    def desktop_pcm(self, page):
        if not page or not self.allowed(page):
            return
        yield from self.pcm(lambda: self.allowed(page))

    def speakers(self, handler, session):
        client = handler.headers.get("X-Quest-Client")
        epoch = handler.headers.get("X-Quest-Epoch")
        measured = handler.headers.get("X-Quest-Trace") == "1"
        listener = None

        def active():
            with self.lock:
                return (
                    self.server is handler.server
                    and self.server.session is session
                    and self.listener is listener
                    and self.client == client
                    and self.epoch == epoch
                    and self.direct
                    and self.options.get("speakers")
                    and time.monotonic() < min(self.deadline, self.last_seen)
                )

        with self.lock:
            if self.listener is None:
                listener = AudioTrace(self.trace_directory) if measured else object()
                self.listener = listener
                if not active():
                    self.listener = None
            permitted = listener is not None and self.listener is listener
        if not permitted:
            if isinstance(listener, AudioTrace):
                listener.close()
            return handler.reply({"error": "Headset audio is inactive."}, status=409)
        try:
            return send_stream(
                handler,
                self.pcm(active, listener if measured else None),
                lambda status, body: handler.reply(body, status=status),
                trace=listener if measured else None,
            )
        finally:
            if measured:
                listener.close()
            with self.lock:
                if self.listener is listener:
                    self.listener = None
                    self.playback = None

    def pcm(self, active, trace=None):
        # A Wi-Fi stall can stop the TLS writer for a second. Keep the original 10 ms
        # packets through the socket's two-second timeout without blocking WASAPI.
        packets = queue.Queue(maxsize=200)

        sequence = 0
        dropped = 0
        rows = []

        def receive(samples, captured=0, status=0):
            nonlocal sequence, dropped
            sequence += 1
            received = time.perf_counter_ns() if trace else 0
            packet = (sequence, captured, status, received, samples)
            try:
                packets.put_nowait(packet)
            except queue.Full:
                # The single audio callback must never block on a slow desktop reader.
                try:
                    packets.get_nowait()
                    dropped += 1
                except queue.Empty:
                    # The HTTP thread drained the backlog in the meantime.
                    pass
                packets.put_nowait(packet)

        capture = self.loopback.open(
            "", receive, lambda error: print(error), pcm=True, timed=bool(trace)
        )
        try:
            if trace:
                trace.record(
                    rate=capture.rate,
                    channels=capture.channels,
                    isolated=self.loopback.isolated,
                    senderPid=os.getpid(),
                )
            yield capture.device_id, capture.rate, capture.channels
            while active() and capture.active():
                try:
                    number, captured, status, received, samples = packets.get(timeout=0.05)
                except queue.Empty:
                    yield b""
                    continue
                if not active():
                    break
                if not trace:
                    yield samples
                    continue
                frames = len(samples) // (4 * capture.channels)
                payload = struct.pack("<II", number, frames) + samples
                before = time.perf_counter_ns()
                try:
                    yield payload
                except GeneratorExit:
                    # A blocked or cancelled TLS write is not a delivered audio block.
                    trace.record(
                        failedWrite=number,
                        writeUs=(time.perf_counter_ns() - before) // 1000,
                        waitUs=(before - captured) // 1000,
                    )
                    raise
                else:
                    after = time.perf_counter_ns()
                    rows.append(
                        [
                            number,
                            frames,
                            (captured - trace.start) // 1000,
                            status,
                            (before - captured) // 1000,
                            (after - before) // 1000,
                            (received - captured) // 1000,
                        ]
                    )
                    if len(rows) >= 100:
                        trace.record(pc=rows, dropped=dropped)
                        rows = []
        finally:
            capture.close()
            if trace:
                trace.record(pc=rows, dropped=dropped, captured=sequence)


def send_stream(handler, stream, reply, trace=None):
    """Emit the same HTTP headers for direct TLS and the local WebRTC encoder."""
    try:
        try:
            details = next(stream, None)
        except (OSError, RuntimeError, ValueError, LookupError, MusicCaptureError) as error:
            return reply(503, {"error": str(error)})
        if not details:
            return reply(409, {"error": "Headset audio is inactive."})
        device_id, rate, channels = details
        try:
            if isinstance(handler.connection, socket.socket):
                handler.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            handler.send_response(200)
            handler.send_header("Content-Type", "application/octet-stream")
            handler.send_header("X-Output-Id", device_id)
            if trace:
                handler.send_header("X-Quest-Trace", trace.id)
            handler.send_header("X-Sample-Rate", str(rate))
            handler.send_header("X-Channels", str(channels))
            handler.send_header("Cache-Control", "no-store")
            handler.send_header("Connection", "close")
            handler.end_headers()
            handler.close_connection = True
            handler.connection.settimeout(2)
            for payload in stream:
                if payload:
                    handler.wfile.write(payload)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError):
            # The fetch is cancelled immediately on disconnect or a changed preference.
            return
    finally:
        stream.close()
