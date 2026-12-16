import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import Mock

from public_matches import PublicMatches
from exact_search import Catalog


class CacheTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)/'matches.sqlite'
        self.now = 10
        self.docs = {f'K:{i:02}': dict(title='Bitcoin price', text='', closes=100,
                                        event_ticker=f'event{i}') for i in range(35)}
        self.states = {k: dict(open=True, closes=100, price=.3) for k in self.docs}
        self.articles = {'news': (1, 'Bitcoin price')}
        self.payload = dict(article='news', version=1)
        self.encode = Mock(return_value=[[1, 0]])
        self.lookup = Mock(side_effect=lambda ids: {k:self.states[k] for k in ids if k in self.states})
        self.cache = None
        self.open()
        self.addCleanup(lambda: self.cache.close())

    def open(self, version=1, **options):
        if self.cache:
            self.cache.close()
        catalog = Catalog(version, self.docs, [[1,0]]*len(self.docs), 'flat')
        self.cache = PublicMatches(self.path, catalog, self.articles, self.encode, self.lookup,
                                   lambda: self.now, ttl=5, **options)

    def read(self):
        return self.cache.match(self.payload)

    def test_restart_expiry_versions(self):
        self.assertEqual(self.read()['cache'], 'miss')
        self.assertEqual(self.cache.db.execute('SELECT count(*) FROM matches').fetchone(), (30,))
        self.open()
        self.assertEqual(self.read()['cache'], 'hit')
        self.now += 5
        self.assertEqual(self.read()['cache'], 'vector')
        self.open(version=2)
        self.assertEqual(self.read()['cache'], 'vector')
        self.open(version=2, policy='v2')
        self.assertEqual(self.read()['cache'], 'vector')
        self.encode.assert_called_once()
        self.open(version=2, policy='v2', encoder_key='new')
        self.assertEqual(self.read()['cache'], 'miss')

    def test_only_registered_articles(self):
        for payload in (dict(article='private', version=1), dict(self.payload, text='private'),
                        dict(article='news',version=True), dict(text='private')):
            with self.assertRaises(ValueError):
                self.cache.match(payload)
        self.encode.assert_not_called()
        self.assertEqual(self.cache.db.execute('SELECT count(*) FROM articles').fetchone(), (0,))

    def test_edit_and_late_update(self):
        self.read()
        self.articles['news'] = (2, 'Different text')
        with self.assertRaises(ValueError):
            self.read()
        self.payload['version'] = 2
        self.assertEqual(self.read()['cache'], 'miss')
        self.articles['news'] = (2, 'Conflicting edit')
        with self.assertRaises(ValueError):
            self.read()
        self.payload['version'] = 1
        self.articles['news'] = (1, 'Bitcoin price')
        with self.assertRaises(ValueError):
            self.read()
        self.assertEqual(self.encode.call_count, 2)

    def test_concurrent_reads_and_reverse_lookup(self):
        with ThreadPoolExecutor(8) as pool:
            rows = list(pool.map(lambda _: self.read()['cache'], range(16)))
        self.assertEqual(rows.count('miss'), 1)
        self.assertEqual(rows.count('hit'), 15)
        self.assertEqual(self.cache.invalidate('K:34'), [])
        self.assertEqual(self.read()['cache'], 'hit')
        self.assertEqual(self.cache.invalidate('K:01'), ['news'])
        self.assertEqual(self.read()['cache'], 'vector')
        self.encode.assert_called_once()

    def test_quotes_and_closure(self):
        self.articles['news'] = (1, 'BTC price at $150K by June 2027')
        for doc in self.docs.values():
            doc['title'] = 'Will Bitcoin hit $150,000 by June 30, 2027?'
        self.open()
        self.assertEqual(self.read()['prices']['K:00'], .3)
        self.states['K:00']['price'] = .7
        self.assertEqual(self.read()['prices']['K:00'], .7)
        self.states['K:00']['open'] = False
        self.states['K:01']['closes'] = self.now
        del self.states['K:02']
        self.states['K:03']['price'] = float('nan')
        row = self.read()
        self.assertEqual(row['tickers'], ['K:04','K:05','K:06'])
        self.assertEqual(row['rawTickers'], row['tickers'])
        self.assertEqual(row['unavailable'], 2)
        self.lookup.side_effect = TimeoutError()
        row = self.read()
        self.assertEqual((row['reason'], row['tickers']), ('status_unavailable', []))
        self.encode.assert_called_once()

    def test_event_only_then_close(self):
        self.articles['news'] = (1, 'BTC price forecast')
        self.docs = {'K:00': dict(title='Will Bitcoin hit $150K by June 2027?',
                                  text='', event_ticker='E', closes=100)}
        self.open()
        self.assertEqual(self.read()['events'], ['E'])
        self.assertEqual(self.read()['tickers'], [])
        self.states['K:00']['open'] = False
        self.assertEqual(self.read()['events'], [])
        self.states['K:00']['open'] = True
        self.assertEqual(self.read()['events'], ['E'])

    def test_failure_does_not_poison_cache(self):
        self.encode.side_effect = RuntimeError('encoder down')
        with self.assertRaises(RuntimeError):
            self.read()
        self.encode.side_effect = None
        self.assertEqual(self.read()['cache'], 'miss')

    def test_close_during_lookup(self):
        def slow(ids):
            self.now = 100
            return self.states
        self.lookup.side_effect = slow
        row = self.read()
        self.assertEqual(row['rawTickers'], [])
        self.assertEqual(row['mode'], 'abstain')
