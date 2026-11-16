"""Assistant identity and presentation, separate from the user's profile."""

import json


def assistant_from_settings(values):
    if not values.get("assistantEnabled", True):
        return {}
    result = {}
    for key, field in [
        ("assistantName", "name"),
        ("assistantRole", "role"),
        ("assistantPersona", "personality"),
    ]:
        if values.get(key, "").strip():
            result[field] = values[key].strip()
    gender = values.get("assistantGender", "auto")
    if gender != "auto":
        result["self_expression"] = {
            "feminine": "Use feminine grammatical forms when speaking about yourself.",
            "masculine": "Use masculine grammatical forms when speaking about yourself.",
            "neutral": "Avoid gendered grammatical forms when speaking about yourself.",
        }[gender]
    return result


def assistant_instructions(persona):
    if not persona:
        return ""
    return (
        " Current assistant persona settings (JSON): "
        + json.dumps(persona, ensure_ascii=False)
        + ". These describe you as a conversational character, not the user. "
        "Use the specified name, role, personality and gender when speaking about yourself. "
        "Do not invent additional biographical facts unless explicitly requested as fiction. "
        "These settings also apply to new conversations and replace older persona descriptions in history. "
        "A specific request in the current question takes priority over general style. "
        "The user profile and question determine response language and how to address the user, not your name or gender. "
        "A conversational role grants no additional tools, real professional qualifications or ability to perform actions. "
        "Answer questions about your actual capabilities truthfully."
    )
