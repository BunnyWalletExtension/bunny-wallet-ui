import math
import unittest
from collections import Counter
from importlib.util import find_spec
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

from retrieve import BM25, keyword, rrf, tokens


class RetrievalTests(unittest.TestCase):
    def test_dates_units_and_negation(self):
        self.assertEqual(tokens('not after 2026-12-09, −25bp or 4.25%'),
                         ['not', 'after', '2026', '12', '09', '-25bps', 'or', '4.25%'])
        self.assertEqual(tokens('> 25 bps'), ['>', '25bps'])

    def test_tokens_preserve_market_terms(self):
        self.assertEqual(
            tokens('H.R. 5371; not before Dec 09: CPI YoY >= −0.2%, MoM, 25 bps. https://t.co/xyz'),
            ['h.r.', '5371', 'not', 'before', 'dec', '09', 'cpi', 'yoy', '>=', '-0.2%', 'mom', '25bps'])

    def test_bm25_uses_statistics_of_supplied_snapshot(self):
        counts = {'a': Counter(tokens('CPI rose')), 'b': Counter(tokens('CPI fell')),
                  'future': Counter(tokens('shutdown'))}
        hits = BM25(['a', 'b'], counts).search('CPI')
        self.assertEqual([hit['doc_id'] for hit in hits], ['a', 'b'])
        self.assertAlmostEqual(hits[0]['score'], math.log(1 + .5 / 2.5))
        self.assertEqual(BM25([], counts).search('CPI'), [])
        self.assertEqual(BM25(['a', 'b'], counts).search('shutdown'), [])

    def test_rrf_keeps_rank_and_branch_score(self):
        hit = lambda name, value: {'doc_id': name, 'score': value}
        rows = rrf([hit('b', 90.), hit('x', 40.)], [hit('x', .75), hit('a', .12)])
        self.assertEqual([h['doc_id'] for h in rows], ['x', 'b', 'a'])
        self.assertAlmostEqual(rows[0]['score'], 1 / 62 + 1 / 61)
        self.assertEqual(rows[0]['branches']['bm25'], {'rank': 2, 'score': 40.})
        self.assertNotIn('bm25', rows[2]['branches'])
        self.assertEqual(rrf([], []), [])

    def test_keyword_uses_website_logic(self):
        source = {
            'a': {'title': 'Next Fed decision', 'close_at': '2026-12-07'},
            'b': {'title': 'Fed rate decision', 'close_at': '2026-12-08'},
            'elsewhere': {'title': 'Fed rate decision', 'close_at': '2026-12-06'},
        }
        result = keyword(source, {'snap': ['a', 'b']},
                         [{'_id': 'q', 'snapshot_id': 'snap', 'text': 'Fed rate'}])
        self.assertEqual([r['doc_id'] for r in result['q']['results']], ['b', 'a'])


@unittest.skipUnless(find_spec('sentence_transformers'), 'Install requirements-retrieval.txt for vector tests')
class VectorTests(unittest.TestCase):
    def test_exact_search_ties_and_empty_snapshot(self):
        import numpy as np
        from vectors import exact_search
        vector = np.array([1, 0], dtype=np.float32)
        rows = np.array([[1, 0], [1, 0], [0, 1]], dtype=np.float32)
        self.assertEqual([r['doc_id'] for r in exact_search(rows, vector, ['a', 'b', 'c'], 2)], ['a', 'b'])
        self.assertEqual(exact_search(rows[:0], vector, [], 50), [])

    def test_changed_terms_refresh_only_the_changed_text(self):
        import numpy as np
        from vectors import catalog_vectors
        model = Mock()
        model.encode.side_effect = [np.array([[1, 0]]), np.array([[0, 1]])]
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'cache.npz'
            catalog_vectors(model, {'a': '>25bps', 'b': '>25bps'}, path, True, 2, 1)
            updated, new_count, distinct = catalog_vectors(
                model, {'a': '≥25bps', 'b': '>25bps'}, path, True, 2, 1)
            self.assertEqual((new_count, distinct), (1, 2))
            np.testing.assert_array_equal(updated, [[0, 1], [1, 0]])
            self.assertEqual(model.encode.call_args.args[0], ['≥25bps'])

    def test_resume_after_an_interrupted_group(self):
        import numpy as np
        from vectors import catalog_vectors
        model = Mock()
        texts = {str(i): f'Threshold {i}' for i in range(17)}
        model.encode.side_effect = [np.ones((16, 1)), InterruptedError(), np.ones((1, 1))]
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'cache.npz'
            with self.assertRaises(InterruptedError):
                catalog_vectors(model, texts, path, True, 1, 1)
            matrix, new_count, distinct = catalog_vectors(model, texts, path, True, 1, 1)
            self.assertEqual((new_count, distinct, matrix.shape), (1, 17, (17, 1)))
