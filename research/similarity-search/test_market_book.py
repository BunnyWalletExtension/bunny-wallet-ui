import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

import numpy as np

from market_book import MarketBook
from exact_search import Catalog
from public_matches import PublicMatches, UnstableCatalog


def market(**kwargs):
    return dict(dict(venue='Kalshi', topic='Crypto', title='Bitcoin price', text='',
                     active=True, opens=1, closes=100), **kwargs)


class MarketBookTest(unittest.TestCase):
    def test_scopes_and_time(self):
        book = MarketBook(2, 'Kalshi', 'Crypto')
        for i, d in enumerate([market(venue='Polymarket'), market(topic='Politics'),
                               market(active=False), market(opens=10), market(closes=10)]):
            book.apply(str(i), 1, d, [1,0])
        for now, ids in [(0,()),(1,('4',)),(9,('4',)),(10,('3',)),(100,()),(2,('4',))]:
            self.assertEqual(book.at(now).dense.ids, ids)
        self.assertIs(book.at(2), book.at(9))

    def test_replay_full_rebuild(self):
        book = MarketBook(2)
        records = {}
        events = [('a',1,market(),[1,0]),('b',1,market(title='Ethereum'),[0,1]),
                  ('a',2,market(title='Fed rates'),[0,1]),
                  ('a',3,market(active=False),[0,1]),('a',2,market(),[1,0]),
                  ('a',4,market(),[1,0]),('a',4,market(),[1,0])]
        for key, seq, doc, vector in events:
            changed = key not in records or seq > records[key][0]
            self.assertEqual(book.apply(key, seq, doc, vector), changed)
            if changed:
                records[key] = seq, doc, vector
            expected = {k: records[k][1] for k in sorted(records) if records[k][1]['active']}
            baseline = Catalog(1, expected, [records[k][2] for k in expected], 'numpy')
            for text, x in [('BTC price',[1,0]), ('Fed rates',[0,1])]:
                args = text, x, lambda: 2
                self.assertEqual(book.at(2).search(*args)[:3], baseline.search(*args)[:3])
        restarted = MarketBook(2)
        for event in events:
            restarted.apply(*event)
        self.assertEqual(restarted.at(2).checksum(), book.at(2).checksum())

    def test_invalid_update_leaves_snapshot_intact(self):
        book = MarketBook(2)
        book.apply('a', 1, market(), [1,0])
        before = book.at(2)
        for seq,d,v in [(1,market(active=False),[1,0]),(2,market(closes=1),[1,0]),
                        (2,market(),[np.nan,0]),(2,market(),[1])]:
            with self.assertRaises(ValueError):
                book.apply('a', seq, d, v)
        self.assertIs(before, book.at(2))

    def test_refill_beyond_50_and_restart(self):
        book = MarketBook(2)
        history = [(f'K:{i:02}', 1, market(), [1,0]) for i in range(65)]
        for event in history:
            book.apply(*event)
        encode = Mock(return_value=[[1,0]])
        news = {'id': (1,'Bitcoin price')}
        payload = dict(article='id', version=1)
        now = [5]

        def states(keys):
            return {k: dict(open=True, closes=100, price=.5) for k in keys}

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'matches.db'
            cache = PublicMatches(path, book.at, news, encode, states, lambda: now[0])
            try:
                self.assertEqual(cache.match(payload)['rawTickers'][0], 'K:00')
                self.assertEqual(cache.match(payload)['cache'], 'hit')
                for i in range(60):
                    change = (f'K:{i:02}', 2, market(active=False), [1,0])
                    history.append(change)
                    book.apply(*change)
                self.assertEqual(cache.match(payload)['rawTickers'], ['K:60','K:61','K:62'])
            finally:
                cache.close()
            restored = MarketBook(2)
            for event in history:
                restored.apply(*event)
            cache = PublicMatches(path, restored.at, news, encode, states, lambda: now[0])
            try:
                self.assertEqual(cache.match(payload)['cache'], 'hit')
                restored.apply('K:00', 3, market(), [1,0])
                self.assertEqual(cache.match(payload)['rawTickers'][0], 'K:00')
                restored.apply('K:00', 4, market(title='Oil'), [0,1])
                self.assertEqual(cache.match(payload)['rawTickers'][0], 'K:60')
                now[0] = 100
                self.assertEqual(cache.match(payload)['rawTickers'], [])
                encode.assert_called_once()
            finally:
                cache.close()

    def test_changes_during_read(self):
        book = MarketBook(2)
        book.apply('a', 1, market(closes=10), [1,0])
        book.apply('b', 1, market(opens=10), [1,0])
        now = [5]

        def states(keys):
            now[0] = 10
            return {k: dict(open=True, closes=100, price=.5) for k in keys}

        cache = PublicMatches(':memory:', book.at, {'q':(1,'BTC')},
                              lambda _: [[1,0]], states, lambda: now[0])
        self.addCleanup(cache.close)
        self.assertEqual(cache.match(dict(article='q',version=1))['rawTickers'], ['b'])

    def test_repeated_changes_fail_closed_then_recover(self):
        book = MarketBook(2)
        book.apply('a', 1, market(), [1,0])

        def changing(keys):
            book.apply('a', book.generation + 1, market(), [1,0])
            return {'a': dict(open=True, price=.5, closes=100)}

        cache = PublicMatches(':memory:', book.at, {'q':(1,'BTC')},
                              lambda _: [[1,0]], changing, lambda: 5)
        self.addCleanup(cache.close)
        with self.assertRaises(UnstableCatalog):
            cache.match(dict(article='q',version=1))
        self.assertEqual(book.generation, 4)
        book.apply('a', 5, market(active=False), [1,0])
        self.assertEqual(cache.match(dict(article='q',version=1))['rawTickers'], [])

    def test_slow_writer_cannot_replace_newer_result(self):
        old = Catalog(1, {'a': market()}, [[1,0]], 'flat')
        new = Catalog(2, {'b': market()}, [[1,0]], 'flat')
        articles = {'q':(1,'BTC')}
        payload = dict(article='q',version=1)

        def states(keys):
            return {k: dict(open=True, price=.4, closes=100) for k in keys}

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'cache.db'
            fast = PublicMatches(path, new, articles, lambda _: [[1,0]], states, lambda: 2)

            def slow_encode(texts):
                self.assertEqual(fast.match(payload)['rawTickers'], ['b'])
                return [[1,0]]

            slow = PublicMatches(path, old, articles, slow_encode, states, lambda: 2)
            try:
                slow.match(payload)
                self.assertEqual(fast.match(payload)['cache'], 'hit')
                self.assertEqual(fast.match(payload)['rawTickers'], ['b'])
            finally:
                fast.close()
                slow.close()

    def test_parallel_changes_against_exact(self):
        from continuous_replay import run
        with tempfile.TemporaryDirectory() as tmp:
            result = run(Path(tmp)/'run', cycles=2, workers=4)
        self.assertEqual(result['reads'], 96)
        self.assertEqual(result['retries'], 32)
        self.assertGreater(result['top3_changes'], 0)
