"""Local, optional God's Eye View app and bounded map requests."""

import json
import math
import socket
import re
import unicodedata
import os
from difflib import SequenceMatcher
from pathlib import Path
from functools import lru_cache
import subprocess
import threading
import time
from urllib.request import Request, urlopen
from urllib.parse import urlencode

from mika.weather import COUNTRY_ALIASES
from mika.chatgpt import protect, write_atomic
from mika.world_map_settings import PLACE_TYPES, map_settings

ORIGIN = "http://127.0.0.1:4173"
HOUSE_NUMBER = re.compile(r"(?<!\w)\d+[a-z]?(?:[/\-]\d+[a-z]?)*(?!\w)", re.IGNORECASE)


class WorldMap:
    def __init__(self, root):
        self.root = Path(root)
        self.app = self.root / ".local" / "gods-eye-view"
        self.node = (
            self.root / ".local" / "gods-eye-runtime" / "node_modules" / "node" / "bin" / "node.exe"
        )
        self.process = None
        self.lock = threading.RLock()
        self.geocoding_lock = threading.Lock()
        self.geocoding_next_request = {}
        self.key_path = self.root / ".local" / "world-map-keys.dpapi"

    def saved_keys(self):
        try:
            return json.loads(protect(self.key_path.read_bytes(), decrypt=True))
        except FileNotFoundError:
            return {}

    def key_settings(self, port):
        with self.lock:
            self.start(port)
            with urlopen(ORIGIN + "/mika-visual-key-status", timeout=5) as response:
                status = json.load(response)
            saved = self.saved_keys()
            required_keys = dict(map_settings()["requiredKeys"])
            if status.get("airQualityField"):
                required_keys.pop("air-quality", None)
            for key in status["keys"]:
                key["managed"] = (
                    "file"
                    if any(field in saved for field in key["envVars"])
                    else "external"
                    if key["set"]
                    else None
                )
            return {
                "requiredKeys": required_keys,
                "configured": status["configured"],
                "saved": list(saved),
                "providerStatus": {
                    "keys": status["keys"],
                    "setCount": sum(key["set"] for key in status["keys"]),
                    "total": len(status["keys"]),
                    "store": "mika",
                },
            }

    def save_keys(self, updates, port):
        fields = {field for key in map_settings()["keys"].values() for field in key["fields"]}
        if not isinstance(updates, dict) or any(
            field not in fields
            or not isinstance(value, str)
            or len(value) > 512
            or any(ord(char) < 33 or ord(char) > 126 for char in value)
            for field, value in updates.items()
        ):
            raise ValueError("Invalid map access key.")
        with self.lock:
            saved = self.saved_keys()
            next_keys = {**saved, **updates}
            next_keys = {field: value for field, value in next_keys.items() if value}
            if next_keys != saved:
                write_atomic(self.key_path, protect(json.dumps(next_keys).encode("utf-8")))
                self.close()
            return self.key_settings(port)

    def available(self):
        return (
            self.node.is_file()
            and (self.app / "dist/index.html").is_file()
            and (self.app / "dist/mika-visual-bridge.js").is_file()
        )

    def start(self, port):
        with self.lock:
            if self.process is not None and self.process.poll() is None:
                return ORIGIN
            if not self.available():
                raise ValueError("God's Eye View is not installed.")
            with socket.socket() as connection:
                connection.settimeout(0.2)
                if connection.connect_ex(("127.0.0.1", 4173)) == 0:
                    raise ValueError("God's Eye View port 4173 is already in use.")
            env = dict(
                os.environ,
                GEV_EMBED_FRAME_ANCESTORS=f"http://127.0.0.1:{port} http://localhost:{port}",
            )
            env.update(self.saved_keys())
            logs = self.root / "logs"
            logs.mkdir(exist_ok=True)
            with (logs / "gods-eye-view.log").open("ab") as log:
                self.process = subprocess.Popen(
                    [
                        str(self.node),
                        str(self.root / "scripts/start-world-map.mjs"),
                    ],
                    cwd=self.app,
                    env=env,
                    stdin=subprocess.DEVNULL,
                    stdout=log,
                    stderr=log,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            deadline = time.monotonic() + 240
            while time.monotonic() < deadline:
                if self.process.poll() is not None:
                    raise ValueError("God's Eye View could not start. See logs/gods-eye-view.log.")
                try:
                    with urlopen(ORIGIN + "/mika-visual-health", timeout=2) as response:
                        if response.status == 200 and response.read(100) == b"Mika world map":
                            return ORIGIN
                except OSError:
                    time.sleep(0.25)
            self.process.terminate()
            raise ValueError("God's Eye View did not start in time.")

    def _read_json(self, url, parameters):
        with self.geocoding_lock:
            delay = self.geocoding_next_request.get(url, 0) - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            self.geocoding_next_request[url] = time.monotonic() + 1
        request = Request(
            url + "?" + urlencode(parameters),
            headers={"User-Agent": "Mika-local-visual-workspace/0.1"},
        )
        with urlopen(request, timeout=8) as response:
            data = json.loads(response.read(262144))
            if not isinstance(data, dict):
                raise ValueError("Invalid geocoding response.")
            return data

    @staticmethod
    def _key(text):
        return "".join(
            char for char in unicodedata.normalize("NFKD", text.casefold()) if char.isalnum()
        )

    @staticmethod
    def _address_words(text):
        normalized = "".join(
            char
            for char in unicodedata.normalize("NFKD", text.casefold())
            if not unicodedata.combining(char)
        )
        normalized = re.sub(r"\b(\d{3})\s+(\d{2})\b", r"\1\2", normalized)
        return " ".join(re.findall(r"[^\W_]+(?:[/\-][^\W_]+)*", normalized))

    @classmethod
    def _matches_address(cls, item, query):
        street = item.get("street")
        number = item.get("houseNumber")
        if not street or not number:
            return False
        street = cls._address_words(street)
        query = cls._address_words(query)
        label_words = set(cls._address_words(item["label"]).split())
        numbers = {number, *number.split("/")}
        for value in numbers:
            house = cls._address_words(value)
            for address in (f"{street} {house}", f"{house} {street}"):
                match = re.search(rf"(?<!\S){re.escape(address)}(?!\S)", query)
                if (
                    match
                    and set((query[: match.start()] + " " + query[match.end() :]).split())
                    <= label_words
                ):
                    return True
        return False

    @staticmethod
    @lru_cache(maxsize=1)
    def _countries():
        path = Path(__file__).resolve().parents[1] / "data/world_map_countries.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        countries = {
            code: {**item, "countryCode": code, "source": data["source"]}
            for code, item in data["countries"].items()
        }
        names = {
            WorldMap._key(item[language]): item
            for item in countries.values()
            for language in ("en", "cs")
        }
        names.update({code.casefold(): countries[key] for code, key in data["alpha3"].items()})
        names.update(
            {WorldMap._key(name): countries[code] for name, code in COUNTRY_ALIASES.items()}
        )
        return names

    def _photon_results(self, parameters):
        data = self._read_json("https://photon.komoot.io/api/", parameters)
        features = []
        results = []
        for feature in data.get("features", []):
            properties = feature.get("properties", {})
            coordinates = feature.get("geometry", {}).get("coordinates", [])
            if len(coordinates) < 2:
                continue
            street = (
                properties.get("street")
                or properties.get("locality")
                or properties.get("district")
                or properties.get("city")
            )
            number = properties.get("housenumber")
            address = f"{street} {number}" if street and number else ""
            name = properties.get("name") or address
            if not isinstance(name, str) or not name.strip():
                continue
            label = ", ".join(
                dict.fromkeys(
                    str(value)
                    for value in (
                        name,
                        address,
                        properties.get("locality"),
                        properties.get("district"),
                        properties.get("city"),
                        properties.get("county"),
                        properties.get("postcode"),
                        properties.get("state"),
                        properties.get("country"),
                    )
                    if value
                )
            )
            features.append(feature)
            results.append(
                {
                    "name": name,
                    "street": str(street or ""),
                    "houseNumber": str(number or ""),
                    "label": label,
                    "countryCode": str(properties.get("countrycode") or ""),
                    "latitude": coordinates[1],
                    "longitude": coordinates[0],
                    "type": "house" if address else properties.get("type", ""),
                    "osmKey": properties.get("osm_key"),
                    "region": str(properties.get("state") or ""),
                    "category": properties.get("osm_value"),
                    "source": "Photon / OpenStreetMap",
                }
            )
        return features, results

    def _geonames_results(self, name, country_filter):
        parameters = {"name": name, "count": 6, "language": "en"}
        if country_filter:
            parameters["countryCode"] = country_filter["countryCode"]
        data = self._read_json("https://geocoding-api.open-meteo.com/v1/search", parameters)
        results = []
        for item in data.get("results", []):
            code = str(item.get("feature_code") or "")
            category = "city" if code.startswith("PPL") else "other"
            label = ", ".join(
                dict.fromkeys(
                    str(item[key]) for key in ("name", "admin1", "country") if item.get(key)
                )
            )
            results.append(
                {
                    "name": str(item["name"]),
                    "label": label,
                    "countryCode": str(item.get("country_code") or ""),
                    "latitude": item["latitude"],
                    "longitude": item["longitude"],
                    "type": {"PCLI": "country", "ADM1": "state"}.get(code, category),
                    "population": item.get("population", 0),
                    "capital": item.get("feature_code") == "PPLC",
                    "source": "GeoNames / Open-Meteo",
                }
            )
        return results

    def _map_search(self, query, features):
        if not features or not self.node.is_file() or not self.app.is_dir():
            return -1
        try:
            result = subprocess.run(
                [str(self.node), str(self.root / "scripts/world-map-search.mjs")],
                input=json.dumps({"query": query, "features": features}),
                capture_output=True,
                encoding="utf-8",
                timeout=5,
                cwd=self.app,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                check=True,
            )
            index = json.loads(result.stdout)
            if type(index) is not int:
                raise ValueError("Invalid map search response.")
            return index
        except (OSError, subprocess.SubprocessError, json.JSONDecodeError) as error:
            raise ValueError("God's Eye View search could not start.") from error

    def _merge_settlements(self, places):
        # A capital may have an administrative suffix in GeoNames while Photon
        # uses the short name. Transfer significance only between nearby settlements.
        settlements = [
            record for record in places if record["type"] == "city" and "population" in record
        ]
        for city in places:
            if city["type"] not in ("city", "town") or "population" in city:
                continue
            name_words = self._address_words(city["name"]).split()
            for record in settlements:
                if (
                    city["countryCode"] == record["countryCode"]
                    and self._address_words(record["name"]).split()[: len(name_words)] == name_words
                    and abs(city["latitude"] - record["latitude"]) < 0.02
                    and abs(city["longitude"] - record["longitude"]) < 0.02
                ):
                    city["capital"] = record["capital"]
                    city["population"] = record["population"]
                    break

    @classmethod
    def _place_names(cls, item):
        name = cls._key(item["name"])
        yield name
        if item["type"] in ("town", "city") and item.get("region"):
            initials = "".join(word[0] for word in item["region"].split())
            yield name + cls._key(initials)

    def candidates(self, place, near=None, kind="auto"):
        return self._candidates(place, near, kind, time.monotonic() // 600)

    @lru_cache(maxsize=64)
    def _candidates(self, place, near, kind, _bucket):
        parts = [
            part.strip(" .")
            for part in re.split(r",|(?<=[^\W\d_])\.\s+", place)
            if part.strip(" .")
        ]
        if not parts:
            return []
        countries = self._countries()
        country = countries.get(self._key(parts[0])) if len(parts) == 1 and kind == "auto" else None
        if country and "center" in country:
            latitude, longitude = country["center"]
            return [
                {
                    "name": country["en"],
                    "label": country["en"],
                    "countryCode": country["countryCode"],
                    "latitude": latitude,
                    "longitude": longitude,
                    "type": "country",
                    "source": country["source"],
                }
            ]
        if country:
            parts[0] = country["en"]
        # Speech recognition sometimes separates the municipality and street with a period.
        numbered_parts = [
            part
            for part in parts
            if HOUSE_NUMBER.search(part) and any(char.isalpha() for char in part)
        ]
        if len(numbered_parts) == 1 and numbered_parts[0] != parts[0]:
            parts.remove(numbered_parts[0])
            parts.insert(0, numbered_parts[0])
        if numbered_parts and not countries.get(self._key(parts[-1])):
            words = parts[-1].split()
            for index in range(1, len(words)):
                if countries.get(self._key(" ".join(words[index:]))):
                    parts[-1:] = [" ".join(words[:index]), " ".join(words[index:])]
                    break
        qualifiers = [countries.get(self._key(part)) for part in parts[1:]]
        country_filter = country or next((item for item in qualifiers if item), None)
        query = ", ".join(
            [parts[0], *[item["en"] if item else part for part, item in zip(parts[1:], qualifiers)]]
        )
        results = []
        available = False
        features = []
        # A country is a constraint, not part of a city or landmark's name.
        photon_query = (
            parts[0] if country_filter and all(qualifiers) and not numbered_parts else query
        )
        parameters = {"q": photon_query, "limit": 12}
        if not numbered_parts:
            parameters["lang"] = "en"
        if near:
            parameters.update(lat=near[0], lon=near[1])
        address_query = " ".join(
            [parts[0], *[part for part, match in zip(parts[1:], qualifiers) if not match]]
        )
        try:
            features, results = self._photon_results(parameters)
            available = True
            if (
                country_filter
                and photon_query != query
                and not any(
                    item["countryCode"].upper() == country_filter["countryCode"] for item in results
                )
            ):
                features, results = self._photon_results({**parameters, "q": query})
            elif (
                numbered_parts
                and len(parts) > 1
                and any(item.get("houseNumber") for item in results)
                and not any(self._matches_address(item, address_query) for item in results)
            ):
                # The municipality may have a different spelling in the local language.
                features, results = self._photon_results({**parameters, "lang": "en"})
        except (OSError, ValueError, TypeError, KeyError, AttributeError):
            pass
        try:
            if not numbered_parts or not any(
                self._matches_address(item, address_query) for item in results
            ):
                results.extend(self._geonames_results(parts[0], country_filter))
                available = True
        except (OSError, ValueError, TypeError, KeyError, AttributeError):
            pass
        if not country and not numbered_parts and len(features) > 1:
            index = self._map_search(query, features)
            if 0 <= index < len(features):
                results[index]["mapMatch"] = True
        if not available:
            raise ValueError("Location lookup is temporarily unavailable.")
        valid = []
        for item in results:
            try:
                self._validate_selection(item)
            except ValueError:
                continue
            valid.append(item)
        if country:
            return [
                item
                for item in valid
                if item["type"] == "country"
                and item["countryCode"].upper() == country["countryCode"]
            ][:1]
        for country_match in qualifiers:
            if country_match:
                valid = [
                    item
                    for item in valid
                    if item["countryCode"].upper() == country_match["countryCode"]
                ]
        self._merge_settlements(valid)
        addresses = [item for item in valid if self._matches_address(item, address_query)]
        exact = []
        if addresses:
            valid = addresses
        else:
            for qualifier, country_match in zip(parts[1:], qualifiers):
                if not country_match:
                    valid = [
                        item
                        for item in valid
                        if self._key(qualifier) in self._key(item["label"])
                        or self._key(parts[0] + qualifier) in self._place_names(item)
                    ]
            exact = [
                item
                for item in valid
                if isinstance(item.get("name"), str)
                and self._key(parts[0]) in self._place_names(item)
            ]
            valid = exact if HOUSE_NUMBER.search(query) else exact or valid

        compare_labels = not exact and not addresses
        target = self._address_words(parts[0])
        word_count = len(target.split())

        def priority(item):
            category = item.get("category")
            city = item["type"] in ("city", "town", "village") or category in (
                "city",
                "town",
                "village",
                "suburb",
            )
            region = item["type"] in ("state", "county", "region") or category in (
                "state",
                "region",
                "province",
            )
            landmark = item.get("osmKey") in (
                "historic",
                "tourism",
                "heritage",
                "man_made",
                "leisure",
                "natural",
            )
            requested = {"city": city, "region": region, "landmark": landmark}.get(kind, False)
            if near:
                lat, lon = near
                distance = math.hypot(
                    item["latitude"] - lat,
                    ((item["longitude"] - lon + 180) % 360 - 180) * math.cos(math.radians(lat)),
                )
                return (requested, -distance)
            population = item.get("population")
            similarity = 1
            if compare_labels:
                prefix = self._address_words(item["label"]).split()[:word_count]
                similarity = SequenceMatcher(None, target, " ".join(prefix)).ratio()
            return (
                requested,
                similarity,
                bool(item.get("capital")),
                city,
                category == "city" or (item["type"] == "city" and "population" not in item),
                population if type(population) in (int, float) else 0,
                bool(item.get("mapMatch")),
            )

        valid.sort(key=priority, reverse=True)
        unique = []
        for item in valid:
            house = item["type"] == "house"
            distance = 0.0001 if house else 0.02
            if not any(
                (
                    not house
                    or (item.get("street"), item.get("houseNumber"))
                    == (old.get("street"), old.get("houseNumber"))
                )
                and abs(item["latitude"] - old["latitude"]) < distance
                and abs(item["longitude"] - old["longitude"]) < distance
                for old in unique
            ):
                unique.append(item)
        return unique

    @staticmethod
    def _validate_selection(item):
        if (
            not isinstance(item, dict)
            or not isinstance(item.get("label"), str)
            or not 0 < len(item["label"]) <= 300
        ):
            raise ValueError("Invalid map location.")
        for key, limit in (("type", 40), ("source", 100)):
            value = item.get(key, "")
            if not isinstance(value, str) or len(value) > limit:
                raise ValueError("Invalid location metadata.")
        for key, bound in (("latitude", 90), ("longitude", 180)):
            value = item.get(key)
            if type(value) not in (int, float) or not math.isfinite(value) or abs(value) > bound:
                raise ValueError("Invalid map coordinates.")

    def locate(self, place, port, near=None, kind="auto"):
        if not isinstance(place, str) or not 0 < len(place.strip()) <= 200:
            raise ValueError("Enter a place name of up to 200 characters.")
        coordinates = re.fullmatch(r"\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*", place)
        if coordinates:
            return self.select(
                {
                    "label": place.strip(),
                    "latitude": float(coordinates[1]),
                    "longitude": float(coordinates[2]),
                },
                port,
            )
        if near is not None:
            if not isinstance(near, dict):
                raise ValueError("Invalid map coordinates.")
            self._validate_selection({**near, "label": place.strip()})
            near = (near["latitude"], near["longitude"])
        if kind not in PLACE_TYPES:
            raise ValueError("Invalid map place type.")
        choices = self.candidates(place.strip(), near, kind)
        if not choices:
            raise ValueError("The place could not be located. Try including the country or region.")
        if len(choices) == 1:
            return self.select(choices[0], port)

        return {**self.select(choices[0], port), "choices": choices}

    def select(self, item, port):
        self._validate_selection(item)
        self.start(port)
        altitude = {
            "country": 1500000,
            "state": 350000,
            "county": 150000,
            "city": 50000,
            "house": 500,
        }.get(item.get("type"), 15000)
        view = self._view(
            {"camera": {"lat": item["latitude"], "lon": item["longitude"], "altitude_m": altitude}}
        )
        view["annotations"] = [
            {
                "type": "pin",
                "latitude": item["latitude"],
                "longitude": item["longitude"],
                "label": item["label"][:120],
            }
        ]
        return {"view": view, "place": item["label"], "source": item.get("source", "")}

    def _view(self, arguments):
        request = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": "show_in_gods_eye_view", "arguments": arguments},
        }
        try:
            result = subprocess.run(
                [str(self.node), str(self.app / "server/mcp/stdio.js"), "--api-base", ORIGIN],
                input=json.dumps(request) + "\n",
                capture_output=True,
                encoding="utf-8",
                timeout=45,
                cwd=self.app,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                check=True,
            )
            response = json.loads(result.stdout)
            payload = response.get("result", {})
            if payload.get("isError") or "structuredContent" not in payload:
                raise ValueError("The place could not be located.")
            return payload["structuredContent"]["view"]
        except (subprocess.SubprocessError, KeyError, json.JSONDecodeError) as error:
            raise ValueError("God's Eye View could not resolve the location.") from error

    def close(self):
        with self.lock:
            if self.process is not None and self.process.poll() is None:
                self.process.terminate()
                try:
                    self.process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    self.process.kill()
                    self.process.wait()
