import gzip
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from mika.jarvis_satellites import (
    ELEMENT_FIELDS,
    MAX_CACHE_AGE,
    REFRESH_SECONDS,
    SatelliteCatalog,
    SatelliteCatalogUnavailable,
    catalog_payload,
)


class SatelliteCatalogTests(unittest.TestCase):
    def test_payload_handles_quoted_csv_names_and_preserves_catalog_numbers(self):
        source = "OBJECT_NAME," + ",".join(ELEMENT_FIELDS) + "\n"
        values = ["100123" if name == "NORAD_CAT_ID" else "1" for name in ELEMENT_FIELDS]
        source += '"Name, with a comma",' + ",".join(values) + "\n"
        data = json.loads(gzip.decompress(catalog_payload(source, 123)))
        self.assertEqual(
            data,
            {
                "fetchedAt": 123,
                "fields": list(ELEMENT_FIELDS),
                "elements": [values],
            },
        )
        with self.assertRaises(ValueError):
            catalog_payload("temporarily unavailable", 123)

    def test_fresh_cache_failed_refresh_and_expiration(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "catalog.json.gz"
            catalog = SatelliteCatalog(path)
            with patch("mika.jarvis_satellites.download_catalog", return_value=b"catalog") as dl:
                self.assertEqual(catalog.read(), b"catalog")
                self.assertEqual(SatelliteCatalog(path).read(), b"catalog")
                dl.assert_called_once()

            old = time.time() - REFRESH_SECONDS - 1
            os.utime(path, (old, old))
            catalog = SatelliteCatalog(path)
            with patch(
                "mika.jarvis_satellites.download_catalog", side_effect=OSError("offline")
            ) as dl:
                with self.assertLogs("mika.jarvis_satellites", "WARNING"):
                    self.assertEqual(catalog.read(), b"catalog")
                self.assertEqual(catalog.read(), b"catalog")
                dl.assert_called_once()
                expired = time.time() - MAX_CACHE_AGE - 1
                os.utime(path, (expired, expired))
                with self.assertRaises(SatelliteCatalogUnavailable):
                    catalog.read()
                dl.assert_called_once()

    def test_upstream_rejection_stops_requests_until_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            catalog = SatelliteCatalog(Path(directory) / "catalog.json.gz")
            denial = HTTPError("https://celestrak.org", 403, "Denied", None, None)
            with patch("mika.jarvis_satellites.download_catalog", side_effect=denial) as dl:
                with self.assertLogs("mika.jarvis_satellites", "WARNING"):
                    with self.assertRaises(SatelliteCatalogUnavailable):
                        catalog.read()
                with patch("mika.jarvis_satellites.time.time", return_value=time.time() + 86400):
                    with self.assertRaises(SatelliteCatalogUnavailable):
                        catalog.read()
                dl.assert_called_once()
