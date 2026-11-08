"""Distribution defaults, kept separate from saved user preferences."""
from copy import deepcopy
import json
import math
from pathlib import Path
from runtime_options import validate_runtime

DEFAULTS_PATH = Path(__file__).resolve().parent / 'config.defaults.json'


def validate_recognition(options, partial=False):
    """Reject invalid tuning before opening the microphone or loading a model."""
    numeric = {
        'preRollMs': (0, 3000), 'startMs': (10, 1000),
        'continuationMs': (10, 1000), 'minVoicedMs': (0, 3000),
        'outputCooldownMs': (0, 5000), 'beamSize': (1, 20),
        'temperature': (0, 1), 'vadThreshold': (0, 1),
        'vadMinSpeechMs': (0, 3000), 'vadSilenceMs': (0, 5000),
        'vadSpeechPadMs': (0, 3000),
    }
    flags = ('automaticVad', 'conditionOnPreviousText')
    expected = set(numeric) | set(flags) | {'microphone', 'qualityLevels'}
    if not isinstance(options, dict) or not set(options) <= expected or not partial and set(options) != expected:
        raise ValueError('Invalid speechRecognition options.')
    for key, (lower, upper) in numeric.items():
        if partial and key not in options:
            continue
        value = options[key]
        if (type(value) not in (int, float) or not math.isfinite(value)
                or not lower <= value <= upper or key == 'beamSize' and type(value) is not int):
            raise ValueError('Invalid speechRecognition value: ' + key)
    if {'preRollMs', 'startMs'} <= set(options) and options['preRollMs'] < options['startMs']:
        raise ValueError('speechRecognition.preRollMs must cover startMs.')
    if any(type(options[key]) is not bool for key in flags if key in options):
        raise ValueError('Invalid speechRecognition flag.')
    microphones = options.get('microphone', {})
    if (not isinstance(microphones, dict) or not set(microphones) <= {'manual', 'listener'}
            or not partial and set(microphones) != {'manual', 'listener'}):
        raise ValueError('Invalid speechRecognition microphone modes.')
    for mode in microphones.values():
        fields = {'echoCancellation', 'noiseSuppression', 'autoGainControl'}
        if (not isinstance(mode, dict) or not set(mode) <= fields or not partial and set(mode) != fields
                or any(type(value) is not bool for value in mode.values())):
            raise ValueError('Invalid speechRecognition microphone processing.')
    levels = options.get('qualityLevels', {})
    names = {'relaxed', 'normal', 'strict', 'very-strict'}
    if not isinstance(levels, dict) or not set(levels) <= names or not partial and set(levels) != names:
        raise ValueError('Invalid speechRecognition quality levels.')
    fields = {'wordNoSpeech': (0, 1), 'wordLogprob': (-10, 0),
              'noSpeech': (0, 1), 'logprob': (-10, 0), 'compressionRatio': (1, 10)}
    for level in levels.values():
        if not isinstance(level, dict) or not set(level) <= set(fields) or not partial and set(level) != set(fields):
            raise ValueError('Invalid speechRecognition quality thresholds.')
        for key, (lower, upper) in fields.items():
            if partial and key not in level:
                continue
            value = level[key]
            if type(value) not in (int, float) or not math.isfinite(value) or not lower <= value <= upper:
                raise ValueError('Invalid speechRecognition quality threshold: ' + key)


def load_defaults(path=None):
    source = Path(path) if path is not None else DEFAULTS_PATH
    try:
        document = json.loads(source.read_text(encoding='utf-8'))
        if type(document['version']) is not int or document['version'] != 1:
            raise ValueError('Unsupported defaults version.')
        for section in ('settings', 'device', 'server', 'homeAssistant', 'animationRules'):
            if not isinstance(document[section], dict):
                raise ValueError('Invalid section: ' + section)
        validate_recognition(document['speechRecognition'])
        validate_runtime(document['settings'])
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
