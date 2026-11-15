"""Preparation scheduling, atomic publication and cancellation without speech models."""
import io
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import threading
import time
import unittest

from mika.vocal_preparation import VocalPreparation
from mika.vocal_reactions import audio_details

ROOT = Path(__file__).resolve().parents[1]


def wav(seconds=4):
    import wave
    buffer = io.BytesIO()
    with wave.open(buffer, 'wb') as audio:
        audio.setnchannels(1);audio.setsampwidth(2);audio.setframerate(16000)
        audio.writeframes(b'\x01\x02' * int(16000 * seconds))
    return buffer.getvalue()


class VocalPreparationTests(unittest.TestCase):
    def setUp(self):
        (ROOT / 'test-output').mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=ROOT / 'test-output')
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.options = {'directory': 'packs', 'automatic': True, 'recipeFile': 'recipe.json',
                        'timeoutSeconds': 30, 'selectionDelayMs': 0}
        generator = {'pythonPath': 'runtime/python', 'sourceDirectory': 'source', 'modelDirectory': 'model',
                     'modelRevision': 'fixture-model', 'sourceRevision': 'fixture-source'}
        self.defaults = {'vocalReactions': self.options, 'vocalReactionLab': generator}
        self.save_options()
        for name in ('runtime/python', 'source/cosyvoice/cli/frontend.py', 'model/flow.pt', 'model/hift.pt', 'model/speech_tokenizer_v2.onnx'):
            path = self.root / name;path.parent.mkdir(parents=True, exist_ok=True);path.touch()
        self.audio = wav(.5)
        (self.root / 'template.wav').write_bytes(self.audio)
        (self.root / 'texts.json').write_text(json.dumps({'referenceTexts': {'en': 'Reference.'}}))
        recipe = {'referenceTextsFile': 'texts.json', 'clips': [{'id': 'laugh', 'kind': 'laughter',
                  'labels': {'en': 'Laughter'}, 'template': 'template.wav',
                  'sha256': audio_details(self.audio)['sha256'], 'seed': 41}]}
        (self.root / 'recipe.json').write_text(json.dumps(recipe))
        self.references = [];self.calls = []
        speech = SimpleNamespace(_item=lambda voice: {'language': 'en'})
        self.manager = VocalPreparation(self.root, speech, process_runner=self.generate, reference_builder=self.reference)
        self.addCleanup(self.manager.close)

    def save_options(self):
        (self.root / 'config.defaults.json').write_text(json.dumps(self.defaults))

    def reference(self, job, text):
        self.references.append(job['voice'])
        return wav()

    def generate(self, command, **options):
        job_file = Path(command[-1])
        job = json.loads(job_file.read_text(encoding='utf-8'))
        self.calls.append(job['voice'])
        pack = job_file.parent / 'pack';pack.mkdir()
        (pack / 'laugh.wav').write_bytes(self.audio)
        manifest = {'version': 1, 'id': job['packId'], 'voice': job['voice'], 'reviewStatus': 'generated',
                    'referenceSha256': job['referenceSha256'], 'clips': [{'id': 'laugh', 'kind': 'laughter',
                    'labels': {'en': 'Laughter'}, 'file': 'laugh.wav', **audio_details(self.audio)}]}
        (pack / 'manifest.json').write_text(json.dumps(manifest))

    def wait(self, phase):
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline:
            state = self.manager.status()
            if state['phase'] == phase:
                return state
            time.sleep(.01)
        self.fail(self.manager.status())

    def put_pack(self, voice, clips=True):
        path = self.root / 'packs/curated';path.mkdir(parents=True)
        (path / 'laugh.wav').write_bytes(self.audio)
        data = {'version': 1, 'id': 'curated', 'voice': voice, 'clips': [{'id': 'laugh', 'file': 'laugh.wav',
                'kind': 'laughter', 'labels': {'en': 'Laughter'}, **audio_details(self.audio)}] if clips else []}
        (path / 'manifest.json').write_text(json.dumps(data))

    def test_existing_pack_reuses_audio_without_starting_a_job(self):
        self.put_pack('a')
        self.assertEqual(self.manager.ensure('a')['phase'], 'ready')
        self.assertEqual(self.references, []);self.assertEqual(self.calls, [])

    def test_empty_user_pack_is_not_repopulated(self):
        self.put_pack('a', clips=False)
        self.assertEqual(self.manager.ensure('a')['phase'], 'ready')
        self.assertEqual(self.references, [])

    def test_missing_pack_is_published_and_reused(self):
        self.manager.ensure('a');self.wait('ready')
        self.assertEqual(len(self.manager.library.catalog('a')['clips']), 1)
        self.assertTrue(self.manager.library.catalog('a')['clips'][0]['unreviewed'])
        self.assertEqual(self.manager.library.catalog('b')['clips'], [])
        self.manager.ensure('a')
        self.assertEqual(self.calls, ['a'])

    def test_automatic_packs_for_different_voices_have_distinct_ids(self):
        self.manager.ensure('a');self.wait('ready')
        self.manager.ensure('b');self.wait('ready')
        self.assertTrue(self.manager.library.has_pack('a'))
        self.assertTrue(self.manager.library.has_pack('b'))
        manifests = [json.loads(path.read_text(encoding='utf-8')) for path in (self.root / 'packs').glob('*/manifest.json')]
        self.assertEqual({item['voice'] for item in manifests}, {'a', 'b'})

    def test_only_latest_selection_runs_and_stale_requests_are_ignored(self):
        entered = threading.Event();active = 0;maximum = 0
        normal = self.generate
        def process(command, **options):
            nonlocal active,maximum
            job = json.loads(Path(command[-1]).read_text(encoding='utf-8'))
            active += 1;maximum = max(maximum, active)
            try:
                if job['voice'] == 'a':
                    entered.set()
                    self.assertTrue(options['cancel_event'].wait(3))
                    raise InterruptedError()
                normal(command, **options)
            finally:
                active -= 1
        self.manager.process_runner = process
        first = self.manager.ensure('a', client='tab', selection=1)
        self.assertTrue(entered.wait(3))
        self.manager.ensure('b', client='tab', selection=3)
        self.manager.ensure('a', client='tab', selection=2)
        self.manager.cancel('b', first['revision'])
        self.wait('ready')
        self.assertEqual(self.manager.status()['voice'], 'b')
        self.assertFalse(self.manager.library.has_pack('a'))
        self.assertTrue(self.manager.library.has_pack('b'))
        self.assertEqual(maximum, 1)

    def test_cancel_keeps_partial_pack_hidden_and_does_not_restart_it(self):
        entered = threading.Event()
        def process(command, **options):
            entered.set();options['cancel_event'].wait(3);raise InterruptedError()
        self.manager.process_runner = process
        state = self.manager.ensure('a');self.assertTrue(entered.wait(3))
        self.manager.cancel('a', state['revision']);self.wait('cancelled')
        self.assertFalse(self.manager.library.has_pack('a'))
        self.assertEqual(self.manager.ensure('a')['phase'], 'cancelled')
        self.manager.process_runner = self.generate
        self.manager.ensure('a', retry=True);self.wait('ready')

    def test_failure_is_retryable_without_publishing_incomplete_audio(self):
        def process(*args, **kwargs):
            raise RuntimeError('fixture failure')
        self.manager.process_runner = process
        self.manager.ensure('a');self.wait('error')
        self.assertFalse(self.manager.library.has_pack('a'))
        self.manager.process_runner = self.generate
        self.manager.ensure('a', retry=True);self.wait('ready')

    def test_validation_failure_is_logged_and_partial_pack_is_preserved(self):
        def process(command, **options):
            job_file = Path(command[-1]);job = json.loads(job_file.read_text(encoding='utf-8'))
            pack = job_file.parent / 'pack';pack.mkdir()
            (pack / 'laugh.wav').write_bytes(wav())
            (pack / 'manifest.json').write_text(json.dumps({'version': 1, 'id': job['packId'],
                'voice': job['voice'], 'referenceSha256': job['referenceSha256'], 'clips': [{'id': 'laugh',
                'kind': 'laughter', 'labels': {'en': 'Laughter'}, 'file': 'laugh.wav',
                **{**audio_details(wav()), 'sha256': 'invalid'}}]}))
        self.manager.process_runner = process
        self.manager.ensure('a');self.wait('error')
        logs = list((self.root / 'logs').glob('vocal-prepare-*.log'))
        failures = list((self.root / 'logs').glob('vocal-failure-*'))
        self.assertEqual(len(failures), 1)
        self.assertEqual(len(logs), 1)
        self.assertIn('phase=validate_start', logs[0].read_text(encoding='utf-8'))
        self.assertIn('preparation_error', logs[0].read_text(encoding='utf-8'))
        self.assertTrue((failures[0] / 'pack/manifest.json').is_file())
        self.assertTrue((failures[0] / 'pack/laugh.wav').is_file())

    def test_explicitly_disabled_generation_starts_no_reference(self):
        self.options['automatic'] = False;self.save_options()
        self.assertEqual(self.manager.ensure('a')['phase'], 'disabled')
        self.assertEqual(self.references, [])
        self.options['automatic'] = True;self.save_options()
        self.manager.ensure('a');self.wait('ready')

    def test_explicitly_empty_recipe_does_not_load_a_reference_or_model(self):
        recipe = json.loads((self.root / 'recipe.json').read_text())
        recipe['clips'] = []
        (self.root / 'recipe.json').write_text(json.dumps(recipe))
        self.manager.ensure('a');self.wait('error')
        self.assertEqual(self.references, []);self.assertEqual(self.calls, [])

    def test_changing_to_a_corrupt_user_pack_still_cancels_old_preparation(self):
        entered = threading.Event();cancelled = []
        def process(command, **options):
            entered.set();cancelled.append(options['cancel_event'])
            options['cancel_event'].wait(3);raise InterruptedError()
        self.manager.process_runner = process
        self.manager.ensure('a', client='tab', selection=1)
        self.assertTrue(entered.wait(3))
        self.put_pack('b')
        (self.root / 'packs/curated/laugh.wav').write_bytes(b'broken')
        result = self.manager.ensure('b', client='tab', selection=2)
        self.assertEqual(result['phase'], 'error')
        self.assertTrue(cancelled[0].is_set())

    def test_a_user_pack_created_during_preparation_is_not_overwritten(self):
        normal = self.generate
        def process(command, **options):
            self.put_pack('a');normal(command, **options)
        self.manager.process_runner = process
        self.manager.ensure('a');self.wait('ready')
        self.assertEqual(self.manager.library.catalog('a')['clips'][0]['id'], 'curated:laugh')


if __name__ == '__main__':
    unittest.main()
