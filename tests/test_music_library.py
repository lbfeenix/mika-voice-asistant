import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from mika import server
from mika.music_library import byte_range, track_signature


class MusicLibraryHttpTests(unittest.TestCase):
    def setUp(self):
        output = Path(__file__).resolve().parents[1] / "test-output"
        output.mkdir(exist_ok=True)
        temporary = tempfile.TemporaryDirectory(dir=output)
        self.addCleanup(temporary.cleanup)
        base = Path(temporary.name)
        self.root = base / "Music"
        nested = self.root / "Folder" / "Subfolder" / "Deep"
        nested.mkdir(parents=True)
        self.identifier = "Folder/Subfolder/Deep/Álbum #1.MP3"
        # ID3v1 footer plus fixed bytes to exercise both tag reading and HTTP seeking.
        self.content = bytes(range(128)) + b"TAG" + b"Test title".ljust(30, b"\0")
        self.content += b"Test artist".ljust(30, b"\0") + b"Test album".ljust(30, b"\0")
        self.content += b"2001" + bytes(31)
        (self.root / self.identifier).write_bytes(self.content)
        (self.root / "untagged.mp3").write_bytes(b"untagged")
        (self.root / "ignored.wav").write_bytes(b"not an MP3")
        (base / "outside.mp3").write_bytes(b"outside")
        store = server.Store(base / "data")
        self.store = store
        store.patch_settings({"musicDirectory": str(self.root)})
        replacement = patch.object(server, "DATA", store)
        replacement.start()
        self.addCleanup(replacement.stop)
        http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        self.url = f"http://127.0.0.1:{http.server_port}/api/music/library/"

    def get(self, route, query=None, headers=None):
        return urlopen(
            Request(self.url + route + "?" + urlencode(query or {}), headers=headers or {})
        )

    def catalog(self, route, **query):
        with self.get(route, query, {"X-Local-Token": server.APP_TOKEN}) as response:
            return json.load(response)

    def metadata(self, folder, files, authenticated=True):
        body = json.dumps({"folder": folder, "files": files}).encode()
        headers = {"X-Local-Token": server.APP_TOKEN} if authenticated else {}
        with urlopen(Request(self.url + "metadata", body, headers)) as response:
            return json.load(response)["metadata"]

    def wait_index(self, *, refresh=False):
        if refresh:
            self.start_index_refresh()
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            state = self.catalog("index")
            self.assertFalse(state["error"])
            if state["ready"] and not state["running"]:
                return state
            time.sleep(0.01)
        self.fail("The music index did not finish.")

    def start_index_refresh(self):
        with urlopen(
            Request(self.url + "index", b"{}", {"X-Local-Token": server.APP_TOKEN})
        ) as response:
            self.assertTrue(json.load(response)["running"])

    def test_direct_folder_listing_separate_tags_and_streaming(self):
        self.assertEqual(self.catalog("folders")["name"], "Music")
        self.assertEqual(self.catalog("folders")["folders"], [{"id": "Folder", "name": "Folder"}])
        self.assertEqual(
            self.catalog("folders", folder="Folder/Subfolder")["folders"],
            [{"id": "Folder/Subfolder/Deep", "name": "Deep"}],
        )
        with patch("tinytag.TinyTag.get") as read_tags:
            items = self.catalog("tracks", folder="")["tracks"]
            self.assertEqual([item["id"] for item in items], ["untagged.mp3"])
            self.assertEqual(self.catalog("tracks", folder="Folder")["tracks"], [])
            (track,) = self.catalog("tracks", folder="Folder/Subfolder/Deep")["tracks"]
            self.assertEqual(set(track), {"id", "file", "signature"})
            read_tags.assert_not_called()
        self.wait_index()
        with patch("tinytag.TinyTag.get") as read_tags:
            tags = self.metadata("Folder/Subfolder/Deep", [track["file"], "removed.mp3"])
            read_tags.assert_not_called()
        self.assertEqual(
            tags[track["file"]],
            {
                "title": "Test title",
                "artist": "Test artist",
                "album": "Test album",
                "year": "2001",
            },
        )
        self.assertEqual(tags["removed.mp3"], {})
        query = {"id": track["id"], "signature": track["signature"]}
        with self.get("audio", query) as response:
            self.assertEqual(response.headers["Content-Type"], "audio/mpeg")
            self.assertEqual(response.read(), self.content)
        with self.get("audio", query, {"Range": "bytes=10-19"}) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(response.headers["Content-Range"], f"bytes 10-19/{len(self.content)}")
            self.assertEqual(response.read(), self.content[10:20])
        with self.assertRaises(HTTPError) as error:
            self.get("audio", query, {"Range": "bytes=9999-"})
        self.assertEqual(error.exception.code, 416)

    def test_folder_search_matches_folder_and_file_names(self):
        (self.root / "Folder" / "Subfolder" / "Česká hudba").mkdir()
        (self.root / "Česká hudba").mkdir()
        (self.root / "_Collection").mkdir()
        self.wait_index()
        self.assertIn(
            {"id": "_Collection", "name": "_Collection"}, self.catalog("folders")["folders"]
        )
        self.assertEqual(
            self.catalog("search", search="_collection")["folders"],
            [{"id": "_Collection", "name": "_Collection"}],
        )
        self.assertEqual(
            self.catalog("folders", search="unmatched")["folders"],
            self.catalog("folders")["folders"],
        )
        results = self.catalog("search", search="  CESKA  ")["folders"]
        self.assertCountEqual(
            results,
            [
                {"id": "Folder/Subfolder/Česká hudba", "name": "Česká hudba"},
                {"id": "Česká hudba", "name": "Česká hudba"},
            ],
        )
        self.assertEqual(
            self.catalog("search", search="music")["folders"],
            [
                {"id": "", "name": "Music"},
            ],
        )
        self.assertEqual(
            self.catalog("search", search="album #1.mp3")["folders"],
            [{"id": "Folder/Subfolder/Deep", "name": "Deep"}],
        )
        self.assertEqual(
            self.catalog("search", search="ignored.wav")["folders"],
            [{"id": "", "name": "Music"}],
        )
        for term in ("outside", "Test artist", ""):
            with self.subTest(term=term):
                self.assertEqual(self.catalog("search", search=term)["folders"], [])

    def test_artist_lookup_and_incremental_refresh(self):
        artist_folder = self.root / "Mike Oldfield" / "Album"
        artist_folder.mkdir(parents=True)
        (artist_folder / "01.mp3").write_bytes(self.content)
        later_album = artist_folder.parent / "Album 10"
        later_album.mkdir()
        (later_album / "01.mp3").write_bytes(self.content)
        direct_track = artist_folder.parent / "Direct.mp3"
        direct_track.write_bytes(self.content)
        (self.root / "Mike Oldfield - Single.mp3").write_bytes(self.content)
        read_started, continue_reading = threading.Event(), threading.Event()

        def delayed_tags(*_):
            read_started.set()
            continue_reading.wait()
            return {"artist": "Test artist"}

        with patch("mika.music_index.read_track_tags", side_effect=delayed_tags):
            self.catalog("index")
            try:
                self.assertTrue(read_started.wait(5))
                initial = self.catalog("search", search="Mike Oldfield")
                self.assertFalse(initial["index"]["ready"])
                self.assertIn({"id": "Mike Oldfield", "name": "Mike Oldfield"}, initial["folders"])
            finally:
                continue_reading.set()
            self.wait_index()
        selection = self.catalog("artist", name="Mika Oldfielda")
        self.assertEqual(selection["folder"], "Mike Oldfield")
        self.assertNotIn("track", selection)
        self.assertIn(
            self.catalog("artist", name="Test artist")["track"],
            {
                self.identifier,
                "Mike Oldfield/Album/01.mp3",
                "Mike Oldfield/Album 10/01.mp3",
                "Mike Oldfield/Direct.mp3",
                "Mike Oldfield - Single.mp3",
                "untagged.mp3",
            },
        )
        direct_track.unlink()
        selection = self.catalog("artist", name="Mika Oldfielda")
        self.assertEqual(selection["folder"], "Mike Oldfield/Album")
        self.assertNotIn("track", selection)
        (artist_folder / "01.mp3").unlink()
        (later_album / "01.mp3").unlink()
        self.assertEqual(
            self.catalog("artist", name="Mike Oldfield")["track"], "Mike Oldfield - Single.mp3"
        )
        changed = self.root / "New name.mp3"
        changed.write_bytes(self.content)
        (self.root / "untagged.mp3").write_bytes(self.content + b"changed")
        read_started.clear()
        continue_reading.clear()

        def refreshed_tags(*args):
            delayed_tags(*args)
            return {"artist": "New artist"}

        with patch("mika.music_index.read_track_tags", side_effect=refreshed_tags) as read:
            self.start_index_refresh()
            try:
                self.assertTrue(read_started.wait(5))
                during_refresh = self.catalog("search", search="new name")
                self.assertTrue(during_refresh["index"]["ready"])
                self.assertTrue(during_refresh["index"]["running"])
                self.assertEqual(during_refresh["folders"], [])
            finally:
                continue_reading.set()
            self.wait_index()
        self.assertCountEqual(
            [call.args[1] for call in read.call_args_list], [changed.name, "untagged.mp3"]
        )
        self.assertEqual(
            self.catalog("artist", name="Mike Oldfield")["track"], "Mike Oldfield - Single.mp3"
        )
        with patch("mika.music_index.directory_entries", side_effect=AssertionError("Rescanned")):
            self.assertEqual(self.catalog("search", search="new name")["folders"][0]["id"], "")
            self.assertEqual(self.catalog("artist", name="New artist")["folder"], "")
        (artist_folder / "01.mp3").write_bytes(self.content)
        similar_artist = self.root / "Mika Oldfield"
        similar_artist.mkdir()
        (similar_artist / "02.mp3").write_bytes(self.content)
        self.wait_index(refresh=True)
        self.assertCountEqual(
            self.catalog("artist", name="Mika Oldfielda")["matches"],
            ["Mike Oldfield", "Mika Oldfield"],
        )

    def test_library_access_and_paths_are_scoped(self):
        with self.assertRaises(HTTPError) as error:
            self.get("tracks")
        self.assertEqual(error.exception.code, 403)
        with self.assertRaises(HTTPError) as error:
            self.get("search", {"search": "folder"})
        self.assertEqual(error.exception.code, 403)
        with self.assertRaises(HTTPError) as error:
            self.metadata("", ["untagged.mp3"], authenticated=False)
        self.assertEqual(error.exception.code, 403)
        for folder, files in (
            ("", ["../outside.mp3"]),
            ("", ["Folder/Subfolder/Deep/Álbum #1.MP3"]),
            ("..", ["outside.mp3"]),
            ("", ["ignored.wav"]),
            ("", ["untagged.mp3"] * 33),
        ):
            with self.subTest(folder=folder, files=files), self.assertRaises(HTTPError) as error:
                self.metadata(folder, files)
            self.assertEqual(error.exception.code, 400)
        for identifier in ("../outside.mp3", r"Folder\test.mp3", "ignored.wav", self.identifier):
            with self.subTest(identifier=identifier), self.assertRaises(HTTPError) as error:
                # Even a valid signature cannot authorize traversal or a different format.
                signature = (
                    "invalid"
                    if identifier == self.identifier
                    else track_signature(server.APP_TOKEN, self.root.resolve(), identifier)
                )
                self.get("audio", {"id": identifier, "signature": signature})
            self.assertEqual(error.exception.code, 404)
        query = {
            "id": self.identifier,
            "signature": self.catalog("tracks", folder="Folder/Subfolder/Deep")["tracks"][0][
                "signature"
            ],
        }
        self.store.patch_settings({"musicDirectory": ""})
        with self.assertRaises(HTTPError) as error:
            self.get("audio", query)
        self.assertEqual(error.exception.code, 404)

    def test_ranges(self):
        self.assertEqual(byte_range("bytes=-4", 12), (8, 12))
        self.assertEqual(byte_range("bytes=4-", 12), (4, 12))
        self.assertEqual(byte_range("bytes=4-20", 12), (4, 12))
        for header in ("bytes=-0", "bytes=1-0", "bytes=0-1,4-5", "bytes=12-"):
            with self.subTest(header=header), self.assertRaises(ValueError):
                byte_range(header, 12)
