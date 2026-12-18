import unittest
from mika.location_context import validate_location


class LocationValidation(unittest.TestCase):
    def test_static_and_browser(self):
        self.assertIsNone(validate_location(None))
        self.assertIsNone(validate_location({"mode": "static", "text": " "}))
        self.assertEqual(
            validate_location(
                {"mode": "static", "text": " Olomouc ", "timezone": "Europe/Prague", "latitude": 1}
            ),
            {"mode": "static", "text": "Olomouc", "timezone": "Europe/Prague"},
        )
        browser = validate_location(
            {
                "mode": "browser",
                "latitude": 0,
                "longitude": 0,
                "accuracy": 20,
                "text": "Do not use home",
            }
        )
        self.assertEqual(
            browser, {"mode": "browser", "latitude": 0, "longitude": 0, "accuracy": 20}
        )

    def test_bad_payloads(self):
        for value in [
            [],
            {"mode": "other"},
            {"mode": "static", "text": "x" * 301},
            {"mode": "browser", "latitude": True, "longitude": 1},
            {"mode": "browser", "latitude": 91, "longitude": 1},
            {"mode": "browser", "latitude": float("nan"), "longitude": 1},
            {"mode": "browser", "latitude": 1, "longitude": 181},
            {"mode": "static", "text": "a", "timezone": "\n"},
            {"mode": "browser", "latitude": 1, "longitude": 2, "accuracy": -1},
        ]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate_location(value)
