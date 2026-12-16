import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import numpy as np

from exact_search import Catalog, Exact, Store
from evaluate import ndcg
from retrieve import rrf
from v2_weights_eval import hit


def catalog(version, key):
    return Catalog(version, {key: dict(title='Bitcoin price', text='', closes=10)}, [[1, 0]], 'flat')


class SimilarityTest(unittest.TestCase):
    def test_tie_over_cutoff(self):
        ids = [f'K:{i:03}' for i in range(150)]
        for method in ('numpy', 'flat'):
            index = Exact(ids, [[2, 0]]*150, method)
            hits = index.search([5, 0])
            self.assertEqual([h['doc_id'] for h in hits], ids[:50])
            self.assertEqual(hits[0]['score'], 1)
            self.assertEqual(index.search([1, 0], 0), [])

    def test_invalid(self):
        for x in ([], [[]], [[0, 0]], [[np.nan]], [[np.inf]]):
            with self.assertRaises(ValueError):
                Exact(['K:a'], x, 'flat')
        for ids in (['b','a'], ['a','a'], ['a']):
            with self.assertRaises(ValueError):
                Exact(ids, [[1], [2]], 'numpy')
        with self.assertRaises(ValueError):
            Exact(['a'], [[1]], 'flat').search([1, 2])

    def test_duplicates_and_fusion(self):
        docs = {k: dict(title='Bitcoin price', text='') for k in ('K:a', 'P:a')}
        for method in ('flat', 'numpy'):
            index = Catalog(1, docs, [[0, 1], [1, 0]], method)
            fused, dense, lexical, _ = index.search('Bitcoin', [1, 0], lambda: 0)
            self.assertEqual(fused, rrf(lexical, dense))
            self.assertAlmostEqual(fused[0]['score'], 1/61+1/62)
            ids = [h['doc_id'] for h in fused]
            self.assertEqual(ids, list(docs))
            grades = {'K:a': 2, 'P:a': 1}
            self.assertEqual(ndcg(ids, grades, 3), 1)
            self.assertEqual(hit(ids, grades), 1)

    def test_empty_and_closed(self):
        for method in ('numpy', 'flat'):
            empty = Catalog(1, {}, np.empty((0, 2)), method)
            self.assertEqual(empty.search('Bitcoin', [1, 0], lambda: 0)[0], [])
        self.assertEqual(catalog(1, 'K:a').search('Bitcoin', [1, 0], lambda: 10)[0], [])

    def test_refresh(self):
        store = Store(catalog(1, 'K:a'))
        self.addCleanup(store.close)
        reading, resume = Event(), Event()

        def clock():
            reading.set()
            self.assertTrue(resume.wait(5))
            return 0

        with ThreadPoolExecutor(1) as pool:
            request = pool.submit(store.search, 'Bitcoin', [1, 0], clock)
            self.assertTrue(reading.wait(5))
            self.assertTrue(store.refresh(2, lambda: catalog(2, 'P:b'), catalog(2, 'P:b').checksum()).result())
            resume.set()
            version, result = request.result()
        self.assertEqual((version, result[0][0]['doc_id']), (1, 'K:a'))
        for v in (1, 2):
            self.assertFalse(store.refresh(v, lambda: self.fail('duplicate'), '').result())
        with self.assertRaises(ValueError):
            store.refresh(3, lambda: catalog(4, 'K:c'), '').result()
        with self.assertRaisesRegex(ValueError, 'checksum'):
            store.refresh(3, lambda: catalog(3, 'K:c'), 'bad').result()
        version, result = store.search('Bitcoin', [1, 0], lambda: 0)
        self.assertEqual((version, result[0][0]['doc_id']), (2, 'P:b'))


if __name__ == '__main__':
    unittest.main()
