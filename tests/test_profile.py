import tempfile
import unittest
from storage import Store, validated_settings
from profile_context import profile_from_settings, profile_instructions


class BasicProfile(unittest.TestCase):
    def test_preferences_persist_and_clear(self):
        values={'profileEnabled':True,'profileName':'Anno','profileLanguage':'čeština',
                'profileAddress':'informal','profileResponseLength':'brief','profileGender':'masculine',
                'profileAbout':'Baví mě 3D tisk.\nUčím se programovat.',
                'profileInstructions':'Používej krátké odstavce.\nVysvětluj pojmy.'}
        with tempfile.TemporaryDirectory() as directory:
            store=Store(directory);store.patch_settings(values)
            reopened=Store(directory)
            profile=profile_from_settings(reopened.settings()['values'])
            self.assertEqual(profile['oslovení'],'Anno')
            self.assertEqual(profile['oslovování'],'tykání')
            self.assertIn('máš rád',profile['rod_uživatele'])
            self.assertIn('Nezaměňuj ho s rodem',profile_instructions(profile))
            self.assertEqual(profile['délka_odpovědí'],'stručně, vhodné pro poslech')
            self.assertIn('3D tisk',profile['o_uživateli'])
            self.assertIn('Anno',profile_instructions(profile))
            reopened.patch_settings({'profileName':''})
            self.assertNotIn('oslovení',profile_from_settings(reopened.settings()['values']))
            reopened.patch_settings({'profileEnabled':False})
            self.assertEqual(profile_from_settings(reopened.settings()['values']),{})
            self.assertEqual(reopened.settings()['values']['profileAbout'],values['profileAbout'],'Disable must preserve editable fields')

    def test_empty_and_invalid_profile(self):
        self.assertEqual(profile_from_settings({}),{})
        self.assertEqual(profile_instructions({}),'')
        for values in [{'profileName':'x'*81},{'profileAbout':'x'*2001},{'profileInstructions':'x'*3001},
                       {'profileAddress':'unknown'},{'profileGender':'invalid'},{'profileResponseLength':True},{'profileEnabled':'yes'},
                       {'profileName':'name\nnew line'},{'profileInstructions':'bad\x00'}]:
            with self.subTest(values=values), self.assertRaises(ValueError):validated_settings(values)
