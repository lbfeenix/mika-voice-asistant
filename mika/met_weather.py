"""Read MET Norway Locationforecast and honor its HTTP cache lifetime."""

from collections import OrderedDict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import gzip
import json
from threading import Lock
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


_CACHE = OrderedDict()
_LOCK = Lock()
_RETRY_UNTIL = 0
_USER_AGENT = "MikaWeather/0.1.0"
_CODES = {"clearsky": 0, "fair": 1, "partlycloudy": 2, "cloudy": 3, "fog": 45}


def _expires(headers, now):
    try:
        expiry = parsedate_to_datetime(headers.get("Expires", "")).timestamp()
    except (ValueError, TypeError, OverflowError):
        return now + 900
    return max(now + 60, expiry)


def _forecast(latitude, longitude):
    global _RETRY_UNTIL
    key = (latitude, longitude)
    with _LOCK:
        now = time.time()
        cached = _CACHE.get(key)
        if cached and now < cached[0]:
            _CACHE.move_to_end(key)
            return cached[2]
        if now < _RETRY_UNTIL:
            raise OSError("Weather provider requested a retry delay.")
        headers = {"User-Agent": _USER_AGENT, "Accept-Encoding": "gzip"}
        if cached and cached[1]:
            headers["If-Modified-Since"] = cached[1]
        url = "https://api.met.no/weatherapi/locationforecast/2.0/compact?"
        request = Request(url + urlencode({"lat": latitude, "lon": longitude}), headers=headers)
        try:
            with urlopen(request, timeout=5) as response:
                body = response.read(524_288)
                if response.headers.get("Content-Encoding") == "gzip":
                    body = gzip.decompress(body)
                series = json.loads(body)["properties"]["timeseries"]
                if not isinstance(series, list) or not series:
                    raise ValueError("Empty weather forecast.")
                expires = _expires(response.headers, time.time())
                last_modified = response.headers.get("Last-Modified")
        except HTTPError as error:
            with error:
                if error.code == 429:
                    retry = error.headers.get("Retry-After", "")
                    _RETRY_UNTIL = (
                        now + max(60, int(retry))
                        if retry.isdecimal()
                        else _expires({"Expires": retry}, now)
                    )
                if error.code != 304 or not cached:
                    raise
                expires = _expires(error.headers, time.time())
                last_modified, series = cached[1:]
        _CACHE[key] = (expires, last_modified, series)
        _CACHE.move_to_end(key)
        if len(_CACHE) > 64:
            _CACHE.popitem(last=False)
        return series


def current_conditions(latitude, longitude):
    series = _forecast(latitude, longitude)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    current = series[0]["data"]
    for entry in series:
        if entry["time"] > now:
            break
        current = entry["data"]
    temperature = current["instant"]["details"]["air_temperature"]
    code, day = _condition(current)
    return {"temperature": temperature, "code": code, "day": day}


def _condition(current):
    period = (
        current.get("next_1_hours") or current.get("next_6_hours") or current.get("next_12_hours")
    )
    symbol = period.get("summary", {}).get("symbol_code", "") if period else ""
    condition, _, phase = symbol.partition("_")
    code = _CODES.get(condition, -1)
    if "thunder" in condition:
        code = 95
    elif "sleet" in condition:
        code = "sleet"
    elif "snow" in condition:
        code = 73
    elif "rain" in condition:
        code = 63
    return code, phase not in {"night", "polartwilight"}


def daily_conditions(latitude, longitude, start, end):
    temperatures, codes = [], []
    first = None
    for entry in _forecast(latitude, longitude):
        stamp = datetime.fromisoformat(entry["time"])
        if not start <= stamp < end:
            continue
        first = first or stamp
        data = entry["data"]
        temperatures.append(data["instant"]["details"]["air_temperature"])
        code, _ = _condition(data)
        codes.append(code)
    if not temperatures:
        raise ValueError("No forecast is available for this day.")
    severity = (-1, 0, 1, 2, 3, 45, 63, 73, "sleet", 95)
    return {
        "minimum": min(temperatures),
        "maximum": max(temperatures),
        "code": max(codes, key=severity.index),
        "remaining": first > start,
    }
