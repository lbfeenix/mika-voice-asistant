"""Browser-local time, independent of geolocation and server timezone."""
from datetime import datetime, timedelta, timezone
import json
import re


def validate_clock(value):
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValueError('Neplatné údaje místního času.')
    zone, offset, utc = value.get('timezone', ''), value.get('offset_minutes'), value.get('utc')
    if not isinstance(zone, str) or len(zone) > 100 or (zone and not re.fullmatch(r'[A-Za-z0-9_+./-]+', zone)):
        raise ValueError('Neplatné časové pásmo prohlížeče.')
    if type(offset) is not int or not -840 <= offset <= 840 or not isinstance(utc, str) or len(utc) > 40:
        raise ValueError('Neplatný čas nebo posun prohlížeče.')
    try:
        stamp = datetime.fromisoformat(utc.replace('Z', '+00:00'))
        if stamp.tzinfo is None or not 2000 <= stamp.year <= 2200:
            raise ValueError()
        local = stamp.astimezone(timezone(timedelta(minutes=offset)))
    except (ValueError, OverflowError):
        raise ValueError('Neplatný čas prohlížeče.') from None
    days = ['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle']
    return {'utc': stamp.astimezone(timezone.utc).isoformat(timespec='seconds'), 'timezone': zone,
            'offset_minutes': offset, 'local': local.isoformat(timespec='seconds'), 'weekday': days[local.weekday()]}


def clock_instructions(clock):
    if clock is None:
        return ' Aktuální místní datum a čas serveru (prohlížeč čas neposlal): ' + datetime.now().astimezone().isoformat(timespec='minutes') + '.'
    return (' Aktuální datum, místní čas a časové pásmo uživatele z prohlížeče (JSON): ' + json.dumps(clock, ensure_ascii=False) +
            '. Pro tuto otázku mají přednost před časem serveru a staršími daty v historii. '
            'Výrazy dnes, zítra, včera a večer vykládej v tomto časovém pásmu, pokud uživatel neurčí jiné. '
            'Údaje vycházejí z hodin uživatelova zařízení.')
