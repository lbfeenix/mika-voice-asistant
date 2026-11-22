"""Gender templates are evaluated locally, with opaque argument values."""

import unittest

from mika.message_format import format_message, message_arguments, parse_message
from mika.reaction_config import validate_reactions
from mika.config_defaults import load_defaults
from copy import deepcopy


class MessageFormatTests(unittest.TestCase):
    def test_both_genders_and_binary_defaults(self):
        template = "{assistantGender, select, female {Jsem ráda, {userGender, select, female {že jsi přišla} male {že jsi přišel} other {že jsi tu}}.} male {Jsem rád.} other {Vítej.}}"
        self.assertEqual(
            format_message(template, {"assistantGender": "feminine", "profileGender": "masculine"}),
            "Jsem ráda, že jsi přišel.",
        )
        self.assertEqual(format_message(template, {"assistantGender": "masculine"}), "Jsem rád.")
        for gender in ("auto", "neutral", None):
            self.assertEqual(
                format_message(template, {"assistantGender": gender}), "Jsem ráda, že jsi přišel."
            )
        self.assertEqual(message_arguments(template), {"assistantGender", "userGender"})

    def test_escaping_and_opaque_arguments(self):
        self.assertEqual(
            format_message(
                "It's '{user}' and ''{user}''.",
                {"profileName": "{assistantGender, select, other {opaque}}"},
            ),
            "It's {user} and '{assistantGender, select, other {opaque}}'.",
        )
        self.assertEqual(
            format_message("{reminder}", {}, {"reminder": "Use {literal} braces"}),
            "Use {literal} braces",
        )
        self.assertEqual(format_message("{reminder}", {}), "{reminder}")

    def test_invalid_templates(self):
        for text in (
            "{",
            "}",
            "{user",
            "{user, number}",
            "{assistantGender, select, female {Hi}}",
            "{assistantGender, select, other {Hi} other {Again}}",
            "{assistantGender, select, female {Hi} other {Hello}",
            "{unknown, select, other {Hi}}",
            "{assistantGender, select, feminine {Hi} other {Hello}}",
        ):
            with self.subTest(text=text), self.assertRaises(ValueError):
                parse_message(text)

    def test_rendered_trigger_length_and_collisions(self):
        events = deepcopy(load_defaults()["settings"]["eventReactions"][:2])
        for item in events:
            item["phrases"] = {"cs": [], "en": []}
        events[0]["phrases"]["cs"] = [
            "{userGender, select, female {přišla jsem} male {přišel jsem} other {jsem tady}}"
        ]
        validate_reactions(events)
        events[1]["phrases"]["cs"] = ["přišel jsem"]
        with self.assertRaisesRegex(ValueError, "already assigned"):
            validate_reactions(events)
        events[1]["phrases"]["cs"] = ["x" * 81]
        with self.assertRaisesRegex(ValueError, "80 characters"):
            validate_reactions(events)


if __name__ == "__main__":
    unittest.main()
