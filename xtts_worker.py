"""Private stdin/stdout protocol for local GPU synthesis; no network or audio files."""
import argparse
import base64
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import time
import wave


class Worker:
    def __init__(self, directory):
        self.directory = directory
        self.model = None

    def load(self):
        if self.model is not None:
            return
        import torch
        from TTS.tts.configs.xtts_config import XttsConfig
        from TTS.tts.models.xtts import Xtts
        if not torch.cuda.is_available():
            raise ValueError('XTTS requires a working NVIDIA CUDA installation. Run setup_xtts.cmd.')
        config = XttsConfig()
        config.load_json(str(self.directory / 'config.json'))
        model = Xtts(config)
        model.load_checkpoint(config, checkpoint_dir=str(self.directory), eval=True, use_deepspeed=False)
        self.model = model.to('cuda')
        torch.cuda.synchronize()

    def execute(self, request):
        if not isinstance(request, dict) or request.get('action') not in ('prepare', 'synthesize'):
            raise ValueError('Invalid XTTS worker request.')
        language, speaker = request.get('language'), request.get('speaker')
        if language not in ('cs', 'en') or not isinstance(speaker, str):
            raise ValueError('Invalid XTTS language or speaker.')
        if request['action'] == 'synthesize':
            text, speed = request.get('text'), request.get('speed')
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 16000:
                raise ValueError('Speech requires 1 to 16,000 characters of text.')
            if type(speed) not in (int, float) or not 0.5 <= speed <= 1.5:
                raise ValueError('Speech speed must be between 0.5 and 1.5.')
        started = time.perf_counter()
        self.load()
        import torch
        if speaker not in self.model.speaker_manager.speakers:
            raise ValueError('The selected XTTS speaker is not in the installed model.')
        response = {'ok': True, 'load_seconds': round(time.perf_counter() - started, 3)}
        if request['action'] == 'prepare':
            return response
        voice = self.model.speaker_manager.speakers[speaker]
        started = time.perf_counter()
        with torch.inference_mode():
            # The browser already queues sentences; batch inference avoids repeatedly
            # decoding the same prefix and returns a complete WAV to that queue.
            result = self.model.inference(text, language, voice['gpt_cond_latent'], voice['speaker_embedding'],
                                          speed=speed, enable_text_splitting=True)
        torch.cuda.synchronize()
        import numpy as np
        audio = np.asarray(result['wav'], dtype=np.float32).reshape(-1)
        if not len(audio) or not np.isfinite(audio).all():
            raise ValueError('XTTS produced invalid audio.')
        output = io.BytesIO()
        with wave.open(output, 'wb') as target:
            target.setnchannels(1)
            target.setsampwidth(2)
            target.setframerate(self.model.config.audio.output_sample_rate)
            target.writeframes((np.clip(audio, -1, 1) * 32767).astype('<i2').tobytes())
        response.update(wav=base64.b64encode(output.getvalue()).decode('ascii'),
                        synthesis_seconds=round(time.perf_counter() - started, 3))
        return response


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model-directory', required=True, type=Path)
    args = parser.parse_args()
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1', DO_NOT_TRACK='1',
                      MPLCONFIGDIR=str(Path(__file__).resolve().parent / '.local/xtts-cache/matplotlib'))
    worker = Worker(args.model_directory)
    protocol = sys.stdout
    # Third-party progress messages must never corrupt the private JSON channel.
    with contextlib.redirect_stdout(sys.stderr):
        for line in sys.stdin.buffer:
            try:
                if len(line) > 100000:
                    raise ValueError('The XTTS worker request is too large.')
                response = worker.execute(json.loads(line))
            except Exception as error:
                response = {'ok': False, 'error': str(error)}
            protocol.write(json.dumps(response) + '\n')
            protocol.flush()


if __name__ == '__main__':
    main()
