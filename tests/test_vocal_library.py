"""Editable sources, current-voice fallback and stale conversion protection."""
import io
import json
from pathlib import Path
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
import wave

from mika.vocal_library import VocalLibrary
from mika.vocal_preparation import VocalPreparation
from mika.vocal_reactions import VocalReactions, audio_details

ROOT = Path(__file__).resolve().parents[1]


def wav(value=1000, channels=1, rate=16000, seconds=.25):
    buffer = io.BytesIO()
    with wave.open(buffer, 'wb') as output:
        output.setparams((channels, 2, rate, 0, 'NONE', 'not compressed'))
        output.writeframes(int(value).to_bytes(2, 'little', signed=True) * channels * round(seconds * rate))
    return buffer.getvalue()


class VocalLibraryTests(unittest.TestCase):
    def setUp(self):
        (ROOT / 'test-output').mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=ROOT / 'test-output')
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.defaults = {
            'settings': {'assistantGender': 'feminine', 'speechSpeed': '1.0'},
            'vocalReactions': {'directory': 'old-packs', 'libraryDirectory': 'library',
                               'libraryDefaultsFile': 'library-defaults.json', 'recipeFile': 'recipe.json',
                               'automatic': True, 'timeoutSeconds': 30, 'selectionDelayMs': 0},
            'vocalReactionLab': {'pythonPath': 'runtime/python', 'sourceDirectory': 'runtime/source',
                                 'modelDirectory': 'runtime/model', 'modelRevision': 'revision', 'sourceRevision': 'source'}
        }
        self.save_defaults()
        (self.root / 'library-defaults.json').write_text(json.dumps({
            'groups': [], 'referenceTextsFile': 'texts.json', 'seed': 41,
            'excludedLegacyKinds': ['breath'], 'outputProcessing': {'preserveVocoderPeaks': True, 'matchTemplateRms': True}}))
        (self.root / 'texts.json').write_text(json.dumps({'referenceTexts': {'en': 'Reference speech.'}}))
        self.library = VocalLibrary(self.root)
        self.group = self.library.create('Laughter')
        self.female = self.library.upload(self.group, 'female.wav', 'feminine', wav())
        self.male = self.library.upload(self.group, 'male.wav', 'masculine', wav(1200))

    def save_defaults(self):
        (self.root / 'config.defaults.json').write_text(json.dumps(self.defaults))

    def user(self, values=None, options=None):
        (self.root / '.local').mkdir(exist_ok=True)
        path = self.root / '.local/config.json'
        path.write_text(json.dumps({'values': values or {}, 'vocalReactions': options or {}}))
        return path

    def pack(self, voice='voice-a', speed=1):
        revision, recipe = self.library.pending(voice, speed)
        folder = self.root / ('pack-' + str(time.monotonic_ns()))
        folder.mkdir()
        clips = []
        for item in recipe['clips']:
            data = wav(2000)
            (folder / (item['id'] + '.wav')).write_bytes(data)
            clips.append({'id': item['id'], 'file': item['id'] + '.wav', 'kind': item['kind'],
                          'labels': item['labels'], **audio_details(data)})
        (folder / 'manifest.json').write_text(json.dumps({'clips': clips}))
        return revision, recipe, folder

    def test_gender_selects_sources_and_missing_conversion_uses_original(self):
        catalog = self.library.catalog('voice-a')
        self.assertEqual([item['id'] for item in catalog['clips']], [self.female])
        self.assertTrue(catalog['clips'][0]['original'])
        self.assertEqual(VocalReactions(self.root).read('voice-a', self.female)[0], wav())
        self.user({'assistantGender': 'masculine'})
        self.assertEqual([item['id'] for item in self.library.catalog('voice-a')['clips']], [self.male])
        self.user({'assistantGender': 'neutral'})
        self.assertEqual(len(self.library.catalog('voice-a')['clips']), 2)

    def test_upload_downmixes_stereo_without_amplifying_it(self):
        identifier = self.library.upload(self.group, 'stereo.wav', 'feminine', wav(120, channels=2))
        data, _ = self.library.read('', identifier, original=True)
        self.assertEqual(data, wav(120))

    def test_conversion_is_bound_to_source_voice_speed_and_model(self):
        revision, recipe, folder = self.pack()
        self.library.publish('voice-a', 1, revision, recipe['clips'], folder)
        self.assertEqual(self.library.read('voice-a', self.female)[0], wav(2000))
        self.assertEqual(self.library.read('voice-b', self.female)[0], wav())
        self.assertEqual(self.library.read('voice-a', self.female, speed=1.1)[0], wav())
        self.defaults['vocalReactionLab']['modelRevision'] = 'changed'
        self.save_defaults()
        self.assertEqual(self.library.read('voice-a', self.female)[0], wav())

    def test_explicit_conversion_preview_never_pretends_original_is_converted(self):
        with self.assertRaisesRegex(ValueError, 'not ready'):
            self.library.read('voice-a', self.female, require_converted=True)

    def test_corrupt_conversion_falls_back_to_original_and_can_be_regenerated(self):
        revision, recipe, folder = self.pack()
        self.library.publish('voice-a', 1, revision, recipe['clips'], folder)
        next((self.library.directory / 'cache').glob('*.wav')).write_bytes(b'broken')
        self.assertEqual(self.library.read('voice-a', self.female)[0], wav())
        self.assertEqual(len(self.library.pending('voice-a', 1)[1]['clips']), 1)

    def test_rename_preserves_group_id_assignment_and_cached_conversion(self):
        revision, recipe, folder = self.pack()
        self.library.publish('voice-a', 1, revision, recipe['clips'], folder)
        self.library.rename(self.group, 'New name')
        clip = self.library.catalog('voice-a')['clips'][0]
        self.assertEqual(clip['kind'], self.group)
        self.assertEqual(clip['labels']['en'], 'New name')
        self.assertFalse(clip['original'])

    def test_delete_removes_original_and_all_voice_conversions(self):
        for voice in ('voice-a', 'voice-b'):
            revision, recipe, folder = self.pack(voice)
            self.library.publish(voice, 1, revision, recipe['clips'], folder)
        self.library.delete(self.group, self.female)
        self.assertFalse((self.library.directory / 'sources' / (self.female + '.wav')).exists())
        self.assertEqual(list((self.library.directory / 'cache').glob(self.female + '-*')), [])
        with self.assertRaises(ValueError):
            self.library.read('voice-a', self.female)

    def test_deleted_source_cannot_be_resurrected_by_a_completed_job(self):
        revision, recipe, folder = self.pack()
        self.library.delete(self.group, self.female)
        with self.assertRaises(InterruptedError):
            self.library.publish('voice-a', 1, revision, recipe['clips'], folder)
        self.assertEqual(list((self.library.directory / 'cache').iterdir()), [])

    def test_changed_generation_settings_cannot_publish_as_current(self):
        revision, recipe, folder = self.pack()
        self.defaults['vocalReactionLab']['sourceRevision'] = 'changed'
        self.save_defaults()
        with self.assertRaises(InterruptedError):
            self.library.publish('voice-a', 1, revision, recipe['clips'], folder)

    def test_deleted_groups_and_empty_libraries_stay_empty(self):
        self.library.delete(self.group)
        self.assertEqual(VocalLibrary(self.root).catalog('voice-a')['groups'], [])

    def test_first_open_imports_legacy_sources_once_and_retains_group_ids(self):
        migration = self.root / 'migration'
        migration.mkdir()
        (migration / 'config.defaults.json').write_text(json.dumps(self.defaults))
        (migration / 'library-defaults.json').write_bytes((self.root / 'library-defaults.json').read_bytes())
        (migration / 'template.wav').write_bytes(wav())
        (migration / 'recipe.json').write_text(json.dumps({'clips': [
            {'id': 'old-laugh', 'kind': 'laughter', 'labels': {'en': 'Laughter'},
             'template': 'template.wav', 'sha256': audio_details(wav())['sha256']},
            {'id': 'old-breath', 'kind': 'breath', 'labels': {'en': 'Breath'},
             'template': 'template.wav', 'sha256': audio_details(wav())['sha256']}]}))
        library = VocalLibrary(migration)
        catalog = library.catalog('a')
        self.assertEqual({group['id'] for group in catalog['groups']}, {'laughter', 'breath'})
        self.assertEqual(len(catalog['clips']), 1)
        self.assertEqual(catalog['clips'][0]['kind'], 'laughter')
        self.assertEqual((migration / 'template.wav').read_bytes(), wav())
        library.delete('laughter', catalog['clips'][0]['id'])
        self.assertEqual(VocalLibrary(migration).catalog('a')['clips'], [])

    def test_disabled_directory_and_user_empty_values_are_preserved(self):
        path = self.user(options={'libraryDirectory': ''})
        original = path.read_bytes()
        with self.assertRaisesRegex(ValueError, 'disabled'):
            self.library.catalog('voice-a')
        self.assertEqual(path.read_bytes(), original)
        path = self.user(options={'directory': ''})
        original = path.read_bytes()
        self.assertEqual(VocalReactions(self.root).catalog('voice-a')['clips'], [])
        with self.assertRaisesRegex(ValueError, 'disabled'):
            self.library.catalog('voice-a')
        self.assertEqual(path.read_bytes(), original)

    def test_bad_uploads_and_traversal_ids_are_rejected(self):
        for data in (wav(0), b'not audio', wav()[:-100], wav(rate=8000)):
            with self.subTest(size=len(data)), self.assertRaises(ValueError):
                self.library.upload(self.group, 'bad.wav', 'feminine', data)
        with self.assertRaises(ValueError):
            self.library.delete(self.group, '../outside')

    def test_managed_background_generation_only_converts_missing_files(self):
        for name in ('runtime/python', 'runtime/source/cosyvoice/cli/frontend.py', 'runtime/model/flow.pt',
                     'runtime/model/hift.pt', 'runtime/model/speech_tokenizer_v2.onnx'):
            path = self.root / name;path.parent.mkdir(parents=True, exist_ok=True);path.touch()
        calls = []
        def process(command, **kwargs):
            path = Path(command[-1]);job = json.loads(path.read_text())
            calls.append(job['recipe']['clips'])
            pack = path.parent / 'pack';pack.mkdir()
            clips = []
            for item in job['recipe']['clips']:
                data = wav(2000);file = item['id'] + '.wav';(pack / file).write_bytes(data)
                clips.append({'id': item['id'], 'kind': item['kind'], 'labels': item['labels'],
                              'file': file, **audio_details(data)})
            (pack / 'manifest.json').write_text(json.dumps({'voice': job['voice'], 'id': job['packId'],
                'referenceSha256': job['referenceSha256'], 'clips': clips}))
        manager = VocalPreparation(self.root, SimpleNamespace(_item=lambda voice: {'language': 'en'}),
                                   process_runner=process, reference_builder=lambda *args: wav(seconds=4))
        self.addCleanup(manager.close)
        def wait():
            deadline = time.monotonic() + 3
            while manager.status()['phase'] not in ('ready', 'error') and time.monotonic() < deadline:
                time.sleep(.01)
            self.assertEqual(manager.status()['phase'], 'ready', manager.status())
        self.defaults['vocalReactions']['automatic'] = False
        self.save_defaults()
        self.assertEqual(manager.ensure('voice-a')['phase'], 'disabled')
        self.assertEqual(calls, [])
        manager.ensure('voice-a', retry=True);wait()
        self.assertEqual([item['id'] for item in calls[0]], [self.female])
        manager.ensure('voice-a');wait();self.assertEqual(len(calls), 1)
        extra = self.library.upload(self.group, 'extra.wav', 'feminine', wav(1500))
        manager.library_changed();manager.ensure('voice-a', retry=True);wait()
        self.assertEqual([item['id'] for item in calls[1]], [extra])


if __name__ == '__main__':
    unittest.main()
