"""Exercise real subprocess lifecycle and routing without CUDA or model downloads."""
import io
import json
from pathlib import Path
import queue
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import wave

from speech import Speech
from storage import Store
from xtts_backend import MODEL_FILES, XttsBackend

ROOT = Path(__file__).resolve().parents[1]
FAKE_WORKER = '''import base64,io,json,os,sys,time,wave
from pathlib import Path
for line in sys.stdin:
    request=json.loads(line)
    assert os.environ['HF_HUB_OFFLINE']=='1'
    assert os.environ['TRANSFORMERS_OFFLINE']=='1'
    with (Path(__file__).parent/'requests.jsonl').open('a',encoding='utf-8') as log:
        log.write(json.dumps(request)+'\\n')
    result={'ok':True,'load_seconds':0}
    if request.get('text')=='block':
        time.sleep(60)
    if request.get('text')=='oom':
        result={'ok':False,'error':'CUDA out of memory.'}
    elif request['action']=='synthesize':
        output=io.BytesIO()
        with wave.open(output,'wb') as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(24000)
            audio.writeframes(b'\\x01\\x02'*2400)
        result['wav']=base64.b64encode(output.getvalue()).decode()
    print(json.dumps(result),flush=True)
'''


class XttsIntegration(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / 'data').mkdir()
        (self.root / 'data/xtts-voices.json').write_bytes((ROOT / 'data/xtts-voices.json').read_bytes())
        (self.root / 'data/xtts-model.json').write_bytes((ROOT / 'data/xtts-model.json').read_bytes())
        self.defaults = json.loads((ROOT / 'config.defaults.json').read_text(encoding='utf-8'))
        self.defaults['xtts'].update(pythonPath=sys.executable, modelDirectory='model', requestTimeoutSeconds=10)
        (self.root / 'config.defaults.json').write_text(json.dumps(self.defaults), encoding='utf-8')
        (self.root / 'xtts_worker.py').write_text(FAKE_WORKER, encoding='utf-8')
        (self.root / 'model').mkdir()
        for name in MODEL_FILES:
            (self.root / 'model' / name).touch()
        self.backend = XttsBackend(self.root)
        self.addCleanup(self.backend.close)
        self.speech = Speech(self.root / 'piper', xtts=self.backend)

    def test_catalog_is_lightweight_and_matches_all_installed_speakers(self):
        voices = self.backend.voices()
        source = json.loads((self.root / 'data/xtts-voices.json').read_text(encoding='utf-8'))
        self.assertEqual(len(voices), len(source['voices']) * len(source['languages']))
        self.assertEqual(sum(v['language'] == 'cs' for v in voices), len(source['voices']))
        self.assertTrue(all(v['installed'] for v in voices))
        self.assertIsNone(self.backend.process)
        for identifier in ('xtts:cs:../escape', 'xtts:cs:unknown', None):
            with self.assertRaises(ValueError):
                self.backend.prepare(identifier)
        self.assertIsNone(self.backend.process)

    def test_preload_synthesis_and_speaker_language_changes_reuse_one_process(self):
        self.speech.prepare('xtts:cs:ana-florence')
        pid = self.backend.process.pid
        data, metrics = self.speech.synthesize('Hello.', 'xtts:cs:ana-florence', speed=.85, lead_in_ms=250)
        self.assertEqual(self.backend.process.pid, pid)
        with wave.open(io.BytesIO(data), 'rb') as audio:
            self.assertEqual(audio.getframerate(), 24000)
            self.assertEqual(audio.getnframes(), 8400)
            self.assertEqual(audio.readframes(6000), b'\0\0' * 6000)
        self.assertEqual(metrics['audio_seconds'], .35)
        self.speech.synthesize('```example```', 'xtts:en:barbora-maclean', lead_in_ms=0)
        self.assertEqual(self.backend.process.pid, pid)
        requests = [json.loads(line) for line in (self.root / 'requests.jsonl').read_text().splitlines()]
        self.assertEqual(requests[-1]['language'], 'en')
        self.assertEqual(requests[-1]['speaker'], 'Barbora MacLean')
        self.assertEqual(requests[-1]['text'], 'The code sample is in the text.')
        self.assertEqual(requests[2]['speed'], .85)

    def test_switching_to_piper_releases_the_xtts_process(self):
        self.speech.prepare('xtts:cs:ana-florence')
        process = self.backend.process
        self.speech.directory.mkdir()
        for suffix in ('.onnx', '.onnx.json'):
            (self.speech.directory / ('cs_CZ-jirka-medium' + suffix)).touch()
        with patch('piper.PiperVoice.load'):
            self.speech.prepare('cs_CZ-jirka-medium')
        self.assertIsNone(self.backend.process)
        self.assertIsNotNone(process.poll())

    def test_timeout_terminates_only_its_worker_and_allows_retry(self):
        self.speech.prepare('xtts:cs:ana-florence')
        process = self.backend.process
        with patch.object(self.backend.responses, 'get', side_effect=queue.Empty):
            with self.assertRaisesRegex(ValueError, 'timed out'):
                self.speech.prepare('xtts:cs:ana-florence')
        self.assertIsNone(self.backend.process)
        self.assertIsNotNone(process.poll())
        self.speech.prepare('xtts:cs:ana-florence')
        self.assertNotEqual(self.backend.process.pid, process.pid)

    def test_disabled_or_missing_installation_does_not_spawn_or_fall_back(self):
        (self.root / '.local').mkdir()
        path = self.root / '.local/config.json'
        original = '{"xtts":{"enabled":false}}'
        path.write_text(original)
        self.assertFalse(any(v['installed'] for v in self.backend.voices()))
        with self.assertRaisesRegex(ValueError, 'disabled'):
            self.speech.prepare('xtts:cs:ana-florence')
        self.assertEqual(path.read_text(), original)
        self.assertIsNone(self.backend.process)

    def test_app_shutdown_interrupts_an_active_worker_without_waiting_for_timeout(self):
        self.speech.prepare('xtts:cs:ana-florence')
        waiting = threading.Event()
        errors = []
        get = self.backend.responses.get

        def wait_for_response(**kwargs):
            waiting.set()
            return get(**kwargs)

        def synthesize():
            try:
                self.speech.synthesize('block', 'xtts:cs:ana-florence')
            except ValueError as error:
                errors.append(str(error))

        with patch.object(self.backend.responses, 'get', side_effect=wait_for_response):
            thread = threading.Thread(target=synthesize, daemon=True)
            thread.start()
            self.assertTrue(waiting.wait(timeout=3))
            deadline = time.monotonic() + 3
            while '"text": "block"' not in (self.root / 'requests.jsonl').read_text() and time.monotonic() < deadline:
                time.sleep(.01)
            self.assertIn('"text": "block"', (self.root / 'requests.jsonl').read_text())
            started = time.monotonic()
            self.backend.shutdown()
            thread.join(timeout=3)
            self.assertLess(time.monotonic() - started, 5)
        self.assertFalse(thread.is_alive())
        self.assertIsNone(self.backend.process)
        self.assertTrue(errors)

    def test_worker_errors_release_speech_lock_and_do_not_change_the_voice(self):
        with self.assertRaisesRegex(ValueError, 'CUDA out of memory'):
            self.speech.synthesize('oom', 'xtts:cs:ana-florence')
        data, _ = self.speech.synthesize('Hello.', 'xtts:cs:ana-florence')
        self.assertGreater(len(data), 44)
        self.assertEqual(self.speech.voice_id, 'xtts:cs:ana-florence')

    def test_xtts_voice_choice_persists_in_language_profile(self):
        store = Store(self.root / 'store')
        store.patch_settings({'speechVoice': 'xtts:cs:ana-florence',
                              'languageProfiles': {'cs': {'speechVoice': 'xtts:cs:ana-florence'}}})
        reloaded = Store(self.root / 'store').effective_settings()
        self.assertEqual(reloaded['speechVoice'], 'xtts:cs:ana-florence')
        self.assertEqual(reloaded['languageProfiles']['cs']['speechVoice'], 'xtts:cs:ana-florence')


if __name__ == '__main__':
    unittest.main()
