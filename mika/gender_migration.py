"""Migrate editable speech without touching names, metadata or explicit empty values."""

from copy import deepcopy

from mika.message_format import normalize_gender_template


def normalize_gender_settings(values, legacy_choices=False):
    result = deepcopy(values)
    if legacy_choices:
        for key, fallback in (("assistantGender", "feminine"), ("profileGender", "masculine")):
            if result.get(key) in ("auto", "neutral"):
                result[key] = fallback
    for key in ("jarvisMotionRepliesCs", "jarvisMotionRepliesEn"):
        if key in result:
            result[key] = normalize_gender_template(result[key])
    for item in result.get("remarkLibrary", []):
        item["text"] = {
            language: normalize_gender_template(text) for language, text in item["text"].items()
        }
    for item in result.get("eventReactions", []):
        for field in ("phrases", "text"):
            item[field] = {
                language: [normalize_gender_template(text) for text in texts]
                for language, texts in item[field].items()
            }
    return result
