import unittest
from collections import defaultdict

from score import records
from split import DEST, HELD, link
from t0 import OUT, utc
from t1 import predict


class SplitTest(unittest.TestCase):
    def test_distinct_entities_and_dates(self):
        rows = [dict(item_id=str(i), source=s, title=t, item_type="market")
                for i, (s, t) in enumerate([
                    ("Kalshi", "Who will be the next Secretary-General of NATO?"),
                    ("Polymarket", "Who will be the next Secretary-General of the UN?"),
                    ("Kalshi", "Highest temperature in NYC on Dec 15, 2026?"),
                    ("Polymarket", "Highest temperature in New York City on December 15?"),
                    ("Polymarket", "Highest temperature in New York City on December 16?")])]
        link(rows)
        self.assertEqual(rows[2]["group"], rows[3]["group"])
        self.assertEqual(len({r["group"] for r in rows}), 4)

    def test_unseen_vocabulary(self):
        rows = [dict(item_id=str(i), group=str(i), source="News", item_type="news",
                     split=arm, title=t) for i, (arm, t) in enumerate([
                         ("build", "Senate election"), ("test", "Bitcoin BTC")])]
        first, second = predict(rows, .1)
        self.assertEqual(first["primary"], "Politics")
        self.assertIsNone(second["primary"])

    @unittest.skipUnless((DEST / "items.jsonl").exists(), "local snapshots required")
    def test_frozen_split(self):
        rows = list(records(DEST / "items.jsonl"))
        self.assertEqual(len(rows), len({r["item_id"] for r in rows}))
        groups, contracts = defaultdict(set), defaultdict(set)
        pilot = {r["item_id"] for r in records(OUT / "queue.jsonl")}
        sample = {r["item_id"] for r in records(DEST / "queue.jsonl")}
        self.assertEqual(len(sample), 300)
        self.assertFalse({r["group"] for r in rows if r["item_id"] in pilot} &
                         {r["group"] for r in rows if r["item_id"] in sample})
        for r in rows:
            arm = r["split"]
            if arm not in ("build", "dev", "test", "unseen_source"):
                continue
            groups[r["group"]].add(arm)
            if r.get("publisher") in HELD:
                self.assertEqual(arm, "unseen_source")
            if arm == "test":
                self.assertEqual(r["wave"], 3)
                self.assertGreater(utc(r["date"]), utc("2026-12-14T16:18:02.087051Z"))
            for c in r.get("contracts", []):
                contracts[c["id"]].add(arm)
        self.assertTrue(all(len(v) == 1 for v in groups.values()))
        self.assertTrue(all(len(v) == 1 for v in contracts.values()))
        for source in ("News", "Kalshi", "Polymarket"):
            def dates(arm):
                return [utc(r.get("first_open", r["date"])) for r in rows
                        if r["source"] == source and r["split"] == arm]
            self.assertLess(max(dates("build")), min(dates("dev")))
