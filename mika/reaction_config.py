"""Validation for authored event reactions, independent of animation rules."""
import re
import unicodedata

EVENTS = {'actions-stop', 'wake', 'stop', 'question-end', 'thinking', 'speaking', 'idle', 'music-start', 'music-stop', 'dance-start', 'dance-stop', 'music-dance', 'memory-save', 'memory-forget', 'reminder-created', 'reminder-cancelled', 'reminder-fired', 'error', 'rejection', 'custom', 'animation-command'}


def phrase_key(phrase):
    normalized = ''.join(char for char in unicodedata.normalize('NFD', phrase.lower()) if not unicodedata.combining(char))
    return ' '.join(re.findall(r'[^\W_]+', normalized))


def validate_reactions(items):
    if not isinstance(items, list) or len(items) > 200:
        raise ValueError('eventReactions must be an array of at most 200 reactions.')
    if items and any(isinstance(item, dict) and 'animations' in item for item in items) and not all(isinstance(item, dict) and 'animations' in item for item in items):
        raise ValueError('Do not mix legacy reactions with unified event definitions.')
    identifiers, triggers = set(), set()
    for item in items:
        if isinstance(item, dict) and 'animations' in item:
            validate_event(item, identifiers, triggers)
            continue
        if not isinstance(item, dict) or set(item) != {'id', 'event', 'target', 'enabled', 'text', 'animation', 'timing', 'cooldown'}:
            raise ValueError('Invalid reaction fields.')
        identifier = item['id']
        if not isinstance(identifier, str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,79}', identifier) or identifier in identifiers:
            raise ValueError('Reaction IDs must be unique lowercase identifiers.')
        identifiers.add(identifier)
        for key in ('target', 'animation'):
            if not isinstance(item[key], str) or not re.fullmatch(r'[a-zA-Z0-9_-]{0,100}', item[key]):
                raise ValueError('Invalid reaction animation reference.')
        if (not isinstance(item['event'], str) or item['event'] not in EVENTS
                or type(item['enabled']) is not bool
                or not isinstance(item['timing'], str) or item['timing'] not in {'together', 'before'}
                or type(item['cooldown']) is not int or not 0 <= item['cooldown'] <= 3600):
            raise ValueError('Invalid reaction trigger, timing or repeat interval.')
        if item['event'] != 'animation-command' and item['target']:
            raise ValueError('Only animation commands can target a particular animation.')
        if item['event'] == 'animation-command' and item['animation'] != 'inherit':
            raise ValueError('Animation commands must keep their requested animation.')
        trigger = (item['event'], item['target'])
        if trigger in triggers:
            raise ValueError('Use only one reaction per event and target.')
        triggers.add(trigger)
        texts = item['text']
        if not isinstance(texts, dict) or set(texts) != {'cs', 'en'}:
            raise ValueError('Reaction texts must define cs and en variants.')
        for variants in texts.values():
            if (not isinstance(variants, list) or len(variants) > 20
                    or any(not isinstance(text, str) or len(text) > 1000
                           or any(ord(char) < 32 for char in text) for text in variants)):
                raise ValueError('Use at most 20 reaction texts per language, each up to 1000 characters without control characters.')



def validate_event(item, identifiers, triggers):
    """Validate the unified schema while retaining legacy readers for migration."""
    from mika.animation_interactions import CLICK_PARTS
    expected = {'id', 'event', 'name', 'enabled', 'text', 'animations', 'selection', 'phrases', 'timing', 'cooldown', 'clickParts'}
    if not expected <= set(item) or not set(item) <= expected | {'vocalReaction'}:
        raise ValueError('Invalid event definition fields.')
    sound = item.get('vocalReaction', '')
    if not isinstance(sound, str) or not re.fullmatch(r'[a-z0-9_-]{0,80}', sound):
        raise ValueError('Invalid saved vocal reaction type.')
    identifier = item['id']
    if not isinstance(identifier, str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,79}', identifier) or identifier in identifiers:
        raise ValueError('Event IDs must be unique lowercase identifiers.')
    identifiers.add(identifier)
    event = item['event']
    if not isinstance(event, str) or event not in EVENTS - {'animation-command'}:
        raise ValueError('Unknown system event.')
    if event != 'custom':
        if event in triggers:
            raise ValueError('Only one definition is allowed per system event.')
        triggers.add(event)
    if (not isinstance(item['name'], str) or len(item['name']) > 160
            or any(ord(char) < 32 for char in item['name'])
            or event == 'custom' and not item['name'].strip()
            or event != 'custom' and item['name']):
        raise ValueError('Only custom events have an editable, nonempty name.')
    if (type(item['enabled']) is not bool or item['selection'] not in ('random', 'sequence')
            or item['timing'] not in ('together', 'before')
            or type(item['cooldown']) is not int or not 0 <= item['cooldown'] <= 3600):
        raise ValueError('Invalid event playback settings.')
    animations = item['animations']
    if (not isinstance(animations, list) or len(animations) > 100
            or any(not isinstance(value, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}', value) for value in animations)
            or len(set(animations)) != len(animations)):
        raise ValueError('Use unique animation identifiers, up to 100 per event.')
    parts = item['clickParts']
    if event in ('memory-save', 'memory-forget') and parts:
        raise ValueError('Memory changes require explicit text and cannot be triggered by double-click.')
    if (not isinstance(parts, list) or any(not isinstance(part, str) or part not in CLICK_PARTS for part in parts)
            or len(set(parts)) != len(parts)):
        raise ValueError('Invalid event double-click areas.')
    for field, count, length in [('text', 40, 1000), ('phrases', 20, 80)]:
        texts = item[field]
        if not isinstance(texts, dict) or set(texts) != {'cs', 'en'}:
            raise ValueError('Event texts and phrases must define cs and en.')
        for language, variants in texts.items():
            if (not isinstance(variants, list) or len(variants) > count
                    or any(not isinstance(value, str) or not value.strip() or len(value) > length
                           or any(ord(char) < 32 for char in value) for value in variants)):
                raise ValueError('Invalid event text or trigger phrase.')
            if field == 'phrases':
                for phrase in variants:
                    normalized = phrase_key(phrase)
                    if not normalized:
                        raise ValueError('Event phrases must contain words.')
                    key = ('phrase', language, normalized)
                    if key in triggers:
                        raise ValueError('A trigger phrase is already assigned to another event.')
                    triggers.add(key)
