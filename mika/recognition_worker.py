"""Private JSON protocol for an interruptible local Whisper model."""

import base64
import contextlib
import io
import json
import sys


def main():
    from mika import server

    protocol = sys.stdout
    with contextlib.redirect_stdout(sys.stderr):
        for line in sys.stdin.buffer:
            try:
                if len(line) > 8 * 1024 * 1024:
                    raise ValueError("The recognition request is too large.")
                request = json.loads(line)
                if request["action"] == "prepare":
                    server.load_recognition_model(
                        request["model"], request["device"], request["cached_only"], isolated=False
                    )
                    result = {"loaded": server.MODEL_KEY == (request["model"], request["device"])}
                elif request["action"] == "transcribe":
                    if server.MODEL is None:
                        raise ValueError("The recognition model is not loaded.")
                    segments, info = server.MODEL.transcribe(
                        io.BytesIO(base64.b64decode(request["audio"])), **request["options"]
                    )
                    fields = (
                        "start",
                        "end",
                        "text",
                        "avg_logprob",
                        "no_speech_prob",
                        "compression_ratio",
                    )
                    result = {
                        "segments": [
                            {key: getattr(part, key) for key in fields} for part in segments
                        ],
                        "language": info.language,
                    }
                else:
                    raise ValueError("Unknown recognition action.")
                result["ok"] = True
            except Exception as error:
                result = {"ok": False, "error": str(error)}
            protocol.write(json.dumps(result) + "\n")
            protocol.flush()


if __name__ == "__main__":
    main()
