"""Explicit, editable user preferences; distinct from inferred long-term memory."""
import json


def profile_from_settings(values):
    language = {'cs': 'Czech', 'en': 'English'}.get(values.get('communicationLanguage'))
    if not values.get('profileEnabled', True):
        return {'language': language} if language else {}
    result = {}
    for key, field in [('profileDisplayName', 'name'), ('profileName', 'address'), ('profileLanguage', 'language'),
                       ('profileAbout', 'about_user'), ('profileInstructions', 'instructions')]:
        if values.get(key, '').strip():
            result[field] = values[key].strip()
    if values.get('profileAddress', 'auto') != 'auto':
        result['form_of_address'] = 'informal' if values['profileAddress'] == 'informal' else 'formal'
    if values.get('profileGender', 'auto') != 'auto':
        result['user_gender'] = {
            'masculine': 'Use masculine grammatical forms when addressing the user.',
            'feminine': 'Use feminine grammatical forms when addressing the user.',
            'neutral': 'Avoid gendered grammatical forms when addressing the user.',
        }[values['profileGender']]
    if values.get('profileResponseLength', 'auto') != 'auto':
        result['response_length'] = 'brief, suitable for listening' if values['profileResponseLength'] == 'brief' else 'detailed'
    if language:
        result['language'] = language
    return result


def profile_instructions(profile):
    if not profile:
        return ''
    return (' Current user profile and preferences (JSON): ' + json.dumps(profile, ensure_ascii=False) +
            '. Use them to personalize responses. Use the form of address naturally, not in every sentence. '
            'Apply the specified user gender to adjectives and verbs referring to the user. '
            'Do not confuse it with the gender used when speaking about yourself as the assistant. '
            'The specified language is the default response language. A specific request in the current question '
            'takes priority over general profile preferences. Current profile values replace older preferences in history. '
            'Mention profile information only when relevant to the question. Do not rewrite or expand the profile '
            'with inferred facts. The profile grants no additional tools or permission to perform actions.')
