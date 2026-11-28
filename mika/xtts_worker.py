"""Private stdin/stdout protocol for local GPU synthesis; no network or audio files."""

import argparse
import base64
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import textwrap
import time
import wave
from mika.xtts_text import SpeechTokenizer, normalize_text


class Worker:
    def __init__(self, directory):
        self.directory = directory
        self.model = None
        self.warmed = False

    def load(self):
        if self.model is not None:
            return
        import torch
        from TTS.tts.configs.xtts_config import XttsConfig
        from TTS.tts.models.xtts import Xtts

        if not torch.cuda.is_available():
            raise ValueError(
                "XTTS requires a working NVIDIA CUDA installation. Run setup_xtts.cmd."
            )
        config = XttsConfig()
        config.load_json(str(self.directory / "config.json"))
        model = Xtts(config)
        model.load_checkpoint(
            config, checkpoint_dir=str(self.directory), eval=True, use_deepspeed=False
        )
        model.tokenizer = SpeechTokenizer(model.tokenizer)
        self.model = model.to("cuda")
        torch.cuda.synchronize()

    def execute(self, request):
        if not isinstance(request, dict) or request.get("action") not in ("prepare", "synthesize"):
            raise ValueError("Invalid XTTS worker request.")
        language, speaker = request.get("language"), request.get("speaker")
        if language not in ("cs", "en") or not isinstance(speaker, str):
            raise ValueError("Invalid XTTS language or speaker.")
        warmup_text = request.get("warmup_text")
        if warmup_text is not None and (
            not isinstance(warmup_text, str) or not 0 < len(warmup_text.strip()) <= 300
        ):
            raise ValueError("Invalid XTTS warm-up text.")
        if request["action"] == "synthesize":
            text, speed = request.get("text"), request.get("speed")
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 16000:
                raise ValueError("Speech requires 1 to 16,000 characters of text.")
            if type(speed) not in (int, float) or not 0.5 <= speed <= 1.5:
                raise ValueError("Speech speed must be between 0.5 and 1.5.")
        started = time.perf_counter()
        self.load()
        if speaker not in self.model.speaker_manager.speakers:
            raise ValueError("The selected XTTS speaker is not in the installed model.")
        response = {"ok": True, "load_seconds": round(time.perf_counter() - started, 3)}
        voice = self.model.speaker_manager.speakers[speaker]
        if request["action"] == "prepare":
            started = time.perf_counter()
            if warmup_text is not None and not self.warmed:
                # Exercise the same GPT and vocoder path as real speech, once
                # per worker. Discard the audio; never enqueue or save it.
                self._audio(warmup_text, language, voice, 1.0)
            response["warmup_seconds"] = round(time.perf_counter() - started, 3)
            return response
        started = time.perf_counter()
        audio = self._audio(text, language, voice, speed)
        output = io.BytesIO()
        import numpy as np

        with wave.open(output, "wb") as target:
            target.setnchannels(1)
            target.setsampwidth(2)
            target.setframerate(self.model.config.audio.output_sample_rate)
            target.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
        response.update(
            wav=base64.b64encode(output.getvalue()).decode("ascii"),
            synthesis_seconds=round(time.perf_counter() - started, 3),
        )
        return response

    def _segments(self, text, language):
        text = normalize_text(text, language)
        limit = self.model.tokenizer.char_limits[language]
        if len(text) < limit:
            return [text]

        from TTS.tts.layers.xtts.tokenizer import split_sentence

        try:
            return split_sentence(text, language, limit)
        except ImportError:
            # Coqui's sentence splitter depends on optional spaCy.
            return textwrap.wrap(text, width=limit, break_on_hyphens=False)

    def _audio(self, text, language, voice, speed):
        import torch
        import numpy as np

        with torch.inference_mode():
            # The browser already queues sentences; batch inference avoids repeatedly
            # decoding the same prefix and returns a complete WAV to that queue.
            parts = [
                np.asarray(
                    self.model.inference(
                        segment,
                        language,
                        voice["gpt_cond_latent"],
                        voice["speaker_embedding"],
                        speed=speed,
                    )["wav"],
                    dtype=np.float32,
                ).reshape(-1)
                for segment in self._segments(text, language)
            ]
        torch.cuda.synchronize()

        audio = np.concatenate(parts)
        if not len(audio) or not np.isfinite(audio).all():
            raise ValueError("XTTS produced invalid audio.")
        self.warmed = True
        return audio

    def stream(self, request):
        text, speed = request.get("text"), request.get("speed")
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 16000:
            raise ValueError("Speech requires 1 to 16,000 characters of text.")
        if type(speed) not in (int, float) or not 0.5 <= speed <= 1.5:
            raise ValueError("Speech speed must be between 0.5 and 1.5.")
        prepared = self.execute({**request, "action": "prepare", "warmup_text": None})
        import torch
        import numpy as np

        voice = self.model.speaker_manager.speakers[request["speaker"]]
        started = time.perf_counter()
        count = 0
        with torch.inference_mode():
            language = request["language"]
            chunks = (
                chunk
                for segment in self._segments(text, language)
                for chunk in self.model.inference_stream(
                    segment,
                    language,
                    voice["gpt_cond_latent"],
                    voice["speaker_embedding"],
                    speed=speed,
                )
            )
            for chunk in chunks:
                audio = np.asarray(chunk.detach().cpu().numpy(), dtype=np.float32).reshape(-1)
                if not len(audio):
                    continue
                if not np.isfinite(audio).all():
                    raise ValueError("XTTS produced invalid audio.")
                output = io.BytesIO()
                with wave.open(output, "wb") as target:
                    target.setnchannels(1)
                    target.setsampwidth(2)
                    target.setframerate(self.model.config.audio.output_sample_rate)
                    target.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
                count += 1
                yield {
                    "ok": True,
                    "event": "audio",
                    "wav": base64.b64encode(output.getvalue()).decode("ascii"),
                    "load_seconds": prepared["load_seconds"],
                    "synthesis_seconds": round(time.perf_counter() - started, 3),
                }
        if not count:
            raise ValueError("XTTS returned no audio chunks.")
        self.warmed = True
        yield {
            "ok": True,
            "event": "done",
            "synthesis_seconds": round(time.perf_counter() - started, 3),
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-directory", required=True, type=Path)
    args = parser.parse_args()
    os.environ.update(
        HF_HUB_OFFLINE="1",
        TRANSFORMERS_OFFLINE="1",
        HF_HUB_DISABLE_TELEMETRY="1",
        DO_NOT_TRACK="1",
        MPLCONFIGDIR=str(Path(__file__).resolve().parents[1] / ".local/xtts-cache/matplotlib"),
    )
    worker = Worker(args.model_directory)
    protocol = sys.stdout
    # Third-party progress messages must never corrupt the private JSON channel.
    with contextlib.redirect_stdout(sys.stderr):
        for line in sys.stdin.buffer:
            try:
                if len(line) > 100000:
                    raise ValueError("The XTTS worker request is too large.")
                request = json.loads(line)
                if isinstance(request, dict) and request.get("action") == "stream":
                    for response in worker.stream(request):
                        protocol.write(json.dumps(response) + "\n")
                        protocol.flush()
                    continue
                response = worker.execute(request)
            except Exception as error:
                response = {
                    "ok": False,
                    "error": str(error).strip() or ("XTTS failed: " + type(error).__name__ + "."),
                }
            protocol.write(json.dumps(response) + "\n")
            protocol.flush()


if __name__ == "__main__":
    main()
