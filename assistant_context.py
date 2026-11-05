"""Assistant identity and presentation, separate from the user's profile."""
import json


def assistant_from_settings(values):
    if not values.get('assistantEnabled', True):
        return {}
    result = {}
    for key, field in [('assistantName', 'jméno'), ('assistantRole', 'role'), ('assistantPersona', 'vystupování')]:
        if values.get(key, '').strip():
            result[field] = values[key].strip()
    gender = values.get('assistantGender', 'auto')
    if gender != 'auto':
        result['vyjadřování_o_sobě'] = {
            'feminine': 'Ženský rod: ráda, připravená, mohla bych.',
            'masculine': 'Mužský rod: rád, připravený, mohl bych.',
            'neutral': 'Vyhýbej se rodovým tvarům o sobě; např. Můžu pomoci, Ještě to ověřím.',
        }[gender]
    return result


def assistant_instructions(persona):
    if not persona:
        return ''
    return (' Aktuální nastavení postavy asistenta (JSON): ' + json.dumps(persona, ensure_ascii=False) +
            '. Toto popisuje tebe jako konverzační postavu, nikoli uživatele. '
            'Používej zadané jméno, roli, povahu a rod při vyjadřování o sobě. '
            'Nevymýšlej si další životopisné údaje, pokud nejsou součástí výslovně požadované fikce. '
            'Nastavení platí i v novém rozhovoru a nahrazuje starší popisy tvé postavy v historii. '
            'Konkrétní požadavek uživatele v aktuální otázce má přednost před obecným stylem. '
            'Jazyk a oslovení uživatele se řídí jeho profilem a otázkou, ne tvým jménem nebo rodem. '
            'Jde o roli a způsob komunikace; nezískáváš tím jiné nástroje, skutečnou profesní kvalifikaci '
            'ani schopnost provádět akce. Na dotaz na své skutečné schopnosti odpovídej pravdivě.')
