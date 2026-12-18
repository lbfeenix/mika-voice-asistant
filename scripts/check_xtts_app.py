"""Real offline GPU/HTTP smoke test; does not change Mika's saved settings."""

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
    output = ROOT / "test-output/xtts-app-check" / datetime.now().strftime("%Y%m%d-%H%M%S")
    output.mkdir(parents=True, exist_ok=False)
    samples = json.loads((ROOT / "data/tts-listening-samples.cs.json").read_text(encoding="utf-8"))[
        "samples"
    ]
    report = {"checks": [], "clips": []}
    saved_data = server.DATA
    http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{http.server_port}"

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
            with urlopen(base + "/api/speech/voices") as response:
                voices = json.load(response)["voices"]
            xtts = [
                voice for voice in voices if voice.get("engine") == "xtts" and voice["installed"]
            ]
            assert xtts, "No installed XTTS voices in the HTTP catalog."
            report["installed_xtts_entries"] = len(xtts)
            report["checks"].append("Installed XTTS voices are returned alongside Piper.")
            for index, voice in enumerate(("xtts:cs:ana-florence", "xtts:cs:barbora-maclean")):
                print("Preparing " + voice, flush=True)
                with post("/api/speech/prepare", {"voice": voice}) as response:
                    prepare = json.load(response)
                pid = server.SPEECH.xtts.process.pid
                if index == 0:
                    report["worker_pid"] = pid
                else:
                    assert pid == report["worker_pid"], (
                        "Changing speakers unexpectedly restarted the model."
                    )
                    report["checks"].append("Changing XTTS speakers reuses the same worker.")
                started = time.perf_counter()
                with post(
                    "/api/speech/synthesize",
                    {"voice": voice, "text": samples[index]["text"], "speed": 1},
                ) as response:
                    data = response.read()
                    headers = {
                        key: response.headers.get(key)
                        for key in (
                            "X-Synthesis-Seconds",
                            "X-Voice-Load-Seconds",
                            "X-Audio-Seconds",
                        )
                    }
                with wave.open(io.BytesIO(data), "rb") as audio:
                    assert audio.getframerate() == 24000 and audio.getnframes() > 6000
                    assert audio.readframes(6000) == b"\0\0" * 6000, (
                        "The shared playback lead-in was lost."
                    )
                filename = f"voice-{index + 1}.wav"
                (output / filename).write_bytes(data)
                record = {
                    "voice": voice,
                    "file": filename,
                    "prepare": prepare,
                    "headers": headers,
                    "http_seconds": round(time.perf_counter() - started, 3),
                }
                report["clips"].append(record)
                print(json.dumps(record), flush=True)
            process = server.SPEECH.xtts.process
            with post("/api/speech/prepare", {"voice": "cs_CZ-kasandra-medium"}) as response:
                json.load(response)
            assert server.SPEECH.xtts.process is None and process.poll() is not None
            report["checks"].append(
                "Switching to Piper terminates the XTTS worker and releases GPU resources."
            )
    finally:
        server.SPEECH.xtts.close()
        server.DATA = saved_data
        http.shutdown()
        http.server_close()
        (output / "results.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("GPU/HTTP checks passed: " + str(output / "results.json"), flush=True)


if __name__ == "__main__":
    main()
