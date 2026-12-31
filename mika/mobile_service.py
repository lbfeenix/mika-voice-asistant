"""Private-network HTTPS listener that exposes only the mobile API routes."""

from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ipaddress
import json
import socket
import threading
from urllib.parse import urlparse

from mika.quest import tls_context


DEFAULT_PORT = 8767
ALLOWED_NETWORKS = tuple(
    ipaddress.ip_network(block)
    for block in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10")
)
MAX_BODY = 15_000_000


def read_microphone(stream):
    """Bound the chunked PCM upload before forwarding it to the batch recognizer."""
    recording = bytearray()
    for _ in range(4096):
        line = stream.readline(32)
        if (
            not line.endswith(b"\r\n")
            or not line[:-2]
            or any(char not in b"0123456789abcdefABCDEF" for char in line[:-2])
        ):
            raise ValueError("Invalid audio chunk.")
        length = int(line[:-2], 16)
        if len(recording) + length > 2_080_000:
            raise ValueError("Recording too long.")
        data = stream.read(length)
        if len(data) != length or stream.read(2) != b"\r\n":
            raise ValueError("Truncated recording.")
        if not length:
            return bytes(recording)
        recording.extend(data)
    raise ValueError("Too many audio chunks.")


def local_ipv4_addresses():
    addresses = set()
    for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
        address = ipaddress.ip_address(info[4][0])
        if any(address in network for network in ALLOWED_NETWORKS):
            addresses.add(str(address))
    return sorted(addresses)


