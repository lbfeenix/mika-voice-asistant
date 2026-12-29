"""Avatar targets and headset gestures supported by event definitions."""

CLICK_PARTS = {
    "headStroke",
    "highFive",
    "any",
    "outside",
    "head",
    "hair",
    "face",
    "torso",
    "chest",
    "abdomen",
    "back",
    "buttocks",
    "tail",
    "leftArm",
    "rightArm",
    "leftLeg",
    "rightLeg",
}

# A ray can hit an unclassified mesh. Only the desktop can match a wildcard.
HEADSET_TARGETS = (CLICK_PARTS - {"outside", "any"}) | {"body"}
