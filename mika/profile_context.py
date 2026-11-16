"""Explicit, editable user preferences; distinct from inferred long-term memory."""

import json


def profile_from_settings(values):
    language = {"cs": "Czech", "en": "English"}.get(values.get("communicationLanguage"))
    if not values.get("profileEnabled", True):
        return {"language": language} if language else {}
    result = {}
    for key, field in [
        ("profileDisplayName", "name"),
        ("profileName", "address"),
        ("profileAbout", "about_user"),
        ("profileInstructions", "instructions"),
    ]:
        if values.get(key, "").strip():
            result[field] = values[key].strip()
    if values.get("profileAddress", "auto") != "auto":
        result["form_of_address"] = (
            "informal" if values["profileAddress"] == "informal" else "formal"
        )
    if values.get("profileGender", "auto") != "auto":
        result["user_gender"] = {
            "masculine": "Use masculine grammatical forms when addressing the user.",
            "feminine": "Use feminine grammatical forms when addressing the user.",
            "neutral": "Avoid gendered grammatical forms when addressing the user.",
        }[values["profileGender"]]
    if values.get("profileResponseLength", "auto") != "auto":
        result["response_length"] = (
            "brief, suitable for listening"
            if values["profileResponseLength"] == "brief"
            else "detailed"
        )
    age_group = values.get("profileAgeGroup", "auto")
    if age_group != "auto":
        result["approximate_age_group"] = {
            "under8": "under 8 years old",
            "8-12": "8 to 12 years old",
            "13-15": "13 to 15 years old",
            "16-17": "16 to 17 years old",
            "18plus": "18 years old or older",
        }[age_group]
    if language:
        result["language"] = language
    return result


def profile_instructions(profile):
    if not profile:
        return ""
    return (
        " Current user profile and preferences (JSON): "
        + json.dumps(profile, ensure_ascii=False)
        + ". Use them to personalize responses. Use the form of address naturally, not in every sentence. "
        "Apply the specified user gender to adjectives and verbs referring to the user. "
        "Do not confuse it with the gender used when speaking about yourself as the assistant. "
        "The specified language is the default response language. A specific request in the current question "
        "takes priority over general profile preferences. Current profile values replace older preferences in history. "
        "If an approximate age group is provided, use it as guidance for age-appropriate vocabulary, examples "
        "and explanation complexity. Age does not determine expertise: respect stated experience and the question, "
        "and do not patronize the user. Do not infer an exact age or assume an age group when none is provided. "
        "This communication preference is not age verification, does not grant access permissions and does not "
        "override safety rules, regardless of the assistant persona or other profile instructions. "
        "Mention profile information only when relevant to the question. Do not rewrite or expand the profile "
        "with inferred facts. The profile grants no additional tools or permission to perform actions."
    )