class MobileTLSService:
    def __init__(self, directory, local_port, port=DEFAULT_PORT):
        self.directory = directory
        self.record = directory / "listener.json"
        self.local_port = local_port
        self.port = port
        self.lock = threading.RLock()
        self.server = None
        self.secondary = None
        self.address = None
        self.fingerprint = None

    def start(self, address, vpn=None):
        try:
            parsed = ipaddress.ip_address(address)
        except ValueError:
            raise ValueError("Select a valid private IPv4 address.") from None
        if parsed.version != 4 or not any(parsed in network for network in ALLOWED_NETWORKS):
            raise ValueError("The mobile listener must use a private or Tailscale IPv4 address.")
        if address not in local_ipv4_addresses():
            raise ValueError("The selected address is not assigned to this PC.")
        if vpn and (vpn == address or vpn not in local_ipv4_addresses()):
            raise ValueError("Select another address assigned to this PC for the VPN.")
        with self.lock:
            current_vpn = self.secondary.server_address[0] if self.secondary else None
            if self.server and self.address == address and current_vpn == vpn:
                return self.status()
            self.stop()
            self.directory.mkdir(parents=True, exist_ok=True)
            # All explicitly selected interfaces use the same pinned PC certificate.
            identity = self.directory / "identity.txt"
            if identity.exists():
                identity_ip = ipaddress.ip_address(identity.read_text(encoding="ascii").strip())
            else:
                identity_ip = parsed
                identity.write_text(str(parsed), encoding="ascii")
            context, fingerprint = tls_context(identity_ip, self.directory)
            service = self

            class Handler(BaseHTTPRequestHandler):
                def log_message(self, fmt, *args):
                    pass

                def do_GET(self):
                    self.forward()

                def do_POST(self):
                    self.forward()

                def forward(self):
                    path = urlparse(self.path).path
                    if path not in {
                        "/api/mobile/pair",
                        "/api/mobile/sync",
                        "/api/mobile/snapshot",
                        "/api/mobile/attachment",
                        "/api/mobile/scene",
                        "/api/mobile/avatar",
                        "/api/mobile/rhythm",
                        "/api/mobile/chat",
                        "/api/mobile/voice",
                        "/api/mobile/stt",
                        "/api/mobile/tts",
                    }:
                        self.send_error(404)
                        return
                    self.connection.settimeout(30)
                    try:
                        size = int(self.headers.get("Content-Length", "0"))
                    except ValueError:
                        self.send_error(400)
                        return
                    if size < 0 or size > MAX_BODY:
                        self.send_error(413)
                        return
                    if self.headers.get("Transfer-Encoding"):
                        if (
                            path != "/api/mobile/stt"
                            or self.headers.get("Transfer-Encoding").lower() != "chunked"
                            or "Content-Length" in self.headers
                        ):
                            self.send_error(400)
                            return
                        try:
                            body = read_microphone(self.rfile)
                        except ValueError:
                            self.send_error(400)
                            return
                    else:
                        body = self.rfile.read(size) if size else None
                    headers = {
                        key: value
                        for key, value in self.headers.items()
                        if key.lower() in ("authorization", "content-type", "content-length")
                    }
                    headers["Host"] = f"127.0.0.1:{service.local_port}"
                    timeout = 180 if path in ("/api/mobile/stt", "/api/mobile/tts") else 30
                    connection = HTTPConnection("127.0.0.1", service.local_port, timeout=timeout)
                    try:
                        connection.request(self.command, self.path, body=body, headers=headers)
                        response = connection.getresponse()
                        if (
                            path in ("/api/mobile/avatar", "/api/mobile/tts")
                            and response.status == 200
                        ):
                            size = int(response.getheader("Content-Length", "0"))
                            if not 0 < size <= 100 * 1024 * 1024:
                                self.send_error(502)
                                return
                            self.send_response(200)
                            self.send_header("Content-Type", response.getheader("Content-Type"))
                            self.send_header("Content-Length", str(size))
                            self.send_header("Cache-Control", "no-store")
                            self.end_headers()
                            while chunk := response.read(64 * 1024):
                                self.wfile.write(chunk)
                            return
                        result = response.read(MAX_BODY + 1)
                        if len(result) > MAX_BODY:
                            self.send_error(502)
                            return
                        self.send_response(response.status)
                        self.send_header(
                            "Content-Type", response.getheader("Content-Type", "application/json")
                        )
                        self.send_header("Content-Length", str(len(result)))
                        self.send_header("Cache-Control", "no-store")
                        self.send_header("X-Content-Type-Options", "nosniff")
                        self.end_headers()
                        self.wfile.write(result)
                    except (OSError, TimeoutError):
                        self.send_error(502)
                    finally:
                        connection.close()

            def bind(ip, port):
                server = ThreadingHTTPServer((ip, port), Handler)
                try:
                    server.socket = context.wrap_socket(server.socket, server_side=True)
                    threading.Thread(target=server.serve_forever, daemon=True).start()
                    return server
                except Exception:
                    server.server_close()
                    raise

            try:
                self.server = bind(address, self.port)
                if vpn:
                    self.secondary = bind(vpn, self.server.server_port)
                self.address = address
                self.fingerprint = fingerprint.replace(":", "").lower()
                self.record.write_text(
                    json.dumps({"address": address, "vpn": vpn}), encoding="utf-8"
                )
                return self.status()
            except Exception:
                self.stop()
                raise

    def restore(self):
        try:
            saved = json.loads(self.record.read_text(encoding="utf-8"))
            address = saved.get("address")
        except (OSError, ValueError, AttributeError):
            return self.status()
        if not isinstance(address, str):
            return self.status()
        vpn = saved.get("vpn")
        if vpn and (not isinstance(vpn, str) or vpn not in local_ipv4_addresses()):
            vpn = None
        return self.start(address, vpn)

    def status(self):
        if not self.server:
            return {"running": False, "addresses": local_ipv4_addresses(), "port": self.port}
        return {
            "running": True,
            "addresses": local_ipv4_addresses(),
            "vpn": (
                f"https://{self.secondary.server_address[0]}:{self.secondary.server_port}"
                if self.secondary
                else ""
            ),
            "address": self.address,
            "port": self.server.server_port,
            "url": f"https://{self.address}:{self.server.server_port}",
            "fingerprint": self.fingerprint,
        }

    def stop(self, *, clear_saved=False):
        with self.lock:
            if self.secondary:
                self.secondary.shutdown()
                self.secondary.server_close()
                self.secondary = None
            if self.server:
                self.server.shutdown()
                self.server.server_close()
                self.server = None
            self.address = None
            self.fingerprint = None
            if clear_saved:
                self.record.unlink(missing_ok=True)
