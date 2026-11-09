"""Shared animation event catalog and optional double-click validation."""
ANIMATION_EVENTS = {'wake', 'stop', 'question-end', 'thinking', 'speaking', 'music-start', 'music-stop'}
CLICK_PARTS = {'any','outside','head','hair','face','torso','chest','abdomen','back','buttocks','tail','leftArm','rightArm','leftLeg','rightLeg'}


def valid_click_rules(rule):
    enabled, parts = rule.get('clickEnabled', False), rule.get('clickParts', [])
    return (type(enabled) is bool and isinstance(parts, list) and len(parts) <= len(CLICK_PARTS)
            and all(isinstance(part, str) and part in CLICK_PARTS for part in parts)
            and len(set(parts)) == len(parts))
