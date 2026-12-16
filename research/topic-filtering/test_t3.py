import unittest

import numpy as np
from scipy.special import expit

from t3 import knn, logistic


class TopicClassifiers(unittest.TestCase):
    def setUp(self):
        self.x = np.array([[1., 0.], [0., 1.], [-1., 0.], [0., -1.], [.8, .6]])
        self.build = np.arange(4)
        self.labels = np.array([[1, 1], [0, 1], [0, 0], [1, 0]], dtype=bool)

    def test_knn_multilabel_and_excludes_self(self):
        result = knn(self.x, self.build, self.labels, 1)
        np.testing.assert_array_equal(result[-1], [1, 1])
        np.testing.assert_array_equal(result[0], [0, 1])
        with self.assertRaises(ValueError):
            knn(self.x, self.build, self.labels, 4)

    def test_knn_weighting(self):
        result = knn(self.x, self.build, self.labels, 2)
        self.assertTrue(.5 < result[-1, 0] < 1.)
        self.assertAlmostEqual(result[-1, 1], 1.)
        np.testing.assert_allclose(result[0], [.5, .5])

    def test_logistic_weights_use_only_build(self):
        for balanced in (False, True):
            scores, weights, bias = logistic(self.x, self.build, self.labels, balanced)
            np.testing.assert_allclose(expit(self.x @ weights.T + bias), scores)
            np.testing.assert_array_equal(scores[:4] > .5, self.labels)
            changed = self.x.copy()
            changed[-1] *= -1
            _, w, b = logistic(changed, self.build, self.labels, balanced)
            np.testing.assert_allclose(w, weights)
            np.testing.assert_allclose(b, bias)

    def test_missing_class_rejected(self):
        self.labels[:, 0] = False
        with self.assertRaises(ValueError):
            logistic(self.x, self.build, self.labels, False)
