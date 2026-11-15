"""Small persistent reaction packs, strictly matched to a selected voice."""
import hashlib
import io
import json
from pathlib import Path
import re
import wave

MAX_AUDIO_BYTES = 4 * 1024 * 1024
ID = re.compile(r'[a-z0-9][a-z0-9_-]{0,79}')


def audio_details(data):
    if not 44 <= len(data) <= MAX_AUDIO_BYTES:
        raise ValueError('Invalid vocal reaction audio size.')
    try:
        with wave.open(io.BytesIO(data)) as audio:
            seconds = audio.getnframes() / audio.getframerate()
            if (audio.getnchannels() != 1 or audio.getsampwidth() != 2
                    or not 16000 <= audio.getframerate() <= 48000 or not 0 < seconds <= 30):
                raise ValueError('Unsupported vocal reaction audio format.')
            if len(audio.readframes(audio.getnframes())) != audio.getnframes() * 2:
                raise ValueError('Truncated vocal reaction audio.')
    except (wave.Error, EOFError, ZeroDivisionError) as error:
        raise ValueError('Invalid vocal reaction WAV.') from error
    return {'bytes': len(data), 'audio_seconds': seconds, 'sha256': hashlib.sha256(data).hexdigest()}


class VocalReactions:
    def __init__(self, root):
        self.root = Path(root)

    def options(self):
        defaults = json.loads((self.root / 'config.defaults.json').read_text(encoding='utf-8'))
        options = defaults['vocalReactions'].copy()
        user = self.root / '.local/config.json'
        if user.exists():
            options.update(json.loads(user.read_text(encoding='utf-8')).get('vocalReactions', {}))
        return options

    def directory(self):
        value = self.options()['directory']
        if not isinstance(value, str):
            raise ValueError('Invalid vocal reaction directory.')
        return (self.root / value).resolve() if value else None

    def has_pack(self, voice):
        directory = self.directory()
        if not voice or directory is None or not directory.is_dir():
            return False
        for path in directory.glob('*/manifest.json'):
            if path.stat().st_size > 1024 * 1024:
                raise ValueError('Vocal reaction manifest is too large.')
            pack = json.loads(path.read_text(encoding='utf-8'))
            if not isinstance(pack, dict):
                raise ValueError('Invalid vocal reaction manifest.')
            if pack.get('voice') == voice:
                return True
        return False

    def _clips(self, voice):
        if not isinstance(voice, str) or not voice or len(voice) > 256:
            return []
        directory = self.directory()
        if directory is None or not directory.is_dir():
            return []
        clips = []
        for path in sorted(directory.glob('*/manifest.json')):
            if path.stat().st_size > 1024 * 1024:
                raise ValueError('Vocal reaction manifest is too large.')
            pack = json.loads(path.read_text(encoding='utf-8'))
            if not isinstance(pack, dict):
                raise ValueError('Invalid vocal reaction manifest.')
            if pack.get('voice') != voice:
                continue
            if (pack.get('version') != 1 or not isinstance(pack.get('id'), str)
                    or not ID.fullmatch(pack['id']) or pack['id'] != path.parent.name):
                raise ValueError('Invalid vocal reaction pack.')
            items = pack.get('clips')
            if not isinstance(items, list) or len(items) > 200:
                raise ValueError('Invalid vocal reaction clip list.')
            seen = set()
            for clip in items:
                if not isinstance(clip, dict):
                    raise ValueError('Invalid vocal reaction clip.')
                identifier = clip.get('id', '')
                if not isinstance(identifier, str) or not ID.fullmatch(identifier) or identifier in seen:
                    raise ValueError('Invalid or duplicate vocal reaction ID.')
                seen.add(identifier)
                if clip.get('file') != identifier + '.wav':
                    raise ValueError('Invalid vocal reaction filename.')
                audio = (path.parent / clip['file']).resolve()
                if not audio.is_relative_to(directory):
                    raise ValueError('Vocal reaction audio is outside the library.')
                if audio.stat().st_size > MAX_AUDIO_BYTES:
                    raise ValueError('Vocal reaction audio is too large.')
                data = audio.read_bytes()
                details = audio_details(data)
                if details['sha256'] != clip.get('sha256'):
                    raise ValueError('Vocal reaction checksum does not match.')
                labels = clip.get('labels')
                if (not isinstance(labels, dict) or not labels or not labels.keys() <= {'cs', 'en'}
                        or any(not isinstance(label, str) or not 1 <= len(label) <= 80 for label in labels.values())):
                    raise ValueError('Invalid vocal reaction labels.')
                kind = clip.get('kind', '')
                if not isinstance(kind, str) or not re.fullmatch(r'[a-z0-9_-]{0,80}', kind):
                    raise ValueError('Invalid vocal reaction type.')
                clips.append({'id': pack['id'] + ':' + identifier, 'labels': labels, 'kind': kind,
                              'unreviewed': pack.get('reviewStatus') == 'generated', **details, '_path': audio})
        return clips

    def catalog(self, voice):
        from mika.vocal_library import VocalLibrary
        managed = VocalLibrary(self.root)
        if managed.active():
            return managed.catalog(voice)
        return {'voice': voice, 'clips': [{key: value for key, value in clip.items() if not key.startswith('_')}
                                         for clip in self._clips(voice)]}

    def read(self, voice, identifier):
        from mika.vocal_library import VocalLibrary
        managed = VocalLibrary(self.root)
        if managed.active():
            return managed.read(voice, identifier)
        for clip in self._clips(voice):
            if clip['id'] == identifier:
                data = clip['_path'].read_bytes()
                if audio_details(data)['sha256'] != clip['sha256']:
                    raise ValueError('Vocal reaction audio changed during playback preparation.')
                return data, clip['audio_seconds']
        raise ValueError('This vocal reaction is unavailable for the selected voice.')
