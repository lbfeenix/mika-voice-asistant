import unittest,tempfile
from unittest.mock import Mock,patch
from storage import Store,validated_settings
from profile_context import profile_from_settings
from animation_library import AnimationLibrary
from tests.test_animation_library import glb,document
from tests.test_stt_quality import segment
from tests.test_backend import silence
import server
from speech import Speech,spoken_text

class Languages(unittest.TestCase):
 def test_settings_and_commands_survive_restart(self):
  with tempfile.TemporaryDirectory() as folder:
   values={'uiLanguage':'en','communicationLanguage':'cs','recognitionLanguage':'auto','languageProfiles':{'cs':{'assistantAddress':'Anno','wakePhrase':'Ahoj','stopPhrase':'Konec','speechVoice':'cs_CZ-kasandra-medium'},'en':{'assistantAddress':'Anna','wakePhrase':'Hello','stopPhrase':'Goodbye','speechVoice':'en_US-lessac-medium'}}}
   store=Store(folder);store.patch_settings(values)
   self.assertEqual(Store(folder).settings()['values'],values)
   library=AnimationLibrary(store);identifier=library.upload('wave.vrma',glb(document()))
   library.update({'id':identifier,'name':'Custom','description':'','idleEnabled':False,'events':[],'cooldown':0,'commands':['zamávej'],'commandsByLanguage':{'cs':['zamávej'],'en':['wave']}})
   self.assertEqual(AnimationLibrary(Store(folder)).catalog()['items'][0]['rules']['commandsByLanguage'],{'cs':['zamávej'],'en':['wave']})
  for values in ({'uiLanguage':'bad'},{'recognitionLanguage':'xx'},{'languageProfiles':{'fr':{}}},{'languageProfiles':{'en':{'assistantAddress':''}}},{'languageProfiles':{'en':{'wakePhrase':'a\nb'}}}):
   with self.subTest(values=values),self.assertRaises(ValueError):validated_settings(values)
 def test_language_controls_llm_even_without_profile(self):
  self.assertEqual(profile_from_settings({'profileEnabled':False,'communicationLanguage':'en'}),{'language':'English'})
  self.assertEqual(profile_from_settings({'communicationLanguage':'cs','profileLanguage':'English'})['language'],'Czech')
  self.assertEqual(profile_from_settings({'profileLanguage':'Deutsch'})['language'],'Deutsch')
 def test_recognition_language_forwarding(self):
  for language,expected in [('cs','cs'),('en','en'),('auto',None)]:
   model=Mock();model.transcribe.return_value=(iter([segment('Hello Mika')]),Mock(language='en',duration=1))
   with patch.object(server,'MODEL',model),patch.object(server,'MODEL_KEY',('turbo','cpu')),patch.object(server,'update') as update:
    server.JOB_LOCK.acquire();server.transcribe(silence(),'turbo','cpu',True,language=language)
    self.assertEqual(model.transcribe.call_args.kwargs['language'],expected)
    self.assertEqual(update.call_args.kwargs['result']['language'],'en')
 def test_speech_language_metadata_and_code_notice(self):
  voices=Speech('models/piper').voices()
  self.assertEqual(next(v for v in voices if v['id']=='en_US-lessac-medium')['language'],'en')
  self.assertIn('code sample',spoken_text('```python\nprint(1)\n```','en'))
  self.assertIn('Ukázka kódu',spoken_text('```python\nprint(1)\n```'))
