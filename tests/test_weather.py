from datetime import datetime, timedelta
from email.message import Message
from email.utils import formatdate
import gzip
from io import BytesIO
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from zoneinfo import ZoneInfo

from mika import met_weather, weather


class CurrentWeatherTest(unittest.TestCase):
    def setUp(self):
        for cache in (weather._conditions, weather._daily_conditions, weather._find_place):
            cache.cache_clear()
            self.addCleanup(cache.cache_clear)

    def test_address_formats_resolve_to_locality_queries(self):
        examples = {
            "110 00, Česko": ["110 00, CZ"],
            "10 Downing Street, London SW1A 2AA, United Kingdom": [
                "London, United Kingdom",
                "SW1A 2AA, United Kingdom",
            ],
            "Brno, CZ": ["Brno, CZ"],
            "Lidická 27, 602 00 Brno - Veveří, Česko": [
                "Brno - Veveří, CZ",
                "Brno, CZ",
                "602 00, CZ",
            ],
            "Praha 4, Česko": ["Praha, CZ"],
            "Radniční 15/2 Brno": ["Brno"],
            "Radniční 15/2 602 00 Brno": ["Brno"],
            "Radniční 15/2, Brno 60200, Česká republika": ["Brno, CZ", "60200, CZ"],
            "Václavské náměstí 68, 110 00 Praha 1, Česko": ["Praha, CZ", "110 00, CZ"],
            "Václavské náměstí 68, 110 00 Praha 1 - Nové Město, Česko": ["Praha, CZ", "110 00, CZ"],
            "Václavské náměstí 68, Nové Město, 110 00 Praha 1, Česko": [
                "Praha, CZ",
                "110 00, CZ",
            ],
        }
        for address, names in examples.items():
            with self.subTest(address=address):
                self.assertEqual(list(weather._place_queries(address)), names)

    @patch("mika.weather._read")
    def test_browser_weather_shares_cache_at_approximate_coordinates(self, read):
        read.return_value = {"current": {"temperature_2m": -2, "weather_code": 73, "is_day": 0}}
        location = {"mode": "browser", "latitude": 49.5951, "longitude": 17.2511}
        with patch("mika.weather.time.monotonic", return_value=1000):
            conditions = weather.current_weather(location, "cs")
            weather.current_weather({**location, "latitude": 49.597}, "en")
        self.assertEqual(conditions, {"temperature": -2, "code": 73, "day": False, "place": ""})
        read.assert_called_once_with(
            "https://api.open-meteo.com/v1/forecast",
            latitude=49.6,
            longitude=17.25,
            current="temperature_2m,weather_code,is_day",
            temperature_unit="celsius",
        )

    @patch("mika.weather._read")
    def test_geocoding_returns_none_without_querying_forecast_for_unknown_places(self, read):
        read.return_value = {}
        self.assertIsNone(weather.current_weather({"mode": "static", "text": "Missing, CZ"}, "cs"))
        read.assert_called_once_with(
            "https://geocoding-api.open-meteo.com/v1/search",
            name="Missing, CZ",
            language="cs",
            count=1,
        )

    @patch("mika.weather._read")
    def test_static_weather_queries_the_town_extracted_from_the_address(self, read):
        read.side_effect = [
            {
                "results": [
                    {"name": "Praha", "country": "Česko", "latitude": 50.08, "longitude": 14.42}
                ]
            },
            {"current": {"temperature_2m": 0.3, "weather_code": 45, "is_day": 1}},
        ]
        location = {"mode": "static", "text": "Václavské náměstí 68, 110 00 Praha 1, Česko"}
        self.assertEqual(
            weather.current_weather(location, "cs"),
            {"temperature": 0.3, "code": 45, "day": True, "place": "Praha, Česko"},
        )
        self.assertEqual(read.call_count, 2)
        self.assertEqual(read.call_args_list[0].kwargs["name"], "Praha, CZ")
        self.assertEqual(read.call_args_list[1].kwargs["latitude"], 50.08)

    @patch("mika.weather._read")
    def test_invalid_provider_payload_is_unavailable(self, read):
        read.return_value = {"current": {"temperature_2m": None, "weather_code": 0, "is_day": 1}}
        with self.assertRaises(weather.WeatherUnavailable):
            weather.current_weather({"mode": "browser", "latitude": 0, "longitude": 0}, "en")

    @patch("mika.weather.met_weather.current_conditions")
    def test_selected_provider_reuses_the_existing_address_lookup(self, conditions):
        conditions.return_value = {"temperature": 8, "code": 2, "day": True}
        place = (50.08123, 14.42321, "Praha, Česko")
        with patch("mika.weather._find_place", return_value=place) as find:
            result = weather.current_weather(
                {"mode": "static", "text": "Street 8, Praha, CZ"}, "cs", "met-norway", 1
            )
        self.assertEqual(find.call_args.args[0], "Praha, CZ")
        conditions.assert_called_once_with(50.08, 14.42)
        self.assertEqual(result["place"], "Praha, Česko")

    @patch("mika.weather._read")
    def test_open_meteo_cache_follows_the_selected_interval(self, read):
        read.return_value = {"current": {"temperature_2m": 0, "weather_code": 3, "is_day": 1}}
        location = {"mode": "browser", "latitude": 1, "longitude": 1}
        with patch("mika.weather.time.monotonic", side_effect=[1000, 1001, 1060, 4801]):
            for _ in range(3):
                weather.current_weather(location, "en", refresh_minutes=1)
            weather.current_weather(location, "en", refresh_minutes=5)
        self.assertEqual(read.call_count, 3)

    @patch("mika.weather._read")
    def test_daily_open_meteo_uses_the_local_day_and_temperature_extremes(self, read):
        start = datetime(2026, 12, 9, tzinfo=ZoneInfo("Europe/Prague"))
        read.return_value = {
            "daily": {
                "time": ["2026-12-09"],
                "temperature_2m_min": [-5],
                "temperature_2m_max": [4],
                "weather_code": [73],
            }
        }
        forecast = weather.daily_weather(
            {"mode": "browser", "latitude": 50.081, "longitude": 14.422},
            "cs",
            "open-meteo",
            10,
            start,
            start + timedelta(days=1),
        )
        self.assertEqual(forecast, {"minimum": -5, "maximum": 4, "code": 73, "remaining": False})
        self.assertEqual(read.call_args.kwargs["start_date"], "2026-12-09")
        self.assertEqual(read.call_args.kwargs["timezone"], "Europe/Prague")


