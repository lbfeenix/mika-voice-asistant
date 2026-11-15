"""Unified definitions, read-only legacy migration and trigger ownership."""
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest
import json
import threading
from unittest.mock import patch
from urllib.request import Request, urlopen
from mika import server
from mika.config_defaults import load_defaults
from mika.event_migration import migrate_events
from mika.reaction_config import validate_reactions
from mika.storage import Store
from mika.animation_library import AnimationLibrary
from tests.test_animation_library import glb, document


class EventReactions(unittest.TestCase):
    def test_saved_sound_assignment_survives_storage_and_can_be_cleared(self):
        output = Path(__file__).resolve().parents[1] / 'test-output'
        output.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as directory:
            event = deepcopy(load_defaults()['settings']['eventReactions'][0])
            event['vocalReaction'] = 'laughter'
            store = Store(directory)
            store.patch_settings({'eventReactions': [event]})
            self.assertEqual(Store(directory).resolved_events(), [event])
            event['vocalReaction'] = ''
            store.patch_settings({'eventReactions': [event]})
            self.assertEqual(Store(directory).resolved_events(), [event])

    def test_action_stop_upgrade_preserves_authored_events_and_empty_values(self):
        defaults = load_defaults()['settings']
        previous = [deepcopy(item) for item in defaults['eventReactions'] if item['event'] != 'actions-stop']
        previous[0]['text'] = {'cs': [], 'en': []}
        result = migrate_events(defaults, {'eventReactions': previous, 'eventSchemaVersion': 4})
        self.assertEqual(result[:-1], previous)
        self.assertEqual(result[-1]['event'], 'actions-stop')
        validate_reactions(result)
        self.assertEqual(migrate_events(defaults, {'eventReactions': [], 'eventSchemaVersion': 5}), [])
        self.assertEqual(migrate_events(defaults, {'eventReactions': previous, 'eventSchemaVersion': 5}), previous)

    def test_forget_event_is_added_to_version_three_without_changing_saved_events(self):
        defaults = load_defaults()['settings']
        previous = [deepcopy(item) for item in defaults['eventReactions'] if item['event'] != 'memory-forget']
        previous[0]['text'] = {'cs': [], 'en': []}
        previous[0]['animations'] = []
        result = migrate_events(defaults, {'eventReactions': previous, 'eventSchemaVersion': 3})
        self.assertEqual(result[:-1], previous)
        self.assertEqual(result[-1]['event'], 'memory-forget')
        validate_reactions(result)
        self.assertEqual(migrate_events(defaults, {'eventReactions': [], 'eventSchemaVersion': 4}), [])
    def test_memory_event_upgrade_preserves_old_phrases_and_explicit_empty_libraries(self):
        defaults = load_defaults()['settings']
        previous = [deepcopy(item) for item in defaults['eventReactions'] if item['event'] != 'memory-save']
        values = {'eventReactions': previous, 'eventSchemaVersion': 2,
                  'memoryCommandsByLanguage': {'cs': ['retain fact'], 'en': []}}
        result = migrate_events(defaults, values)
        self.assertEqual(result[:-1], previous)
        self.assertEqual(result[-1]['phrases'], {'cs': ['retain fact'], 'en': []})
        self.assertEqual(values['eventReactions'], previous)
        self.assertEqual(migrate_events(defaults, {'eventReactions': [], 'eventSchemaVersion': 2}), [])
        self.assertEqual(migrate_events(defaults, {**values, 'eventSchemaVersion': 3}), previous)
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            store.patch_settings({'eventReactions': result})
            self.assertEqual(store.settings()['values']['eventSchemaVersion'], defaults['eventSchemaVersion'])
            result[-1]['enabled'] = False
            result[-1]['text'] = {'cs': [], 'en': []}
            result[-1]['animations'] = []
            store.patch_settings({'eventReactions': result})
            self.assertEqual(Store(directory).resolved_events(), result)

    def test_legacy_empty_voice_library_preserves_commands_until_new_schema_is_saved(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            config = store.settings()
            config['values']['eventReactions'] = []
            store.config_path.write_text(json.dumps(config), encoding='utf-8')
            restored = Store(directory)
            items = restored.resolved_events()
            self.assertTrue(any(item['event'] == 'custom' and any(item['phrases'].values()) for item in items))
            self.assertTrue(all(not any(item['text'].values()) for item in items))
            self.assertEqual(restored.settings()['values']['eventReactions'], [])
            restored.patch_settings({'eventReactions': []})
            self.assertEqual(restored.settings()['values']['eventSchemaVersion'], load_defaults()['settings']['eventSchemaVersion'])
            self.assertEqual(Store(directory).resolved_events(), [])

    def test_large_authored_library_can_be_saved_over_http(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            items = deepcopy(store.defaults['settings']['eventReactions'])
            for item in items[:5]:
                item['text'] = {'cs': ['x' * 1000] * 20, 'en': ['y' * 1000] * 20}
            payload = json.dumps({'values': {'eventReactions': items}}).encode()
            self.assertGreater(len(payload), 160000)
            with patch.object(server, 'DATA', store):
                http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
                threading.Thread(target=http.serve_forever, daemon=True).start()
                try:
                    request = Request(f'http://127.0.0.1:{http.server_port}/api/settings', data=payload,
                                      headers={'Content-Type': 'application/json', 'X-Local-Token': server.APP_TOKEN})
                    with urlopen(request, timeout=10) as response:
                        self.assertEqual(response.status, 200)
                    self.assertEqual(store.resolved_events(), items)
                finally:
                    http.shutdown()
                    http.server_close()

    def test_defaults_and_explicit_empty_values_survive_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            original = store.config_path.read_bytes()
            items = store.public_settings()['eventDefinitions']
            validate_reactions(items)
            self.assertEqual(store.config_path.read_bytes(), original)
            self.assertNotIn('eventReactions', store.settings()['values'])
            items[0]['text']['cs'] = []
            items[0]['animations'] = []
            store.patch_settings({'eventReactions': items})
            self.assertEqual(Store(directory).effective_settings()['eventReactions'], items)
            store.patch_settings({'eventReactions': []})
            self.assertEqual(Store(directory).public_settings()['eventDefinitions'], [])

    def test_migration_preserves_overrides_and_uploaded_triggers_without_writing(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            rule = deepcopy(store.defaults['settings']['systemAnimationRules']['bow'])
            rule.update(events=['music-start'], commandsByLanguage={'cs': ['custom bow'], 'en': []}, clickEnabled=True, clickParts=['head'])
            legacy = [{'id': 'greeting', 'event': 'wake', 'target': '', 'enabled': True,
                       'text': {'cs': ['My greeting'], 'en': []}, 'animation': 'none', 'timing': 'before', 'cooldown': 9}]
            store.patch_settings({'systemAnimationRules': {'bow': rule}, 'eventReactions': legacy,
                                  'languageProfiles': {'en': {'wakePhrase': 'Welcome'}}})
            library = AnimationLibrary(store)
            identifier = library.upload('test.vrma', glb(document()))
            library.update({'id': identifier, 'name': 'Uploaded', **store.defaults['animationRules'],
                            'events': ['music-stop'], 'commandsByLanguage': {'cs': [], 'en': ['custom upload']}})
            original = store.config_path.read_bytes()
            items = store.resolved_events()
            validate_reactions(items)
            self.assertEqual(next(item for item in items if item['event'] == 'wake')['animations'], [])
            self.assertEqual(next(item for item in items if item['event'] == 'wake')['text']['cs'], ['My greeting'])
            self.assertEqual(next(item for item in items if item['event'] == 'wake')['phrases']['en'], ['Welcome'])
            self.assertIn(identifier, next(item for item in items if item['event'] == 'music-stop')['animations'])
            self.assertTrue(any(item['clickParts'] == ['head'] for item in items))
            self.assertTrue(any('custom upload' in item['phrases']['en'] for item in items))
            self.assertEqual(store.config_path.read_bytes(), original)
            store.patch_settings({'eventReactions': items})
            rule['events'] = ['speaking']
            store.patch_settings({'systemAnimationRules': {'bow': rule}})
            self.assertEqual(store.resolved_events(), items, 'Legacy animation triggers cannot change committed event definitions')

    def test_duplicate_functions_phrases_and_invalid_fields_are_rejected(self):
        items = load_defaults()['settings']['eventReactions']
        for patch in ({'cooldown': True}, {'cooldown': 3601}, {'event': []}, {'enabled': 1},
                      {'animations': ['../file']}, {'name': 'Editable system name'}, {'text': {'cs': ['a\nb'], 'en': []}}):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                validate_reactions([{**deepcopy(items[0]), **patch}])
        with self.assertRaises(ValueError):
            validate_reactions([items[0], {**items[0], 'id': 'duplicate'}])
        custom = deepcopy(next(item for item in items if item['event'] == 'custom'))
        other = deepcopy(custom);other['id'] = 'other'
        with self.assertRaises(ValueError):
            validate_reactions([custom, other])
        other['phrases'] = {'cs': [], 'en': []}
        validate_reactions([custom, other])


if __name__ == '__main__':
    unittest.main()
