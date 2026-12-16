import unittest
from types import SimpleNamespace

from v2_weights import names_only
from v2_weights_eval import bounds, hit, pairs


class WeightTests(unittest.TestCase):
    def test_hit_with_incomplete_grades(self):
        self.assertEqual(hit(['a', 'b', 'c'], {'a': 2}), 1)
        self.assertIsNone(hit(['a', 'b', 'c'], {'a': 1}))
        self.assertEqual(hit(['a', 'b', 'c', 'd'], {'a': 1, 'b': 0, 'c': 0, 'd': 2}), 0)

    def test_bounds_fill_same_labels_on_both_sides(self):
        ids = ['a', 'b', 'c']
        self.assertEqual(bounds(ids, ids, {'a': 2}, ['b', 'c']), (0, 0))
        lo, hi = bounds(['a', 'b', 'c'], ['d', 'b', 'c'], {'a': 1, 'b': 0, 'c': 0}, ['d'])
        self.assertLess(lo, 0)
        self.assertGreater(hi, 0)

    def test_entity_bonus_keeps_candidates_and_empty_query_order(self):
        query = SimpleNamespace(entities={'asset:bitcoin'})
        empty = SimpleNamespace(entities=set())
        signals = {'a': empty, 'b': query}
        self.assertEqual(names_only(['a','b'], empty, signals), ['a','b'])
        self.assertEqual(names_only(['a','b'], query, signals), ['b','a'])

    def test_method_pairs_preserve_topic_switch(self):
        rows = list(pairs())
        self.assertEqual(len({m for pair in rows for m in pair}), 32)
        for a,b in rows:
            self.assertEqual(a.endswith('+topic'), b.endswith('+topic'))
            self.assertEqual(a.startswith('B'), b.startswith('WB'))
