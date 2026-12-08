"""Cache the public CelesTrak GP catalog used by the Jarvis satellite display."""

import csv
import gzip
import io
import json
import logging
from threading import Lock
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener
import zlib

from mika.file_storage import atomic_bytes

CATALOG_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=csv"
REFRESH_SECONDS = 2 * 60 * 60
MAX_CACHE_AGE = 7 * 24 * 60 * 60
MAX_CSV_BYTES = 8 * 1024 * 1024
ELEMENT_FIELDS = (
    "ARG_OF_PERICENTER",
    "BSTAR",
    "ECCENTRICITY",
    "EPOCH",
    "INCLINATION",
    "MEAN_ANOMALY",
    "MEAN_MOTION",
    "MEAN_MOTION_DDOT",
    "MEAN_MOTION_DOT",
    "NORAD_CAT_ID",
    "RA_OF_ASC_NODE",
)


class SatelliteCatalogUnavailable(Exception):
    pass


class CatalogRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def catalog_payload(csv_data, fetched_at):
    reader = csv.DictReader(io.StringIO(csv_data), strict=True)
    if not set(ELEMENT_FIELDS).issubset(reader.fieldnames or ()):
        raise ValueError("Invalid CelesTrak catalog columns.")
    elements = []
    for row in reader:
        values = [row[field] for field in ELEMENT_FIELDS]
        if all(values):
            elements.append(values)
    if not elements:
        raise ValueError("The CelesTrak catalog is empty.")
    return gzip.compress(
        json.dumps(
            {"fetchedAt": fetched_at, "fields": ELEMENT_FIELDS, "elements": elements},
            separators=(",", ":"),
        ).encode(),
        compresslevel=5,
    )


def download_catalog(fetched_at):
    request = Request(CATALOG_URL, headers={"Accept-Encoding": "gzip"})
    with build_opener(CatalogRedirectHandler()).open(request, timeout=15) as response:
        if response.headers.get("Content-Encoding") == "gzip":
            with gzip.GzipFile(fileobj=response) as decoded:
                data = decoded.read(MAX_CSV_BYTES + 1)
        else:
            data = response.read(MAX_CSV_BYTES + 1)
    if len(data) > MAX_CSV_BYTES:
        raise ValueError("The CelesTrak catalog exceeds the size limit.")
    return catalog_payload(data.decode("utf-8-sig"), fetched_at)


class SatelliteCatalog:
    def __init__(self, path):
        self.path = path
        self.lock = Lock()
        self.retry_after = 0

    def read(self):
        with self.lock:
            now = time.time()
            try:
                age = now - self.path.stat().st_mtime
                cached = self.path.read_bytes() if 0 <= age < MAX_CACHE_AGE else None
            except FileNotFoundError:
                age, cached = MAX_CACHE_AGE, None
            if cached is not None and age < REFRESH_SECONDS:
                return cached
            if now >= self.retry_after:
                self.retry_after = now + REFRESH_SECONDS
                try:
                    updated = download_catalog(now)
                    atomic_bytes(self.path, updated)
                    return updated
                except HTTPError as error:
                    if 300 <= error.code < 500:
                        self.retry_after = float("inf")
                    logging.getLogger(__name__).warning("CelesTrak returned HTTP %s.", error.code)
                    error.close()
                except (OSError, EOFError, ValueError, csv.Error, zlib.error) as error:
                    logging.getLogger(__name__).warning(
                        "Could not refresh CelesTrak data: %s", error
                    )
            if cached is not None:
                return cached
            raise SatelliteCatalogUnavailable("The satellite catalog is unavailable.")
