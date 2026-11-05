"""Explicit, editable user preferences; distinct from inferred long-term memory."""
import json


def profile_from_settings(values):
    if not values.get('profileEnabled', True):
        return {}
    result = {}
    for key, field in [('profileName', 'oslovení'), ('profileLanguage', 'jazyk'),
                       ('profileAbout', 'o_uživateli'), ('profileInstructions', 'pokyny')]:
        if values.get(key, '').strip():
            result[field] = values[key].strip()
    if values.get('profileAddress', 'auto') != 'auto':
        result['oslovování'] = 'tykání' if values['profileAddress'] == 'informal' else 'vykání'
    if values.get('profileGender', 'auto') != 'auto':
        result['rod_uživatele'] = {
            'masculine': 'Mužský rod při oslovování uživatele: máš rád, byl jsi, chtěl bys.',
            'feminine': 'Ženský rod při oslovování uživatele: máš ráda, byla jsi, chtěla bys.',
            'neutral': 'Vyhýbej se rodovým tvarům při oslovování uživatele, například co tě baví, co potřebuješ.',
        }[values['profileGender']]
    if values.get('profileResponseLength', 'auto') != 'auto':
        result['délka_odpovědí'] = 'stručně, vhodné pro poslech' if values['profileResponseLength'] == 'brief' else 'podrobně'
    return result


def profile_instructions(profile):
    if not profile:
        return ''
    return (' Uživatelův aktuální profil a preference (JSON): ' + json.dumps(profile, ensure_ascii=False) +
            '. Použij je k přizpůsobení odpovědi. Oslovení používej přirozeně, ne v každé větě. '
            'Zadaný rod uživatele používej v přídavných jménech a slovesech, když mluvíš o uživateli. '
            'Nezaměňuj ho s rodem, ve kterém jako asistent mluvíš o sobě. '
            'Uvedený jazyk je výchozí jazyk odpovědí. Konkrétní požadavek v aktuální otázce má přednost '
            'před obecnými preferencemi profilu. Nové hodnoty profilu nahrazují starší preference v historii. '
            'Informace z profilu zmiňuj jen pokud souvisejí s otázkou. Profil sám nepřepisuj ani nerozšiřuj '
            'odhadnutými údaji. Profil neposkytuje žádné další nástroje ani oprávnění k provádění akcí.')
