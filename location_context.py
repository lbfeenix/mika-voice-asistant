"""Validate per-request location; never write browser coordinates to disk."""
import math


def validate_location(value):
    if value is None:
        return None
    if not isinstance(value, dict) or value.get('mode') not in ('static', 'browser'):
        raise ValueError('Neplatný režim polohy.')
    result = {'mode': value['mode']}
    timezone = value.get('timezone', '')
    if not isinstance(timezone, str) or len(timezone) > 100 or any(ord(c) < 32 for c in timezone):
        raise ValueError('Neplatné časové pásmo.')
    if timezone:
        result['timezone'] = timezone
    if value['mode'] == 'static':
        text = value.get('text', '')
        if not isinstance(text, str) or len(text) > 300 or any(ord(c) < 32 for c in text):
            raise ValueError('Výchozí místo může mít nejvýše 300 znaků.')
        if not text.strip():
            return None
        result['text'] = text.strip()
    else:
        for name, limit in [('latitude', 90), ('longitude', 180)]:
            number = value.get(name)
            if isinstance(number, bool) or not isinstance(number, (int, float)) or not math.isfinite(number) or abs(number) > limit:
                raise ValueError('Neplatné souřadnice prohlížeče.')
            result[name] = round(number, 5)
        accuracy = value.get('accuracy')
        if accuracy is not None:
            if isinstance(accuracy, bool) or not isinstance(accuracy, (int, float)) or not math.isfinite(accuracy) or not 0 <= accuracy <= 20000000:
                raise ValueError('Neplatná přesnost polohy.')
            result['accuracy'] = round(accuracy)
    return result
