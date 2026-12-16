import unittest

import numpy as np

from t2 import vote_calibration
from t4 import combine, metadata, nested_knn, predict, segment, topics


class FusionTests(unittest.TestCase):
    def test_metadata_never_reads_title(self):
        self.assertEqual(metadata(dict(source="News", rss_topic="Finance")), ["Finance"])
        self.assertEqual(metadata(dict(source="Kalshi", category="Sports")), ["Sports"])
        self.assertEqual(metadata(dict(source="Polymarket", tags=["bitcoin"])), ["Crypto"])

    def test_channels_vote_once_each(self):
        majority, anchored, votes = combine(["Sports"] * 2, ["Esports"], ["Esports"],
                                             ["Sports", "Esports"])
        self.assertEqual(votes["Sports"], 1)
        self.assertEqual(majority, ["Esports"])
        self.assertEqual(anchored, ["Sports", "Esports"])
        self.assertEqual(combine([], [], ["Science"], [])[1], ["Science"])
        self.assertEqual(combine([], [], [], [])[1], [])

    def test_news_policy(self):
        item = dict(item_type="news", source="News", title="abc", item_id="a", split="dev",
                    primary="Politics", secondary=["Economy"], subtopic=None,
                    rss_topic="Politics", regex_only=None)
        neighbor = dict(primary=None, secondary=[], topic_scores={})
        outputs = dict(predict(item, neighbor))
        self.assertEqual(topics(outputs["market_only"]), topics(item))
        self.assertEqual(topics(outputs["anchored"]), ["Politics"])

    def test_conflict_and_missing(self):
        self.assertEqual(segment(set(), {"A"}), "missing")
        self.assertEqual(segment({"A"}, None), "unknown")
        self.assertEqual(segment({"B"}, set()), "conflict")
        self.assertEqual(segment({"B"}, {"A"}), "conflict")
        self.assertEqual(segment({"A", "B"}, {"A"}), "extra")
        self.assertEqual(segment({"A"}, {"A", "B"}), "consistent")

    def test_zero_vote_never_passes(self):
        values = np.zeros((4, 2))
        values[:, 0] = .7
        limits, _ = vote_calibration(values, np.ones_like(values, dtype=bool))
        self.assertTrue((limits > 0).all())

    def test_nested_cv_holds_out_group(self):
        rng = np.random.default_rng(41)
        x = rng.normal(size=(40, 8))
        y = rng.random((40, 3)) > .5
        groups = np.repeat(np.arange(20), 2)
        scores, limits, folds = nested_knn(x, y, groups)
        np.testing.assert_array_equal(folds[::2], folds[1::2])
        held = folds == folds[0]
        y[held] = ~y[held]
        changed, thresholds, _ = nested_knn(x, y, groups)
        np.testing.assert_allclose(scores[held], changed[held])
        np.testing.assert_allclose(limits[held], thresholds[held])
