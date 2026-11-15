"""Convert vetted reaction templates into a selected voice."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import time

if __package__:
    from .lab_resources import limit_resources
else:
    from lab_resources import limit_resources

ROOT = Path(__file__).resolve().parents[1]


def write_json(path, value):
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')
    temporary.replace(path)


def convert(job_file):
    job = json.loads(job_file.read_text(encoding='utf-8'))
    progress = job_file.parent / 'progress.json'
    recipe = job['recipe']
    clips = recipe['clips']
    def update(phase, completed):
        write_json(progress, {'phase': phase, 'completed': completed, 'total': len(clips)})
    update('loading', 0)
    started = time.monotonic()
    print('phase=imports_start', flush=True)
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
                      HF_HUB_DISABLE_TELEMETRY='1', HF_HOME=str(ROOT / '.local/cosyvoice/huggingface'),
                      MPLCONFIGDIR=str(ROOT / '.local/cosyvoice/matplotlib'))
    source = ROOT / job['generator']['sourceDirectory']
    model_dir = ROOT / job['generator']['modelDirectory']
    sys.path[:0] = [str(ROOT), str(source), str(source / 'third_party/Matcha-TTS')]
    import numpy as np
    import soundfile as sf
    import torch
    from hyperpyyaml import load_hyperpyyaml
    from cosyvoice.cli.frontend import CosyVoiceFrontEnd
    from cosyvoice.cli.model import CosyVoice2Model
    from cosyvoice.utils.common import set_all_random_seed
    from mika.vocal_reactions import MAX_AUDIO_BYTES, audio_details
    print('phase=imports_complete elapsed_seconds=' + str(round(time.monotonic() - started, 3)), flush=True)
    phase_started = time.monotonic()
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    use_cuda = torch.cuda.is_available()
    device = torch.device('cuda' if use_cuda else 'cpu')
    if use_cuda:
        torch.backends.cudnn.benchmark = True
        torch.backends.cuda.matmul.allow_tf32 = True
    excluded = ('llm', 'hifigan', 'parquet_opener', 'tokenize', 'filter', 'resample', 'truncate',
                'compute_fbank', 'compute_f0', 'parse_embedding', 'shuffle', 'sort', 'batch', 'padding')
    with (model_dir / 'cosyvoice2.yaml').open(encoding='utf-8') as stream:
        config = load_hyperpyyaml(stream, overrides={**dict.fromkeys(excluded),
                                 'qwen_pretrain_path': str(model_dir / 'CosyVoice-BlankEN')})
    frontend = CosyVoiceFrontEnd(config['get_tokenizer'], config['feat_extractor'],
                                str(model_dir / 'campplus.onnx'), str(model_dir / 'speech_tokenizer_v2.onnx'),
                                allowed_special=config['allowed_special'])
    frontend.device = device
    # Voice conversion supplies source audio tokens directly, so no language
    # model or its weights are loaded. Only flow, vocoder and audio encoders run.
    model = CosyVoice2Model(torch.nn.Identity(), config['flow'], config['hift'], fp16=use_cuda)
    model.device = device
    model.flow.load_state_dict(torch.load(model_dir / 'flow.pt', map_location=device, weights_only=True), strict=True)
    model.flow.to(device).eval()
    state = torch.load(model_dir / 'hift.pt', map_location=device, weights_only=True)
    model.hift.load_state_dict({key.replace('generator.', ''): value for key, value in state.items()}, strict=True)
    model.hift.to(device).eval()
    del state
    model.flow.eval();model.hift.eval()
    print('phase=model_ready device=' + str(device) + ' fp16=' + str(use_cuda) +
          ' elapsed_seconds=' + str(round(time.monotonic() - phase_started, 3)), flush=True)
    output = job_file.parent / 'pack'
    output.mkdir()
    manifest = {'version': 1, 'id': job['packId'], 'voice': job['voice'], 'reviewStatus': 'generated',
                'referenceSha256': job['referenceSha256'], 'referenceSpeechSpeed': job['speed'],
                'modelRevision': job['generator']['modelRevision'], 'method': 'template-voice-conversion', 'clips': []}
    for index, clip in enumerate(clips):
        clip_started = time.monotonic()
        print('phase=clip_start clip=' + clip['id'], flush=True)
        update('converting', index)
        template = ROOT / clip['template']
        if template.stat().st_size > MAX_AUDIO_BYTES:
            raise ValueError('Reaction template audio is too large.')
        if hashlib.sha256(template.read_bytes()).hexdigest() != clip['sha256']:
            raise ValueError('Reaction template checksum does not match.')
        set_all_random_seed(clip['seed'])
        inputs = frontend.frontend_vc(str(template), str(job_file.parent / 'reference.wav'), config['sample_rate'])
        print('phase=frontend_complete clip=' + clip['id'] + ' elapsed_seconds=' + str(round(time.monotonic() - clip_started, 3)), flush=True)
        synthesis_started = time.monotonic()
        with torch.inference_mode():
            chunks = list(model.tts(**inputs, stream=False))
        print('phase=synthesis_complete clip=' + clip['id'] + ' elapsed_seconds=' + str(round(time.monotonic() - synthesis_started, 3)), flush=True)
        audio = torch.cat([chunk['tts_speech'].cpu() for chunk in chunks], dim=1).numpy().reshape(-1)
        if not len(audio) or not np.isfinite(audio).all() or np.max(np.abs(audio)) < 0.0001:
            raise ValueError('Conversion produced empty or silent audio.')
        filename = clip['id'] + '.wav'
        sf.write(str(output / filename), audio, config['sample_rate'], subtype='PCM_16')
        details = audio_details((output / filename).read_bytes())
        print('phase=audio_written clip=' + clip['id'] + ' elapsed_seconds=' + str(round(time.monotonic() - clip_started, 3)), flush=True)
        manifest['clips'].append({'id': clip['id'], 'kind': clip['kind'], 'labels': clip['labels'],
                                  'file': filename, **details, 'sourceTemplateSha256': clip['sha256']})
        update('converting', index + 1)
    write_json(output / 'manifest.json', manifest)
    update('complete', len(clips))
    print('phase=complete elapsed_seconds=' + str(round(time.monotonic() - started, 3)), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--job', type=Path, required=True)
    args = parser.parse_args()
    limit_resources()
    convert(args.job.resolve())
