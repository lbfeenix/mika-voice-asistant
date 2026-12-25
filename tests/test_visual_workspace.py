"""Visual workspace data, action validation and isolated place resolution."""

import json
from io import BytesIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from mika import server
from mika.local_tools import LocalTools
from mika.recent_research import PUBLIC_SOURCES, RESEARCH_TOOL, RecentResearch
from mika.storage import Store, validated_settings
from mika.world_map import WorldMap
from mika.web_citations import research_citations
from scripts import install_visual_tools


class VisualWorkspaceTests(unittest.TestCase):
    def test_world_install_refuses_to_change_running_map(self):
        with (
            patch.object(install_visual_tools.socket, "socket") as socket_factory,
            patch.object(install_visual_tools, "checkout") as checkout,
        ):
            socket_factory.return_value.__enter__.return_value.connect_ex.return_value = 0
            with self.assertRaisesRegex(RuntimeError, "Exit Mika"):
                install_visual_tools.install_world()
        checkout.assert_not_called()

    def test_geocoding_limits_requests_to_each_provider(self):
        world = WorldMap(".")
        with (
            patch("mika.world_map.urlopen", side_effect=lambda *a, **k: BytesIO(b"{}")),
            patch("mika.world_map.time.monotonic", side_effect=[10, 10, 10.25, 10.25, 10.5, 11]),
            patch("mika.world_map.time.sleep") as sleep,
        ):
            world._read_json("https://photon.example/api", {})
            world._read_json("https://geonames.example/api", {})
            world._read_json("https://photon.example/api", {})
        sleep.assert_called_once_with(0.5)

    def test_recent_research_disables_unrequested_sources(self):
        self.assertEqual(
            RESEARCH_TOOL["inputSchema"]["properties"]["source"]["enum"],
            ["public", *PUBLIC_SOURCES],
        )
        report = {"query": "Mika", "window_days": 30, "source_status": {}, "results": []}
        process = Mock(returncode=0)
        process.communicate.return_value = (json.dumps(report), "")
        process.poll.return_value = 0
        with (
            patch.object(RecentResearch, "available", return_value=True),
            patch("mika.recent_research.subprocess.Popen") as popen,
        ):
            popen.return_value.__enter__.return_value = process
            result = RecentResearch(".").run(
                {"query": "Mika", "days": 30, "depth": "normal", "source": "hackernews"}
            )
        self.assertEqual(result, report)
        command = popen.call_args.args[0]
        self.assertIn("--no-browser-cookies", command)
        environment = popen.call_args.kwargs["env"]
        self.assertEqual(environment["LAST30DAYS_SKIP_KEYCHAIN"], "1")
        self.assertEqual(environment["LAST30DAYS_NO_STAR_PROMPT"], "1")
        self.assertEqual(
            set(environment["EXCLUDE_SOURCES"].split(",")),
            {"corpus", "jobs", "patents", "reddit", "yahoo_finance"},
        )

    def test_optional_research_helpers_share_local_path_and_arxiv_lock(self):
        with tempfile.TemporaryDirectory() as directory:
            research = RecentResearch(directory)
            process = Mock(returncode=0)
            process.communicate.return_value = (
                json.dumps(
                    {"query": "Mika", "window_days": 30, "source_status": {}, "results": []}
                ),
                "",
            )
            process.poll.return_value = 0
            with (
                patch.object(research, "available", return_value=True),
                patch(
                    "mika.recent_research.shutil.which", side_effect=lambda command, path: command
                ),
                patch("mika.recent_research.subprocess.Popen") as popen,
            ):
                self.assertIn("arxiv", research.status()["sources"])
                self.assertIn("news_rss", research.status()["sources"])
                popen.return_value.__enter__.return_value = process
                research.run({"query": "Mika", "days": 30, "depth": "quick", "source": "arxiv"})
                environment = popen.call_args.kwargs["env"]
                self.assertEqual(
                    Path(environment["MIKA_ARXIV_LOCK_FILE"]).parent,
                    Path(directory) / ".local" / "last30days-tools",
                )
                self.assertEqual(environment["LAST30DAYS_NEWS_RSS_SOURCES"], "google,bing")

    def test_bluesky_credentials_are_optional_and_hidden(self):
        with tempfile.TemporaryDirectory() as directory:
            research = RecentResearch(directory)
            with patch("mika.recent_research.protect", side_effect=lambda value, **kw: value):
                self.assertNotIn(
                    "bluesky", research.definition()["inputSchema"]["properties"]["source"]["enum"]
                )
                status = research.save_credentials(
                    {"handle": "mika.example", "password": "aaaa-bbbb-cccc-dddd"}
                )
                self.assertEqual(status["handle"], "mika.example")
                self.assertTrue(status["connected"])
                self.assertNotIn("password", status)
                self.assertIn(
                    "bluesky", research.definition()["inputSchema"]["properties"]["source"]["enum"]
                )
                self.assertNotIn("reddit", status["sources"])
                with (
                    patch.object(research, "available", return_value=True),
                    patch("mika.recent_research.subprocess.Popen") as popen,
                ):
                    process = popen.return_value.__enter__.return_value
                    process.returncode = 0
                    process.poll.return_value = 0
                    process.communicate.return_value = (
                        json.dumps(
                            {"query": "Mika", "window_days": 30, "source_status": {}, "results": []}
                        ),
                        "",
                    )
                    research.run(
                        {"query": "Mika", "days": 30, "depth": "quick", "source": "bluesky"}
                    )
                    self.assertEqual(
                        popen.call_args.kwargs["env"]["BSKY_APP_PASSWORD"], "aaaa-bbbb-cccc-dddd"
                    )
                    self.assertNotIn("aaaa-bbbb-cccc-dddd", popen.call_args.args[0])
                    research.run(
                        {"query": "Mika", "days": 30, "depth": "quick", "source": "github"}
                    )
                    self.assertNotIn("BSKY_APP_PASSWORD", popen.call_args.kwargs["env"])
                    with self.assertRaisesRegex(ValueError, "unavailable"):
                        research.run(
                            {"query": "Mika", "days": 30, "depth": "quick", "source": "reddit"}
                        )
                self.assertFalse(
                    research.save_credentials({"handle": "", "password": ""})["connected"]
                )
                self.assertFalse(research.credentials_path.exists())

    def test_world_dependency_patch_is_idempotent(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            manifest = target / "package.json"
            manifest.write_text("old\n", encoding="utf-8")
            dependency_patch = target / "dependencies.patch"
            dependency_patch.write_text(
                "--- a/package.json\n+++ b/package.json\n@@ -1 +1 @@\n-old\n+new\n",
                encoding="utf-8",
            )
            with patch.object(install_visual_tools, "WORLD_DEPENDENCIES_PATCH", dependency_patch):
                install_visual_tools.patch_world_dependencies(target)
                install_visual_tools.patch_world_dependencies(target)
            self.assertEqual(manifest.read_text(encoding="utf-8"), "new\n")

    def test_map_contains_unpinned_knowledge_and_tracks_edits(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            memory = store.change_knowledge(
                {"action": "save", "kind": "memory", "title": "Camera", "content": "Lens"}
            )["id"]
            project = store.change_knowledge(
                {"action": "save", "kind": "project", "title": "Mika"}
            )["id"]
            self.assertEqual(set(store.knowledge_map()), {"topic", "memory", "project"})
            self.assertEqual(store.knowledge_map()["memory"][0]["id"], memory)
            self.assertEqual(store.knowledge_map()["project"][0]["id"], project)
            self.assertEqual(store.knowledge_pins(), [])
            store.change_knowledge(
                {"action": "save", "kind": "project", "id": project, "title": "Mika workspace"}
            )
            self.assertEqual(store.find_knowledge_map_item("project", "mika workspace"), project)
            store.change_knowledge({"action": "delete", "kind": "project", "id": project})
            self.assertEqual(store.knowledge_map()["project"], [])

    def test_relative_position_and_configurable_phrases(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            position = {"x": 0.3, "y": 0.7}
            store.patch_settings({"workspaceAvatarPosition": position})
            self.assertEqual(
                Store(directory).effective_settings()["workspaceAvatarPosition"], position
            )
            for invalid in ({"x": -1, "y": 0}, {"x": True, "y": 0}, {"x": 0}, None):
                with self.assertRaises(ValueError):
                    validated_settings({"workspaceAvatarPosition": invalid})
            events = store.resolved_events()
            event = next(item for item in events if item["event"] == "visual-world-context")
            event["phrases"]["cs"] = []
            store.patch_settings({"eventReactions": events})
            self.assertEqual(
                next(
                    item
                    for item in Store(directory).resolved_events()
                    if item["event"] == event["event"]
                )["phrases"]["cs"],
                [],
            )

    def test_astronomy_preferences_persist(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            preference = {
                "mode": "solar",
                "magnetic": True,
                "satellites": True,
                "solarSystem": False,
            }
            store.patch_settings({"workspaceAstronomy": preference})
            self.assertEqual(
                Store(directory).effective_settings()["workspaceAstronomy"], preference
            )
            for invalid in (None, {}, dict(preference, mode="moon"), dict(preference, magnetic=1)):
                with self.assertRaises(ValueError):
                    validated_settings({"workspaceAstronomy": invalid})

    def test_manual_visual_commands_are_retired_from_existing_configuration(self):
        retired = {
            "visual-earth",
            "visual-layer-earthquakes",
            "visual-layer-flights",
            "visual-layer-satellites",
            "visual-magnetic-field",
            "visual-satellites",
            "visual-solar-system",
        }
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            self.assertTrue(retired.isdisjoint(item["event"] for item in store.resolved_events()))
            event = next(
                item for item in store.resolved_events() if item["event"] == "visual-world"
            )
            old = [dict(event, id=f"old-{name}", event=name) for name in sorted(retired)]
            config = json.loads(store.config_path.read_text(encoding="utf-8"))
            config["values"]["eventReactions"] = [event, *old]
            config["values"]["companionStates"] = [
                {
                    "id": "map-state",
                    "name": "Map",
                    "animation": "",
                    "startEvents": [event["id"], *[item["id"] for item in old]],
                    "endEvents": [item["id"] for item in old],
                    "disableRemarks": True,
                    "disableIdle": False,
                }
            ]
            store.config_path.write_text(json.dumps(config), encoding="utf-8")
            reopened = Store(directory)
            self.assertEqual(reopened.resolved_events()[0], event)
            self.assertTrue(
                retired.isdisjoint(item["event"] for item in reopened.resolved_events())
            )
            saved = json.loads(store.config_path.read_text(encoding="utf-8"))["values"]
            self.assertEqual(saved["eventReactions"], [event])
            self.assertEqual(saved["companionStates"][0]["startEvents"], [event["id"]])
            self.assertEqual(saved["companionStates"][0]["endEvents"], [])

    def test_structured_visual_tools(self):
        with tempfile.TemporaryDirectory() as directory:
            values = Store(directory).effective_settings()
            world_event = next(
                item for item in values["eventReactions"] if item["event"] == "visual-world"
            )
            self.assertTrue(world_event["enabled"])
            self.assertTrue(world_event["text"]["cs"])
            self.assertTrue(world_event["text"]["en"])
            event_ids = [
                item["id"]
                for item in values["eventReactions"]
                if item["event"].startswith("visual-")
            ]
            tools = LocalTools(values, [], event_ids)
            action = tools.validate_call(
                {"name": "show_world_place", "arguments": json.dumps({"place": "Prague, Czechia"})}
            )
            self.assertEqual(action.visual_place, "Prague, Czechia")
            self.assertFalse(action.near_view)
            self.assertEqual(action.place_type, "auto")
            action = tools.validate_call(
                {
                    "name": "show_world_place",
                    "arguments": json.dumps(
                        {
                            "place": "Prague, Czechia",
                            "layers": ["rail", "local-dams"],
                            "nearView": True,
                            "placeType": "city",
                        }
                    ),
                }
            )
            self.assertEqual(action.visual_layers, ("rail", "local-dams"))
            self.assertTrue(action.near_view)
            self.assertEqual(action.place_type, "city")
            with self.assertRaisesRegex(ValueError, "Invalid map place"):
                tools.validate_call(
                    {
                        "name": "show_world_place",
                        "arguments": json.dumps({"place": "Old Town", "nearView": "false"}),
                    }
                )
            action = tools.validate_call(
                {
                    "name": "show_knowledge_item",
                    "arguments": json.dumps({"kind": "topic", "title": "Camera"}),
                }
            )
            self.assertEqual(action.visual_kind, "topic")
            self.assertEqual(action.visual_title, "Camera")
            with self.assertRaises(ValueError):
                tools.validate_call(
                    {
                        "name": "show_knowledge_item",
                        "arguments": json.dumps({"kind": "conversation", "title": "Camera"}),
                    }
                )
            self.assertNotIn("show_world_place", LocalTools(values, [], []).names)

    def test_world_context_accepts_only_supported_layers(self):
        value = {"type": "world", "place": "Prague", "layers": ["earthquakes"]}
        self.assertEqual(server.validate_visual_context(value)["layers"], ["earthquakes"])
        for invalid in ("earthquakes", ["unknown"], ["flights"] * 4):
            with self.assertRaises(ValueError):
                server.validate_visual_context({**value, "layers": invalid})

    def test_map_access_keys_are_validated_and_saved_independently(self):
        with tempfile.TemporaryDirectory() as directory:
            world = WorldMap(Path(directory))
            with (
                patch(
                    "mika.world_map.protect", side_effect=lambda value, decrypt=False: value[::-1]
                ),
                patch.object(world, "key_settings", return_value={}),
                patch.object(world, "close") as close,
            ):
                world.save_keys({"FIRMS_MAP_KEY": "test-key"}, 8765)
                world.save_keys({"OPENAQ_API_KEY": "another-key"}, 8765)
                self.assertEqual(
                    world.saved_keys(),
                    {"FIRMS_MAP_KEY": "test-key", "OPENAQ_API_KEY": "another-key"},
                )
                self.assertNotIn(b"test-key", world.key_path.read_bytes())
                world.save_keys({"FIRMS_MAP_KEY": ""}, 8765)
                self.assertEqual(world.saved_keys(), {"OPENAQ_API_KEY": "another-key"})
                self.assertEqual(close.call_count, 3)
                with self.assertRaises(ValueError):
                    world.save_keys({"UNRECOGNIZED_API_KEY": "test-key"}, 8765)

    def test_astronomy_context_accepts_independent_earth_layers(self):
        value = {
            "type": "astronomy",
            "mode": "earth",
            "magnetic": True,
            "satellites": True,
            "solarSystem": False,
        }
        self.assertEqual(server.validate_visual_context(value), value)
        with self.assertRaises(ValueError):
            server.validate_visual_context({**value, "magnetic": "yes"})
        self.assertEqual(
            server.validate_visual_context({"type": "astronomy", "mode": "magnetic"}),
            {"type": "astronomy", "mode": "magnetic"},
        )

    def test_ambiguous_names_return_choices_and_qualified_location_is_verified(self):
        world = WorldMap(Path.cwd())

        def feature(country, code, coordinates):
            return {
                "properties": {
                    "name": "Prague",
                    "country": country,
                    "countrycode": code,
                    "type": "city",
                },
                "geometry": {"coordinates": coordinates},
            }

        results = {
            "features": [
                feature("Czechia", "CZ", [14.42, 50.08]),
                feature("United States", "US", [-96.68, 35.48]),
            ]
        }
        with (
            patch.object(
                world,
                "_read_json",
                side_effect=[results, {"results": []}, results, {"results": []}],
            ),
            patch.object(world, "start"),
            patch.object(
                world, "_view", return_value={"camera": {"lat": 50.08, "lon": 14.42}}
            ) as invoke,
        ):
            ambiguous = world.locate("Prague", 8765)
            self.assertEqual(len(ambiguous["choices"]), 2)
            invoke.assert_called_once()
            self.assertEqual(ambiguous["place"], ambiguous["choices"][0]["label"])
            self.assertEqual(ambiguous["view"]["annotations"][0]["longitude"], 14.42)
            resolved = world.locate("Prague, Czechia", 8765)
            self.assertEqual(resolved["place"], "Prague, Czechia")
            self.assertEqual(resolved["view"]["annotations"][0]["latitude"], 50.08)
            self.assertEqual(invoke.call_args.args[0]["camera"]["lon"], 14.42)
        with self.assertRaises(ValueError):
            world.select({"label": "Invalid", "latitude": float("nan"), "longitude": 0}, 8765)

    def test_similar_bridge_name_and_city_rank_ahead_of_other_matches(self):
        world = WorldMap(Path.cwd())
        features = [
            {
                "properties": {"name": name, "city": city},
                "geometry": {"coordinates": coordinates},
            }
            for name, city, coordinates in [
                ("Karlův most", "Other city", [16, 49]),
                ("Karlův most", "Praha", [14.411, 50.086]),
            ]
        ]
        with (
            patch.object(
                world, "_read_json", side_effect=[{"features": features}, {"results": []}]
            ),
            patch.object(world, "start"),
            patch.object(world, "_view", return_value={}),
        ):
            result = world.locate("Karlov most v Praze", 8765)
        self.assertEqual(result["place"], "Karlův most, Praha")
        self.assertEqual(result["view"]["annotations"][0]["longitude"], 14.411)
        self.assertEqual(len(result["choices"]), 2)

    def test_country_names_resolve_to_the_country_without_external_geocoding(self):
        world = WorldMap(Path.cwd())
        with (
            patch.object(world, "_read_json") as geocode,
            patch.object(world, "start"),
            patch.object(world, "_view", side_effect=lambda arguments: arguments) as invoke,
        ):
            for name in ("Japonsko", "Japan", "JAPONSKO", "JPN"):
                result = world.locate(name, 8765)
                self.assertEqual(result["place"], "Japan")
                self.assertEqual(result["source"], "Natural Earth / tzdata")
                self.assertEqual(
                    invoke.call_args.args[0]["camera"],
                    {"lat": 36.7, "lon": 138, "altitude_m": 1500000},
                )
            geocode.assert_not_called()

    def test_explicit_country_retries_when_global_candidates_are_all_elsewhere(self):
        world = WorldMap(Path.cwd())

        def result(code):
            return {
                "features": [
                    {
                        "properties": {"name": "Lakeview", "type": "city", "countrycode": code},
                        "geometry": {"coordinates": [12, 45]},
                    }
                ]
            }

        with patch.object(
            world, "_read_json", side_effect=[result("CA"), result("FR"), {}]
        ) as lookup:
            places = world.candidates("Lakeview, France")
            self.assertEqual([place["countryCode"] for place in places], ["FR"])
            self.assertEqual(lookup.call_args_list[1].args[1]["q"], "Lakeview, France")

    def test_czech_country_qualifier_restricts_local_places(self):
        world = WorldMap(Path.cwd())
        response = {
            "features": [
                {
                    "properties": {
                        "name": "Tokyo",
                        "countrycode": "JP",
                        "country": "Japan",
                        "type": "city",
                    },
                    "geometry": {"coordinates": [139.69, 35.68]},
                },
                {
                    "properties": {
                        "name": "Tokyo",
                        "countrycode": "US",
                        "country": "United States",
                        "type": "city",
                    },
                    "geometry": {"coordinates": [-100, 40]},
                },
            ]
        }
        with patch.object(world, "_read_json", side_effect=[response, {"results": []}]) as geocode:
            choices = world.candidates("Tokyo, Japonsko")
            self.assertEqual([item["countryCode"] for item in choices], ["JP"])
            self.assertEqual(geocode.call_args_list[0].args[1]["q"], "Tokyo")
            self.assertEqual(geocode.call_args_list[1].args[1]["countryCode"], "JP")

    def test_global_search_respects_intent_and_only_uses_explicit_proximity(self):
        world = WorldMap(Path.cwd())
        features = [
            {
                "properties": {
                    "name": "Oakton",
                    "type": category,
                    "countrycode": "US",
                    "state": state,
                },
                "geometry": {"coordinates": [lon, lat]},
            }
            for category, state, lon, lat in [
                ("state", "Oakton", -120, 47),
                ("town", "West", -115, 46),
                ("city", "Federal District", -77, 39),
            ]
        ]
        cities = [
            {
                "name": "Oakton",
                "country_code": "US",
                "latitude": 46,
                "longitude": -115,
                "population": 25000,
                "feature_code": "PPL",
            },
            {
                "name": "Oakton F.D.",
                "country_code": "US",
                "latitude": 39.001,
                "longitude": -77.001,
                "feature_code": "PPLC",
            },
        ]
        with (
            patch.object(
                world,
                "_read_json",
                side_effect=lambda url, params: (
                    {"features": features} if "photon" in url else {"results": cities}
                ),
            ) as read,
            patch.object(world, "_map_search", return_value=0),
        ):
            self.assertEqual(world.candidates("Oakton")[0]["longitude"], -77)
            self.assertNotIn("lat", read.call_args_list[0].args[1])
            self.assertEqual(world.candidates("Oakton, USA", kind="city")[0]["longitude"], -77)
            self.assertEqual(world.candidates("Oakton, USA", kind="region")[0]["longitude"], -120)
            self.assertAlmostEqual(
                world.candidates("Oakton FD, USA", kind="city")[0]["longitude"], -77, places=2
            )
            self.assertEqual(world.candidates("Oakton", near=(46, -115))[0]["longitude"], -115)
            self.assertEqual(read.call_args_list[-2].args[1]["lon"], -115)
            self.assertEqual(world.candidates("Oakton")[0]["longitude"], -77)
            with self.assertRaisesRegex(ValueError, "Invalid map coordinates"):
                world.locate("Oakton", 8765, near={"latitude": 91, "longitude": 14})

    def test_world_map_native_search_uses_the_named_region(self):
        world = WorldMap(Path.cwd())
        if not world.node.is_file() or not world.app.is_dir():
            self.skipTest("The optional world map is required for native place matching.")
        features = [
            {"properties": {"name": "City Plaza", "state": state, "osm_key": "place"}}
            for state in ("West", "East")
        ]
        self.assertEqual(world._map_search("City Plaza, East", features), 1)
        self.assertEqual(world._map_search("Plaza", features), 0)
        self.assertEqual(world._map_search("Different", features), -1)

    def test_map_match_breaks_ties_and_landmarks_beat_same_named_services(self):
        world = WorldMap(Path.cwd())
        features = [
            {
                "properties": {"name": "Old Fort", "type": "other", "osm_key": key},
                "geometry": {"coordinates": [lon, 30]},
            }
            for key, lon in [("shop", 11), ("historic", 12)]
        ]
        with (
            patch.object(world, "_read_json", side_effect=[{"features": features}, {}] * 2),
            patch.object(world, "_map_search", return_value=1) as search,
        ):
            self.assertEqual(world.candidates("Old Fort")[0]["longitude"], 12)
            search.assert_called_once_with("Old Fort", features)
            search.return_value = 0
            self.assertEqual(world.candidates("Old Fort", kind="landmark")[0]["longitude"], 12)

    def test_address_resolves_unnamed_house_and_rejects_nearby_wrong_number(self):
        world = WorldMap(Path.cwd())

        def feature(number, longitude, name=None):
            properties = {
                "street": "Nopova",
                "housenumber": number,
                "city": "Brno",
                "postcode": "61500",
                "countrycode": "CZ",
                "country": "Česko",
                "type": "house",
            }
            if name:
                properties["name"] = name
            return {"properties": properties, "geometry": {"coordinates": [longitude, 49.2]}}

        response = {
            "features": [
                feature("174", 16.65),
                feature("123/74", 16.651),
                feature("123/74", 16.651, "Example building"),
            ]
        }
        with (
            patch.object(
                world,
                "_read_json",
                side_effect=lambda url, params: response if "photon" in url else {"results": []},
            ),
            patch.object(world, "start"),
            patch.object(world, "_view", side_effect=lambda arguments: arguments),
        ):
            for name in (
                "Nopova 74, Brno, Czechia",
                "Brno. Nopova 74.",
                "Nopova 74 Brno Česká republika",
                "Nopova 74, Brno Česká republika",
                "Nopova 123/74, Brno, Česko",
                "Nopova 74, 615 00 Brno, Česko",
            ):
                result = world.locate(name, 8765)
                self.assertIn("Nopova 123/74", result["place"])
                self.assertEqual(
                    result["view"]["camera"], {"lat": 49.2, "lon": 16.651, "altitude_m": 500}
                )
            with self.assertRaisesRegex(ValueError, "could not be located"):
                world.locate("Nopova 75, Brno, Czechia", 8765)

    def test_address_retries_localized_municipality_without_relaxing_the_house_number(self):
        world = WorldMap(Path.cwd())

        def feature(city, number):
            return {
                "properties": {
                    "street": "Via Roma",
                    "housenumber": number,
                    "city": city,
                    "countrycode": "IT",
                },
                "geometry": {"coordinates": [11, 42]},
            }

        with patch.object(
            world,
            "_read_json",
            side_effect=[
                {"features": [feature("Firenze", "12")]},
                {"features": [feature("Florence", "14"), feature("Florence", "12")]},
            ],
        ) as lookup:
            places = world.candidates("Via Roma 12, Florence, Italy")
            self.assertEqual([place["houseNumber"] for place in places], ["12"])
            self.assertNotIn("lang", lookup.call_args_list[0].args[1])
            self.assertEqual(lookup.call_args_list[1].args[1]["lang"], "en")

    def test_numbered_named_places_still_resolve(self):
        world = WorldMap(Path.cwd())
        response = {
            "features": [
                {
                    "properties": {
                        "name": "Area 51",
                        "countrycode": "US",
                        "country": "United States",
                        "type": "other",
                    },
                    "geometry": {"coordinates": [-115.8, 37.2]},
                }
            ]
        }
        with patch.object(world, "_read_json", side_effect=[response, {"results": []}]):
            self.assertEqual(world.candidates("Area 51, United States")[0]["name"], "Area 51")

    def test_context_is_independent_of_chat_cancellation_and_current_location(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory)
            store.patch_settings({"chatModel": "example", "llmEnabled": True})
            client = Mock(catalog=[{"id": "example"}])
            client.answer.return_value = (
                '{"place":"Prague, Czechia","placeType":"city","layers":["rail"]}',
                None,
            )
            with (
                patch.object(server, "DATA", store),
                patch.object(server, "model_provider", return_value=client),
                patch.object(
                    server.WORLD_MAP,
                    "locate",
                    return_value={"place": "Prague, Czechia", "view": {}},
                ) as locate,
            ):
                request = {
                    "requestId": "12345678-1234-1234-1234-123456789abc",
                    "segment": "The next event occurred in Prague.",
                    "context": "Paris, then Prague",
                    "currentPlace": "Paris",
                    "next": True,
                }
                result = server.resolve_world_context(request, 8765)
                self.assertEqual(result["place"], "Prague, Czechia")
                self.assertEqual(result["layers"], ["rail"])
                locate.assert_called_once_with("Prague, Czechia", 8765, kind="city")
                payload = json.loads(client.answer.call_args.args[1][0]["content"])
                self.assertEqual(payload["current_place"], "Paris")
                self.assertTrue(payload["next_place"])
                self.assertIsNot(client.answer.call_args.kwargs["cancel_event"], server.CHAT_CANCEL)
                self.assertFalse(server.WORLD_CONTEXT_JOBS)

    def test_research_evidence_keeps_source_links(self):
        result = json.dumps(
            {
                "results": [
                    {"title": "Example", "url": "https://example.com/article"},
                    {"title": "Missing link"},
                ]
            }
        )
        self.assertEqual(
            research_citations(result), [{"url": "https://example.com/article", "title": "Example"}]
        )


if __name__ == "__main__":
    unittest.main()
