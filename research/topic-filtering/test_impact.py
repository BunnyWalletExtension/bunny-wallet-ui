import unittest

from impact import rerank, weights


class TopicRanking(unittest.TestCase):
    def test_missing(self):
        self.assertEqual(weights(None), {})
        hits = ["a", "b", "c"]
        self.assertEqual(rerank(hits, {}, {"b": {"Crypto": 1}}), hits)
        self.assertEqual(rerank(hits, {"Crypto": 1}, {}), hits)

    def test_missing_keeps_slot_and_all_survive(self):
        hits = ["a", "b", "c", "d", "e"]
        docs = {d: {"Politics": 1} for d in "abce"}
        docs["e"] = {"Finance": 1}
        ordered = rerank(hits, {"Finance": 1}, docs)
        self.assertEqual(ordered[3], "d")
        self.assertEqual(ordered[2], "e")
        self.assertCountEqual(ordered, hits)
        self.assertEqual(hits, list("abcde"))

    def test_secondary_on_both_sides(self):
        row = weights(dict(primary="Economy", secondary=["Finance"]))
        self.assertEqual(row, {"Economy": 1., "Finance": .5})
        docs = {d: {"Science": 1} for d in "abcdefgh"}
        docs["h"] = {"Technology": 1., "Finance": .5}
        self.assertEqual(rerank(list(docs), row, docs), list("abcdefgh"))
        docs["i"] = docs.pop("h")
        docs["h"] = {"Science": 1}
        self.assertEqual(rerank(list("abcdefghi"), row, docs)[7], "i")

    def test_no_topic_filter(self):
        hits = ["a", "b"]
        self.assertEqual(rerank(hits, {"Finance": 1},
                                 {"a": {"Sports": 1}, "b": {"Finance": 1}}), ["b", "a"])
