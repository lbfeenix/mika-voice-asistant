"""Distribution defaults and user overrides must remain independent."""
import json
from pathlib import Path
import tempfile
import unittest

from config_defaults import load_defaults
from storage import Store, StorageError
from animation_library import AnimationLibrary


class DistributionDefaults(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.path = self.root / 'config.defaults.json'
        self.document = load_defaults()
        self.write()

    def write(self):
        self.path.write_text(json.dumps(self.document), encoding='utf-8')

    def store(self):
        return Store(self.root / 'user', defaults_path=self.path)

    def test_changed_defaults_apply_after_restart_without_materializing(self):
        store = self.store()
        store.patch_settings({'webSearch': False, 'musicTempoHold': 0, 'assistantName': '',
                              'languageProfiles': {'en': {'wakePhrase': 'Welcome'}}})
        original = store.config_path.read_bytes()
        self.document['settings'].update(webSearch=True, musicTempoHold=20, assistantName='Example', listenTimeout='90')
        self.document['settings']['languageProfiles']['en']['stopPhrase'] = 'Bye'
        self.write()
        reloaded = self.store()
        values = reloaded.effective_settings()
        self.assertEqual(values['listenTimeout'], '90')
        self.assertEqual(values['languageProfiles']['en']['wakePhrase'], 'Welcome')
        self.assertEqual(values['languageProfiles']['en']['stopPhrase'], 'Bye')
        self.assertIs(values['webSearch'], False)
        self.assertEqual(values['musicTempoHold'], 0)
        self.assertEqual(values['assistantName'], '')
        self.assertEqual(reloaded.config_path.read_bytes(), original)
        values['languageProfiles']['en']['stopPhrase'] = 'Mutated'
        self.assertEqual(reloaded.effective_settings()['languageProfiles']['en']['stopPhrase'], 'Bye')

    def test_music_command_phrases_persist_and_can_be_disabled(self):
        store = self.store()
        phrases = {'musicStartPhrase': 'analyze music', 'musicStopPhrase': 'stop music',
                   'musicDanceStartPhrase': 'dance to music', 'musicDanceStopPhrase': ''}
        store.patch_settings(phrases)
        restored = self.store().effective_settings()
        for key, value in phrases.items():
            self.assertEqual(restored[key], value)
            for invalid in (True, 123, 'x' * 81):
                with self.subTest(key=key, invalid=invalid), self.assertRaises(ValueError):
                    store.patch_settings({key: invalid})

    def test_missing_invalid_and_incomplete_defaults_fail_without_writing(self):
        store = self.store()
        original = store.config_path.read_bytes()
        for section, key, value in [('settings', 'speechSpeed', '99'), ('settings', 'webSearch', None),
                                    ('device', 'browserLocation', 'true'), ('server', 'port', 0),
                                    ('animationRules', 'cooldown', -1), ('homeAssistant', 'token', 'secret')]:
            with self.subTest(section=section, key=key):
                self.document = load_defaults()
                self.document[section][key] = value
                self.write()
                with self.assertRaises(StorageError):
                    self.store()
                self.assertEqual(store.config_path.read_bytes(), original)
        self.document = load_defaults()
        del self.document['settings']['webSearch']
        self.write()
        with self.assertRaises(StorageError):
            self.store()
        self.path.write_text('{broken', encoding='utf-8')
        with self.assertRaises(StorageError):
            self.store()
        self.path.unlink()
        with self.assertRaises(StorageError):
            self.store()

    def test_public_settings_separate_defaults_from_overrides_and_credentials(self):
        store = self.store()
        public = store.public_settings()
        self.assertEqual(public['values'], {})
        self.assertEqual(public['defaults'], self.document['settings'])
        self.assertEqual(public['deviceDefaults'], self.document['device'])
        self.assertNotIn('homeAssistant', public)
        self.assertEqual(store.settings()['values'], {})

    def test_uploaded_animation_inherits_distribution_rules(self):
        self.document['animationRules']['cooldown'] = 77
        self.write()
        store = self.store()
        with store.connection() as db:
            db.execute('INSERT INTO avatar_animations VALUES (?,?,?,?,?,?,?)',
                       ('a'*32, 'Example', 'unused.vrma', 10, 'checksum', json.dumps({'duration': 1, 'rules': {'events': []}}), '2026-01-01'))
        item = AnimationLibrary(store).catalog()['items'][0]
        self.assertEqual(item['rules']['cooldown'], 77)
        self.assertEqual(item['rules']['events'], [])

    def test_recognition_tuning_reaches_browser_after_restart(self):
        self.document['speechRecognition']['preRollMs'] = 900
        self.document['speechRecognition']['microphone']['listener']['autoGainControl'] = True
        self.write()
        public = self.store().public_settings()
        self.assertEqual(public['speechRecognition']['preRollMs'], 900)
        self.assertTrue(public['speechRecognition']['microphone']['listener']['autoGainControl'])
        self.assertNotIn('speechRecognition', public['values'])

    def test_shared_recognition_overrides_are_sparse_merged_and_validated(self):
        store = self.store()
        store.patch_settings({'speechRecognition': {'preRollMs': 900,
                              'microphone': {'listener': {'noiseSuppression': False}}}})
        store.patch_settings({'speechRecognition': {'startMs': 600,
                              'qualityLevels': {'strict': {'wordNoSpeech': .4}}}})
        restarted = self.store()
        options = restarted.recognition_settings()
        self.assertEqual(options['startMs'], 600)
        self.assertFalse(options['microphone']['listener']['noiseSuppression'])
        self.assertTrue(options['microphone']['listener']['echoCancellation'])
        self.assertEqual(options['qualityLevels']['strict']['wordNoSpeech'], .4)
        self.assertEqual(options['qualityLevels']['normal'], self.document['speechRecognition']['qualityLevels']['normal'])
        self.assertNotIn('beamSize', restarted.settings()['values']['speechRecognition'])
        self.document['speechRecognition']['beamSize'] = 3
        self.write()
        self.assertEqual(self.store().recognition_settings()['beamSize'], 3)
        original = restarted.config_path.read_bytes()
        for patch in ({'preRollMs': 100}, {'beamSize': 2.5}, {'automaticVad': 'false'},
                      {'microphone': {'listener': {'unknown': False}}},
                      {'qualityLevels': {'strict': {'logprob': 1}}}):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                restarted.patch_settings({'speechRecognition': patch})
            self.assertEqual(restarted.config_path.read_bytes(), original)
        self.assertEqual(restarted.public_settings()['speechRecognition'], options)

    def test_invalid_recognition_tuning_fails_before_storage_changes(self):
        store = self.store()
        original = store.config_path.read_bytes()
        for key, value in [('beamSize', True), ('beamSize', 1.5), ('temperature', float('nan')),
                           ('vadThreshold', 1.1), ('startMs', 0), ('preRollMs', 100),
                           ('continuationMs', -1), ('automaticVad', 'true'),
                           ('microphone', {}), ('qualityLevels', {}), ('unknown', 1)]:
            with self.subTest(key=key, value=value):
                self.document = load_defaults()
                self.document['speechRecognition'][key] = value
                self.write()
                with self.assertRaises(StorageError):
                    self.store()
                self.assertEqual(store.config_path.read_bytes(), original)
        self.document = load_defaults()
        self.document['speechRecognition']['qualityLevels']['strict']['logprob'] = 1
        self.write()
        with self.assertRaises(StorageError):
            self.store()
