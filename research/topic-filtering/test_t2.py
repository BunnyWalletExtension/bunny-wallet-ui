import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

from t0 import TOPICS, key
from t2 import (best_threshold, calibrate, centers, crossfit, normalize, prediction, project,
                reviewed, similarities)


class TopicCentroids(unittest.TestCase):
    def test_normalized_multilabel(self):
        x = normalize(np.array([[3., 0.], [0., 2.]]))
        bank, counts = centers(x, np.array([[1, 1], [0, 1]], dtype=bool))
        np.testing.assert_array_equal(counts, [1, 2])
        np.testing.assert_allclose(bank, [[1., 0.], [2**-.5, 2**-.5]])
        with self.assertRaises(ValueError):
            normalize(np.zeros((1, 2)))

    def test_separate_banks_and_missing_topic(self):
        rows = [dict(item_type=t) for t in ("news", "market", "news")]
        x = np.array([[1., 0.], [0., 1.], [0., 1.]])
        y = np.array([[True, False], [True, True]])
        sims, banks, counts = similarities(rows, x, np.array([0, 1]), y, True)
        np.testing.assert_array_equal(counts["news"], [1, 0])
        np.testing.assert_allclose(banks["news"][1], banks["shared"][1])
        np.testing.assert_allclose(sims[2], [0., 1.])
        np.testing.assert_allclose(sims[1], [1., 1.])

    def test_centering_ignores_other_splits(self):
        x = np.array([[1., 0.], [0., 1.], [0., -1.]])
        vectors, origin = project(x, np.array([0, 1]), True)
        np.testing.assert_allclose(origin, [.5, .5])
        np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), 1.)
        np.testing.assert_allclose(vectors[0], -vectors[1])

    def test_ties_and_sparse_classes(self):
        # All rows with identical scores must count, including false positives.
        self.assertEqual(best_threshold(np.array([.8, .5, .5, .5, .5]),
                                        np.array([1, 1, 0, 0, 0])), .8)
        limits, common = calibrate(np.array([[.9, .3], [.8, .1], [.7, .2]]),
                                   np.array([[1, 1], [1, 0], [1, 0]]))
        np.testing.assert_allclose(limits, [.7, common])

    def test_no_self_calibration(self):
        values = np.array([[.1], [.2], [.8], [.9]])
        truth = np.ones_like(values, dtype=bool)
        groups = np.array(["a", "a", "b", "c"])
        first = crossfit(values, truth, groups)
        truth[:2] = False
        second = crossfit(values, truth, groups)
        np.testing.assert_allclose(first[:2], second[:2])
        np.testing.assert_allclose(first[:2], [[.8], [.8]])

    def test_ignore_test_and_unseen_labels(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "labels.csv"
            rows = [dict(item_id=str(i), split=s)
                    for i, s in enumerate(("build", "dev", "test", "unseen_source"))]
            path.write_text("review_id,labels\n" + "".join(
                f"{key(str(i))},{t}\n" for i, t in enumerate(("Science", "none", "bad", "bad"))))
            self.assertEqual(reviewed(rows, path), {0: {"Science"}, 1: set()})

    def test_abstention_and_order(self):
        row = dict(item_id="a", item_type="news", title="x", source="News", split="dev")
        values = np.zeros(len(TOPICS))
        limits = np.full(len(TOPICS), .5)
        self.assertEqual(prediction(row, values, limits, "test")["status"], "unknown")
        values[:2] = [.5, .8]
        result = prediction(row, values, limits, "test")
        self.assertEqual(result["primary"], TOPICS[1])
        self.assertEqual(result["secondary"], [TOPICS[0]])
