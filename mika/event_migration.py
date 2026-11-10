"""Read-only conversion of legacy animation triggers into unified event data."""
from copy import deepcopy
import hashlib
from mika.reaction_config import phrase_key


def event_definition(identifier, event='custom', **values):
    return {'id': identifier, 'event': event, 'name': '', 'enabled': True,
            'text': {'cs': [], 'en': []}, 'animations': [], 'selection': 'random',
            'phrases': {'cs': [], 'en': []}, 'timing': 'together', 'cooldown': 0,
            'clickParts': [], **values}


def migrate_events(defaults, values, uploaded=()):
    """Never alter stored data; saving the converted array commits the new source of truth."""
    saved = values.get('eventReactions')
    if saved == [] and values.get('eventSchemaVersion') in (2, 3, 4, 5, 6, 7, 8, 9) or saved and all('animations' in item for item in saved):
        result = deepcopy(saved)
        version = values.get('eventSchemaVersion', 2)
        for kind, introduced in [('memory-save', 3), ('memory-forget', 4), ('actions-stop', 5),
                                 ('reminder-created', 6), ('reminder-cancelled', 7), ('reminder-fired', 8)]:
            if not result or version >= introduced or any(item['event'] == kind for item in result) or len(result) >= 200:
                continue
            memory = next((deepcopy(item) for item in defaults['eventReactions'] if item['event'] == kind), None)
            if not memory:
                continue
            if kind == 'memory-save':
                memory['phrases'] = {**memory['phrases'], **deepcopy(values.get('memoryCommandsByLanguage', {}))}
            occupied = {(code, phrase_key(phrase)) for item in result for code in ('cs', 'en') for phrase in item['phrases'][code]}
            memory['phrases'] = {code: [p for p in phrases if (code, phrase_key(p)) not in occupied] for code, phrases in memory['phrases'].items()}
            while any(item['id'] == memory['id'] for item in result):
                memory['id'] = kind + '-' + hashlib.sha256((memory['id'] + '-new').encode()).hexdigest()[:20]
            result.append(memory)
        if version < 9:
            for kind in ('reminder-created', 'reminder-cancelled'):
                current = next((item for item in result if item['event'] == kind), None)
                default = next((item for item in defaults['eventReactions'] if item['event'] == kind), None)
                if current and default:
                    occupied = {(code, phrase_key(phrase)) for item in result if item is not current
                                for code in ('cs', 'en') for phrase in item['phrases'][code]}
                    for language in ('cs', 'en'):
                        if not current['phrases'][language]:
                            current['phrases'][language] = [phrase for phrase in default['phrases'][language]
                                                            if (language, phrase_key(phrase)) not in occupied]
        return result
    legacy_keys = {'systemAnimationRules', 'avatarAutoGestures', 'wakePhrase', 'stopPhrase', 'musicStartPhrase', 'musicStopPhrase',
                   'musicDanceStartPhrase', 'musicDanceStopPhrase', 'languageProfiles', 'memoryCommandsByLanguage'}
    if saved is None and not legacy_keys.intersection(values) and not any(
            rule.get('events') or rule.get('commands') or any(rule.get('commandsByLanguage', {}).values())
            or rule.get('idleEnabled') or rule.get('danceEnabled') or rule.get('clickEnabled')
            for item in uploaded for rule in [item.get('rules', {})]):
        return deepcopy(defaults['eventReactions'])
    result = deepcopy(defaults['eventReactions'])
    by_event = {item['event']: item for item in result if item['event'] != 'custom'}
    if 'memory-save' in by_event:
        by_event['memory-save']['phrases'].update(deepcopy(values.get('memoryCommandsByLanguage', {})))
    if saved == []:
        for item in result:
            item['text'] = {'cs': [], 'en': []}
    old = saved if saved is not None else []
    old_by_event = {item['event']: item for item in old if not item.get('target')}
    for item in result:
        previous = old_by_event.get(item['event'])
        if saved is not None and previous is None and item['event'] in {'wake', 'stop', 'music-start', 'music-stop', 'dance-start', 'dance-stop'}:
            item['text'] = {'cs': [], 'en': []}
        if previous:
            for field in ('text', 'timing', 'cooldown', 'enabled'):
                item[field] = deepcopy(previous[field])
            if previous['animation'] != 'inherit':
                item['animations'] = [] if previous['animation'] == 'none' else [previous['animation']]
    rules = {}
    for kind, default in defaults['systemAnimationRules'].items():
        stored = values.get('systemAnimationRules', {}).get(kind, {})
        rule = {**default, **stored}
        commands = {**default.get('commandsByLanguage', {}), **stored.get('commandsByLanguage', {})}
        if 'commands' in stored and 'cs' not in stored.get('commandsByLanguage', {}):
            commands['cs'] = stored['commands']
        rule['commandsByLanguage'] = commands
        if kind in {'think', 'explain'} and not values.get('avatarAutoGestures', defaults['avatarAutoGestures']) and 'events' not in stored:
            rule['events'] = []
        rules[kind] = rule
    animations = [('system-' + kind, rule.get('name', kind), rule) for kind, rule in rules.items()]
    animations += [(item['id'], item['name'], item.get('rules', {})) for item in uploaded]
    # Rebuild event pools from the user's effective assignments, never from a second runtime trigger path.
    for key in ('wake', 'stop', 'question-end', 'thinking', 'speaking', 'idle', 'music-start', 'music-stop', 'music-dance'):
        previous = old_by_event.get(key)
        if previous and previous['animation'] != 'inherit':
            continue
        if key not in by_event:
            continue
        by_event[key]['animations'] = [identifier for identifier, _, rule in animations
            if (rule.get('idleEnabled') if key == 'idle' else rule.get('danceEnabled') if key == 'music-dance' else key in rule.get('events', []))]
    groups = {}
    for identifier, name, rule in animations:
        commands = {'cs': rule.get('commands', []), 'en': [], **rule.get('commandsByLanguage', {})}
        for language in ('cs', 'en'):
            for phrase in commands[language]:
                key = (language, phrase_key(phrase))
                if key not in groups:
                    digest = hashlib.sha256((language + ':' + phrase.casefold()).encode()).hexdigest()[:20]
                    previous = next((item for item in old if item['event'] == 'animation-command' and item.get('target') == identifier), old_by_event.get('animation-command'))
                    default_command = next((item for item in defaults['eventReactions'] if item['event'] == 'custom' and identifier in item['animations']), None)
                    groups[key] = event_definition('command-' + digest, name=phrase,
                        text=deepcopy(previous['text'] if previous else default_command['text'] if saved is None and default_command else {'cs': [], 'en': []}),
                        timing=previous['timing'] if previous else 'together', cooldown=previous['cooldown'] if previous else 5,
                        enabled=previous['enabled'] if previous else True)
                    groups[key]['phrases'][language] = [phrase]
                if identifier not in groups[key]['animations']:
                    groups[key]['animations'].append(identifier)
        if rule.get('clickEnabled') and rule.get('clickParts'):
            result.append(event_definition('click-' + identifier.lower(), name=name, animations=[identifier], clickParts=deepcopy(rule['clickParts'])))
    combined = []
    names = {identifier: name for identifier, name, _ in animations}
    for item in groups.values():
        same = next((other for other in combined if all(other[key] == item[key] for key in ('animations', 'text', 'timing', 'cooldown', 'enabled'))
                     and all(len(other['phrases'][code]) + len(item['phrases'][code]) <= 10 for code in ('cs', 'en'))), None)
        if same:
            for code in ('cs', 'en'):
                same['phrases'][code].extend(item['phrases'][code])
        else:
            if len(item['animations']) == 1:
                item['name'] = names[item['animations'][0]]
            combined.append(item)
    result = [item for item in result if item['event'] != 'custom'] + combined + [item for item in result if item['event'] == 'custom' and item['id'].startswith('click-')]
    # Language-specific legacy profiles take priority over the old active-language fields.
    profiles = values.get('languageProfiles', {})
    language = values.get('communicationLanguage', defaults['communicationLanguage'])
    fields = {'wake': 'wakePhrase', 'stop': 'stopPhrase', 'music-start': 'musicStartPhrase',
              'music-stop': 'musicStopPhrase', 'dance-start': 'musicDanceStartPhrase', 'dance-stop': 'musicDanceStopPhrase'}
    for event, field in fields.items():
        if event not in by_event:
            continue
        for code in ('cs', 'en'):
            source = profiles.get(code, {})
            value = source.get(field, values.get(field) if code == language else None)
            if value is not None:
                by_event[event]['phrases'][code] = [line.strip() for line in value.splitlines() if line.strip()]
    occupied = {(code, phrase_key(phrase)) for item in result if item['event'] != 'custom'
                for code in ('cs', 'en') for phrase in item['phrases'][code]}
    for item in result:
        if item['event'] != 'custom':
            continue
        for code in ('cs', 'en'):
            kept = []
            for phrase in item['phrases'][code]:
                key = (code, phrase_key(phrase))
                if key not in occupied:
                    kept.append(phrase)
                    occupied.add(key)
            item['phrases'][code] = kept
    # Keep authored responses whose old target was deleted or whose shared command
    # could not retain a distinct response. They remain editable, without a second trigger.
    for previous in old:
        if previous['event'] != 'animation-command':
            continue
        target = previous.get('target', '')
        represented = any(item['text'] == previous['text'] and item['timing'] == previous['timing']
                          and item['cooldown'] == previous['cooldown'] and item['enabled'] == previous['enabled']
                          and (not target or target in item['animations']) for item in result)
        if not represented:
            identifier = 'legacy-' + hashlib.sha256(previous['id'].encode()).hexdigest()[:20]
            result.append(event_definition(identifier, name=names.get(target, target or previous['id']),
                          animations=[target] if target else [], text=deepcopy(previous['text']),
                          timing=previous['timing'], cooldown=previous['cooldown'], enabled=previous['enabled']))
    return result
