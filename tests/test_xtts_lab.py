"""Check lab data boundaries without downloading or loading the XTTS model."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave

from scripts.xtts_lab import ROOT, render_report, samples_from, settings, write_wav


class ListeningLab(unittest.TestCase):
    def test_bundled_sample_languages_and_default_path(self):
        self.assertEqual(settings()['samplesFile'], 'data/tts-listening-samples.cs.json')
        for language in ('cs', 'en'):
            library = samples_from(ROOT / f'data/tts-listening-samples.{language}.json')
            self.assertEqual(library['language'], language)
            self.assertTrue(library['samples'])

    def test_legacy_sample_path_preserves_existing_user_content(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'data').mkdir()
            legacy = root / 'data/tts-listening-samples.json'
            current = root / 'data/tts-listening-samples.cs.json'
            current.write_text(json.dumps({'language': 'cs', 'samples': []}), encoding='utf-8')
            with patch('scripts.xtts_lab.ROOT', root):
                self.assertEqual(samples_from(legacy), {'language': 'cs', 'samples': []})
                custom = {'language': 'en', 'samples': [{'id': 'custom', 'text': 'My sample.'}]}
                legacy.write_text(json.dumps(custom), encoding='utf-8')
                original = legacy.read_bytes()
                self.assertEqual(samples_from(legacy), custom)
                self.assertEqual(legacy.read_bytes(), original)
                with self.assertRaises(FileNotFoundError):
                    samples_from(root / 'data/custom.json')

    def test_partial_overrides_preserve_empty_lists_and_never_rewrite_config(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / '.local').mkdir()
            (root / 'config.defaults.json').write_bytes((ROOT / 'config.defaults.json').read_bytes())
            path = root / '.local/config.json'
            original = b'{"values":{"speechVoice":"keep-me"},"xttsLab":{"speakers":[],"piperVoices":[],"streaming":false}}'
            path.write_bytes(original)
            options = settings(root)
            self.assertEqual(options['speakers'], [])
            self.assertEqual(options['piperVoices'], [])
            self.assertIs(options['streaming'], False)
            self.assertEqual(options['speed'], 1)
            self.assertEqual(path.read_bytes(), original)

    def test_invalid_sample_filename_and_duplicate_ids_are_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / 'samples.json'
            for samples in ([{'id': '../escape', 'text': 'Hello.'}],
                            [{'id': 'same', 'text': 'Hello.'}] * 2):
                path.write_text(json.dumps({'language': 'en', 'samples': samples}), encoding='utf-8')
                with self.assertRaises(ValueError):
                    samples_from(path)

    def test_exported_wav_preserves_duration_and_rejects_invalid_output(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / 'test.wav'
            metrics = write_wav(path, [0.25, -0.25] * 12000, 24000)
            self.assertEqual(metrics['audio_seconds'], 1)
            with wave.open(str(path), 'rb') as audio:
                self.assertEqual(audio.getnframes(), 24000)
                self.assertEqual(audio.getframerate(), 24000)
                self.assertEqual(audio.getsampwidth(), 2)
                self.assertEqual(audio.getnchannels(), 1)
            for samples in ([], [float('nan')], [0] * 100):
                with self.assertRaises(ValueError):
                    write_wav(path, samples, 24000)

    def test_report_escapes_editable_text_and_uses_local_audio(self):
        report = {'samples': [{'id': 'test', 'text': '<script>alert(1)</script>'}],
                  'clips': [{'engine': 'XTTS-v2', 'voice': '<voice>', 'sample': 'test',
                             'file': 'local.wav', 'synthesis_seconds': .5, 'audio_seconds': 1,
                             'first_chunk_seconds': .1, 'rtf': .5}]}
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / 'index.html'
            render_report(report, path)
            document = path.read_text(encoding='utf-8')
            self.assertNotIn('<script>', document)
            self.assertIn('&lt;script&gt;', document)
            self.assertIn('src="local.wav"', document)
            self.assertNotIn('src="http', document)
            self.assertIn('first generated chunk', document)


if __name__ == '__main__':
    unittest.main()
