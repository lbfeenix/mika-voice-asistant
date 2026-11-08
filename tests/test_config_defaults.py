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