class MetNorwayTest(unittest.TestCase):
    @patch("mika.met_weather._forecast")
    def test_daily_met_reports_remaining_hours_and_uses_the_local_day(self, forecast):
        forecast.return_value = [
            {
                "time": stamp,
                "data": {
                    "instant": {"details": {"air_temperature": temperature}},
                    "next_1_hours": {"summary": {"symbol_code": symbol}},
                },
            }
            for stamp, temperature, symbol in [
                ("2026-12-09T08:00:00Z", -2, "cloudy"),
                ("2026-12-09T10:00:00Z", 5, "rain"),
                ("2026-12-09T23:00:00Z", 8, "thunder"),
            ]
        ]
        start = datetime(2026, 12, 9, tzinfo=ZoneInfo("Europe/Prague"))
        self.assertEqual(
            met_weather.daily_conditions(50.08, 14.42, start, start + timedelta(days=1)),
            {"minimum": -2, "maximum": 5, "code": 63, "remaining": True},
        )

    @patch("mika.met_weather.urlopen")
    def test_forecast_honors_expiry_and_reuses_gzip_data_after_304(self, urlopen):
        self.addCleanup(met_weather._CACHE.clear)
        data = {
            "instant": {"details": {"air_temperature": -2}},
            "next_1_hours": {"summary": {"symbol_code": "lightsleetshowers_night"}},
        }
        series = [{"time": "2000-01-01T00:00:00Z", "data": data}]
        response = BytesIO(
            gzip.compress(json.dumps({"properties": {"timeseries": series}}).encode())
        )
        response.headers = {
            "Content-Encoding": "gzip",
            "Expires": formatdate(1300, usegmt=True),
            "Last-Modified": formatdate(950, usegmt=True),
        }
        revalidation_headers = Message()
        revalidation_headers["Expires"] = formatdate(1600, usegmt=True)
        urlopen.side_effect = [
            response,
            HTTPError("", 304, "Not Modified", revalidation_headers, None),
        ]
        expected = {"temperature": -2, "code": "sleet", "day": False}
        for now in (1000, 1250, 1301, 1599):
            with patch("mika.met_weather.time.time", return_value=now):
                self.assertEqual(met_weather.current_conditions(50.08, 14.42), expected)
        self.assertEqual(urlopen.call_count, 2)
        first, second = [call.args[0] for call in urlopen.call_args_list]
        self.assertEqual(first.get_header("User-agent"), "MikaWeather/0.1.0")
        self.assertEqual(second.get_header("If-modified-since"), response.headers["Last-Modified"])
