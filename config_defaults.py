"""Distribution defaults, kept separate from saved user preferences."""
from copy import deepcopy
import json
from pathlib import Path

DEFAULTS_PATH = Path(__file__).resolve().parent / 'config.defaults.json'


def load_defaults(path=None):
    source = Path(path) if path is not None else DEFAULTS_PATH
    try:
        document = json.loads(source.read_text(encoding='utf-8'))
        if type(document['version']) is not int or document['version'] != 1:
            raise ValueError('Unsupported defaults version.')
        for section in ('settings', 'device', 'server', 'homeAssistant', 'animationRules'):
            if not isinstance(document[section], dict):
                raise ValueError('Invalid section: ' + section)
        port = document['server']['port']
        if type(port) is not int or not 1 <= port <= 65535:
            raise ValueError('Invalid server port.')
        device = document['device']
        if (set(device) != {'microphone', 'browserLocation', 'musicSource', 'musicOutput'}
                or type(device['browserLocation']) is not bool
                or any(not isinstance(device[key], str) for key in ('microphone', 'musicSource', 'musicOutput'))
                or device['musicSource'] not in ('microphone', 'shared', 'windows-loopback')):
            raise ValueError('Invalid device defaults.')
        home = document['homeAssistant']
        if (set(home) != {'url', 'token', 'enabled'} or not isinstance(home['url'], str)
                or home['token'] != '' or type(home['enabled']) is not bool):
            raise ValueError('Invalid Home Assistant defaults. Keep credentials in protected user storage.')
        return document
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise ValueError(f'Could not load distribution defaults from {source}: {error}') from error


def merge_defaults(defaults, overrides):
    """Merge objects recursively; false, zero, empty text and arrays are explicit values."""
    result = deepcopy(defaults)
    for key, value in overrides.items():
        if isinstance(value, dict) and isinstance(result.get(key), dict):
            result[key] = merge_defaults(result[key], value)
        else:
            result[key] = deepcopy(value)
    return result
