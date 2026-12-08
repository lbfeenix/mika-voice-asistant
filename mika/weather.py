"""Fetch current Open-Meteo conditions with a small, in-memory cache."""

from functools import lru_cache
from http.client import HTTPException
import json
import math
import re
import time
from urllib.parse import urlencode
from urllib.request import urlopen
from mika import met_weather
from mika.location_context import validate_location


POSTCODE = re.compile(
    r"(?<!\w)(?:[A-Z]{1,2}\d[A-Z\d]?\s+\d[A-Z]{2}|[A-Z]\d[A-Z]\s?\d[A-Z]\d"
    r"|\d{3}\s+\d{2}|\d{5})(?!\w)",
    re.IGNORECASE,
)
HOUSE_NUMBER = re.compile(r"(?<!\w)\d{1,4}(?:/\d{1,4})?[a-z]?(?!\w)", re.IGNORECASE)
PRAGUE_DISTRICT = re.compile(r"(Praha|Prague) \d{1,2}(?:\s*[-–]\s*.+|\s+.+)?", re.IGNORECASE)
COUNTRY_ALIASES = {
    "czech republic": "CZ",
    "czechia": "CZ",
    "česká republika": "CZ",
    "česko": "CZ",
    "slovak republic": "SK",
    "slovakia": "SK",
    "slovenská republika": "SK",
    "slovensko": "SK",
}


class WeatherUnavailable(Exception):
    """The weather provider failed or returned invalid data."""


_PROVIDER_ERRORS = (
    OSError,
    HTTPException,
    ValueError,
    KeyError,
    TypeError,
    IndexError,
    OverflowError,
    EOFError,
)


def _read(url, **params):
    with urlopen(f"{url}?{urlencode(params)}", timeout=5) as response:
        data = json.loads(response.read(65_536))
    if not isinstance(data, dict) or data.get("error"):
        raise ValueError("Invalid weather response.")
    return data


def _place_queries(text):
    """Reduce a fixed address to the locality and qualifier accepted by Open-Meteo."""
    first_part = " ".join(text.partition(",")[0].split())
    parts = []
    postcode = ""
    town_after_postcode = None
    for raw in text.split(","):
        part = " ".join(raw.split())
        match = POSTCODE.search(part)
        if match:
            postcode = match[0]
            after = part[match.end() :].strip()
            if not match.start() and after:
                town_after_postcode = len(parts)
            part = after or part[: match.start()].strip()
        if part:
            parts.append(part)

    if town_after_postcode is not None:
        parts = parts[town_after_postcode:]
    elif (
        parts
        and not PRAGUE_DISTRICT.fullmatch(parts[0])
        and (house := HOUSE_NUMBER.search(parts[0]))
    ):
        street = parts[0]
        if house.start() and (locality := street[house.end() :].strip(" -")):
            parts[0] = locality
        elif len(parts) > 1 or postcode:
            parts.pop(0)

    if len(parts) == 1 and POSTCODE.fullmatch(first_part):
        parts.insert(0, postcode)
    if not parts:
        if postcode:
            yield postcode
        return

    town = parts[0]
    district = PRAGUE_DISTRICT.fullmatch(town)
    if district:
        town = district[1]
    qualifier = parts[1] if len(parts) > 1 else ""
    if qualifier:
        qualifier = COUNTRY_ALIASES.get(parts[-1].casefold(), qualifier)
    yield ", ".join(filter(None, (town, qualifier)))
    municipality = re.split(r" [-–] ", town, maxsplit=1)[0]
    if municipality != town:
        yield ", ".join(filter(None, (municipality, qualifier)))
    if postcode and town != postcode and qualifier:
        yield f"{postcode}, {qualifier}"


@lru_cache(maxsize=64)
def _find_place(text, language, _day):
    data = _read(
        "https://geocoding-api.open-meteo.com/v1/search", name=text, language=language, count=1
    )
    results = data.get("results", [])
    if not results:
        return None
    place = results[0]
    label = ", ".join(dict.fromkeys(filter(None, (place["name"], place.get("country")))))
    coordinates = validate_location(
        {"mode": "browser", "latitude": place["latitude"], "longitude": place["longitude"]}
    )
    return coordinates["latitude"], coordinates["longitude"], label


def resolve_static_place(text, language):
    day = time.monotonic() // 86_400
    try:
        for name in _place_queries(text):
            place = _find_place(name, language, day)
            if place is not None:
                return place
        return None
    except _PROVIDER_ERRORS as error:
        raise WeatherUnavailable from error


@lru_cache(maxsize=64)
def _conditions(latitude, longitude, _period):
    data = _read(
        "https://api.open-meteo.com/v1/forecast",
        latitude=latitude,
        longitude=longitude,
        current="temperature_2m,weather_code,is_day",
        temperature_unit="celsius",
    )["current"]
    temperature, code, day = data["temperature_2m"], data["weather_code"], data["is_day"]
    if type(code) is not int or day not in (0, 1):
        raise ValueError("Invalid current weather.")
    return {"temperature": temperature, "code": code, "day": bool(day)}


def current_weather(location, language, provider="open-meteo", refresh_minutes=10):
    if location is None:
        return None
    now = time.monotonic()
    try:
        if location["mode"] == "static":
            place = resolve_static_place(location["text"], language)
            if place is None:
                return None
            latitude, longitude, label = place
        else:
            latitude, longitude = location["latitude"], location["longitude"]
            label = ""
        latitude, longitude = round(latitude, 2), round(longitude, 2)
        if provider == "met-norway":
            conditions = met_weather.current_conditions(latitude, longitude)
        else:
            interval = 60 * refresh_minutes
            conditions = _conditions(latitude, longitude, (interval, now // interval))
        temperature = conditions["temperature"]
        if type(temperature) not in (int, float) or not math.isfinite(temperature):
            raise ValueError("Invalid current temperature.")
        return {**conditions, "place": label}
    except _PROVIDER_ERRORS as error:
        raise WeatherUnavailable from error
