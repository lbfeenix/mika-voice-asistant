import tempfile
import unittest
from storage import Store, validated_settings
from assistant_context import assistant_from_settings, assistant_instructions


class AssistantPersona(unittest.TestCase):
    def test_identity_persists_separately_from_user(self):
        values={'profileName':'Anno','profileEnabled':False,'assistantEnabled':True,
                'assistantName':'Mika','assistantRole':'Virtuální společnice',
                'assistantGender':'feminine','assistantPersona':'Klidná a přímá.\nS jemným humorem.'}
        with tempfile.TemporaryDirectory() as directory:
            store=Store(directory);store.patch_settings(values)
            reopened=Store(directory)
            persona=assistant_from_settings(reopened.settings()['values'])
            self.assertEqual(persona['jméno'],'Mika')
            self.assertIn('Ženský rod',persona['vyjadřování_o_sobě'])
            self.assertNotIn('Anno',assistant_instructions(persona))
            self.assertIn('nikoli uživatele',assistant_instructions(persona))
            reopened.patch_settings({'assistantEnabled':False})
            self.assertEqual(assistant_from_settings(reopened.settings()['values']),{})
            self.assertEqual(reopened.settings()['values']['assistantName'],'Mika')
            reopened.patch_settings({'assistantEnabled':True,'assistantName':'','assistantGender':'neutral'})
            updated=assistant_from_settings(reopened.settings()['values'])
            self.assertNotIn('jméno',updated)
            self.assertIn('Vyhýbej se rodovým tvarům',updated['vyjadřování_o_sobě'])

    def test_empty_and_invalid(self):
        self.assertEqual(assistant_from_settings({}),{})
        self.assertEqual(assistant_instructions({}),'')
        for values in [{'assistantGender':'bad'},{'assistantName':'x'*81},{'assistantRole':'x'*301},
                       {'assistantPersona':'x'*2001},{'assistantName':'a\nb'},{'assistantEnabled':'true'}]:
            with self.subTest(values=values),self.assertRaises(ValueError):validated_settings(values)
