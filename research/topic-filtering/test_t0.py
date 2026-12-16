import unittest

from t0 import blind, cluster, market_rows, prediction, sample, utc
from score import metrics, parse


class TopicAudit(unittest.TestCase):
    def test_unclassified_opt_in_still_filters_inactive(self):
        page = dict(venue="Kalshi", file="a", observed_at="2026-01-01T00:00:00Z")
        contract = dict(ticker="x", title="Will it happen?", rules_primary="Yes",
                        open_time="2025-01-01T00:00:00Z", close_time="2027-01-01T00:00:00Z")
        event = dict(title="Will it happen?", event_ticker="a", markets=[
            dict(contract, status=s) for s in ("active", "closed")])
        args = page, dict(events=[event]), utc(page["observed_at"])
        self.assertEqual(list(market_rows(*args)), [])
        row, = market_rows(*args, include_unknown=True)
        self.assertIsNone(row["topic"])

    def test_cluster(self):
        self.assertEqual(cluster("market", "Rain?"), cluster("market", "RAIN"))
        self.assertNotEqual(cluster("market", "1.5"), cluster("market", "15"))

    def test_blind_sampling(self):
        rows = [prediction(str(i), source, "Test?", dict(topic=None, secondary=[],
                subtopic=None), v2=False, contracts=[]) for i, source in
                enumerate(("Kalshi", "Polymarket"))]
        (arm, row), = sample(rows, 1, 1)
        self.assertEqual(arm, "miss")
        self.assertEqual(set(blind(row)), {"review_id", "title", "item_type", "examples", "labels"})
        self.assertFalse(blind(row)["labels"])
        self.assertEqual(sum(row["topic_scores"].values()), 0)

    def test_review_states(self):
        for value in ("", "none|Sports", "Sports|Sports", "sport"):
            with self.assertRaises(ValueError):
                parse(value)
        self.assertIsNone(parse("unknown"))
        self.assertEqual(parse("none"), set())

    def test_multilabel(self):
        result, _ = metrics([(parse("Sports|Finance"), {"Sports"}),
                             (None, {"Sports"}), (set(), set())])
        self.assertEqual(result["scored"], 2)
        self.assertEqual(result["exact"], .5)
        self.assertEqual(result["micro_f1"], .666667)
        self.assertEqual(result["macro_f1"], .5)
