import unittest

from mika.quest_relay import QuestRelay


class RelayTests(unittest.TestCase):
    def test_speech_follows_the_desktop_player_without_music_analysis(self):
        relay = QuestRelay()
        relay.headset("one", {}, 1)
        speech = {"mouth": 0.8, "face": {"emotion": "happy", "weight": 1}}
        relay.desktop({"speech": speech}, 1.1)
        self.assertEqual(relay.headset("one", {}, 1.2)["speech"], speech)
        self.assertIsNone(relay.headset("one", {}, 1.5)["speech"])
        relay.desktop({"speech": speech}, 1.6)
        relay.desktop({"speech": None}, 1.7)
        self.assertIsNone(relay.headset("one", {}, 1.8)["speech"])

    def test_feature_gap_is_distinct_from_stopping_analysis(self):
        relay = QuestRelay()
        room = {"source": "pc"}
        relay.headset("one", room, 1)
        relay.desktop({"running": True, "features": {"energy": 0.9}}, 1.1)
        gap = relay.headset("one", room, 2)
        self.assertIsNone(gap["features"])
        self.assertTrue(gap["running"])
        relay.desktop({"running": False}, 2.1)
        self.assertFalse(relay.headset("one", room, 2.2)["running"])

    def test_only_a_live_room_receives_activity_and_confirmation(self):
        relay = QuestRelay()
        self.assertFalse(relay.desktop({}, 1)["active"])
        relay.headset("one", {"ready": True, "source": "pc"}, 2)
        packet = {"id": "abc", "kind": "remark", "text": "Hi"}
        self.assertFalse(relay.desktop({"room": "old", "enqueue": packet}, 2.9)["accepted"])
        self.assertTrue(relay.desktop({"room": "one", "enqueue": packet}, 3)["accepted"])
        first = relay.headset("one", {"ready": True}, 3.1)
        self.assertEqual(first["event"], packet)
        self.assertEqual(relay.headset("one", {"ready": True}, 3.2)["event"], packet)
        relay.headset("one", {"result": {"id": "abc", "played": True}}, 3.3)
        self.assertEqual(relay.desktop({}, 3.4)["results"], {"abc": True})
        self.assertIsNone(relay.headset("one", {}, 3.5)["event"])
        self.assertFalse(relay.desktop({}, 10)["active"])

    def test_no_pc_features_outside_explicit_pc_mode_or_after_expiry(self):
        link = QuestRelay()
        link.headset("a", {"source": "pc"}, 10)
        link.desktop({"features": {"energy": 0.9}}, 10.1)
        self.assertEqual(link.headset("a", {"source": "pc"}, 10.2)["features"]["energy"], 0.9)
        self.assertIsNone(link.headset("a", {"source": "pc"}, 11)["features"])
        self.assertIsNone(link.headset("a", {"source": "quest"}, 11.1)["features"])
        self.assertFalse(link.headset("a", {"leave": True}, 11.2)["active"])
        self.assertFalse(link.desktop({}, 11.3)["active"])

    def test_busy_or_disconnected_room_does_not_consume_remarks(self):
        link = QuestRelay()
        packet = {"id": "1", "kind": "remark", "text": "Hi"}
        link.headset("a", {"ready": False}, 1)
        self.assertFalse(link.desktop({"room": "a", "enqueue": packet}, 1.1)["accepted"])
        self.assertFalse(link.desktop({"room": "a", "enqueue": packet}, 6)["accepted"])
