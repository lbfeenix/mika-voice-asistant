"""Prepare the offline Jarvis city layer from the two official GeoNames dumps."""

import csv
import hashlib
import io
import json
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DOWNLOADS = ROOT / "downloaded/Jarvis"
OUTPUT = ROOT / "web/assets/jarvis/earth-capitals.json"
GEONAMES_DUMPS = "https://download.geonames.org/export/dump/"


def named_capital(cities, name):
    target = name.strip().casefold()
    if not target:
        return []
    direct = [city for city in cities if target in (city[1].casefold(), city[2].casefold())]
    matches = direct or [city for city in cities if target in city[3].casefold().split(",")]
    return matches if len(matches) == 1 else []


def prepare(cities_path, countries_path, supplements):
    cities_by_country = defaultdict(list)
    with ZipFile(cities_path) as archive, archive.open("cities15000.txt") as file:
        for city in csv.reader(io.TextIOWrapper(file, encoding="utf-8"), delimiter="\t"):
            cities_by_country[city[8]].append(city)

    countries = {}
    capitals = []
    with countries_path.open(encoding="utf-8") as file:
        rows = csv.reader((line for line in file if not line.startswith("#")), delimiter="\t")
        for country in rows:
            if not country:
                continue
            code, name, capital, area, population = (
                country[0],
                country[4],
                country[5],
                country[6],
                country[7],
            )
            cities = cities_by_country[code]
            selected = [city for city in cities if city[7] == "PPLC"]
            if not selected:
                selected = named_capital(cities, capital)
            for city_id in supplements.get(code, {}).get("cityIds", []):
                supplement = next((city for city in cities if city[0] == city_id), None)
                if supplement is None:
                    raise ValueError(f"Unknown GeoNames city ID {city_id} for {code}.")
                if supplement not in selected:
                    selected.append(supplement)
            primary = named_capital(selected, capital)
            countries[code] = {
                "name": name.strip(),
                "capital": (primary or selected)[0][1] if selected else capital.strip() or None,
                "area": float(area) or None,
                "population": int(population) or None,
                "currencyCode": country[10],
                "currencyName": country[11],
            }
            for city in selected:
                capitals.append(
                    {
                        "name": city[1],
                        "country": code,
                        "latitude": round(float(city[4]), 5),
                        "longitude": round(float(city[5]), 5),
                        "population": int(city[14]) or None,
                        "timeZone": city[17],
                    }
                )

    return {
        "source": {
            "name": "GeoNames",
            "license": "https://creativecommons.org/licenses/by/4.0/",
            "files": {
                GEONAMES_DUMPS + path.name: hashlib.sha256(path.read_bytes()).hexdigest()
                for path in (cities_path, countries_path)
            },
        },
        "capitals": sorted(capitals, key=lambda city: city["name"].casefold()),
        "countries": dict(sorted(countries.items())),
    }


def main():
    supplements = json.loads((ROOT / "data/jarvis-capital-supplements.json").read_text("utf-8"))
    data = prepare(DOWNLOADS / "cities15000.zip", DOWNLOADS / "countryInfo.txt", supplements)
    OUTPUT.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(f"Prepared {len(data['capitals'])} capital cities.")


if __name__ == "__main__":
    main()
