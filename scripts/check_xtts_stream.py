"""Real GPU/HTTP streaming check with temporary settings and no audio playback."""

import base64
from datetime import datetime
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
from urllib.request import Request, urlopen
import wave

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from mika import server


def main():
    output = ROOT / "test-output/xtts-stream-check" / datetime.now().strftime("%Y%m%d-%H%M%S")
    output.mkdir(parents=True)
    samples = json.loads((ROOT / "data/tts-listening-samples.cs.json").read_text(encoding="utf-8"))[
        "samples"
    ]
    previous = server.DATA
    http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{http.server_port}"
    voice = "xtts:cs:ana-florence"
    sample_rate = 24000
    sample_width = 2
    lead_in_ms = 125

    def post(route, body):
        return urlopen(
            Request(
                base + route,
                data=json.dumps(body).encode(),
                headers={"Content-Type": "application/json", "X-Local-Token": server.APP_TOKEN},
            ),
            timeout=360,
        )

    try:
        with tempfile.TemporaryDirectory() as temporary:
            server.DATA = server.Store(temporary)
            server.DATA.patch_settings({"xttsAudioStreaming": True, "speechLeadInMs": lead_in_ms})
            print("Preparing XTTS for the streaming check...", flush=True)
            with post("/api/speech/prepare", {"voice": voice}) as response:
                prepare = json.load(response)
            started = time.perf_counter()
            frames = []
            first = None
            done = False
            with post(
                "/api/speech/stream", {"voice": voice, "text": samples[0]["text"], "speed": 1}
            ) as response:
                for line in response:
                    packet = json.loads(line)
                    assert packet["ok"], packet
                    if packet["event"] == "done":
                        done = True
                        continue
                    if first is None:
                        first = time.perf_counter() - started
                        print("First audio packet after %.3f s" % first, flush=True)
                    with wave.open(io.BytesIO(base64.b64decode(packet["wav"])), "rb") as audio:
                        assert audio.getframerate() == sample_rate
                        assert audio.getnchannels() == 1
                        assert audio.getsampwidth() == sample_width
                        frames.append(audio.readframes(audio.getnframes()))
            elapsed = time.perf_counter() - started
            assert done and len(frames) > 1 and first < elapsed
            lead_in_bytes = sample_rate * lead_in_ms // 1000 * sample_width
            assert frames[0][:lead_in_bytes] == bytes(lead_in_bytes)
            with wave.open(str(output / "stream.wav"), "wb") as audio:
                audio.setnchannels(1)
                audio.setsampwidth(sample_width)
                audio.setframerate(sample_rate)
                audio.writeframes(b"".join(frames))
            report = {
                "prepare": prepare,
                "first_audio_seconds": round(first, 3),
                "total_seconds": round(elapsed, 3),
                "packets": len(frames),
                "audio_seconds": round(sum(map(len, frames)) / (sample_rate * sample_width), 3),
            }
            (output / "results.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
            print(json.dumps(report), flush=True)
    finally:
        server.SPEECH.xtts.close()
        server.DATA = previous
        http.shutdown()
        http.server_close()


if __name__ == "__main__":
    main()
