import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

import numpy as np

from discover_service import DiscoverMatcher


class DiscoverIntegrationTest(unittest.TestCase):
    def setUp(self):
        self.text = 'BTC price at $150K by June 2027'
        self.encode = Mock(side_effect=lambda texts: np.ones((len(texts), 768), dtype=np.float32))
        self.worker = DiscoverMatcher(':memory:', {'desk-test': self.text}, self.encode, lambda: 5)
        self.addCleanup(self.worker.close)
        self.row = dict(ticker='KXBTC-1', eventTicker='KXBTC', closeAt='2030-01-01T00:00:00Z',
                        title='Will Bitcoin hit $150,000 by June 30, 2027?', yes=.3, no=.7)
        self.body = dict(text=self.text, article='desk-test', sentAt=5000, markets=[self.row])

    def test_public_only(self):
        for body in (dict(self.body, article='other'), dict(self.body, text='Private note'),
                     dict(self.body, markets=[self.row, self.row])):
            with self.assertRaises(ValueError):
                self.worker.match(body)
        self.encode.assert_not_called()
        self.assertIsNone(self.worker.cache)

    def test_rss_matches_only_the_latest_published_title(self):
        key = "rss-" + "a" * 32
        body = dict(self.body, article=key)
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "news.json"
            path.write_text(json.dumps({"feeds": {
                "first": {"articles": [dict(id=key, title="Older", published=1)]},
                "second": {"articles": [dict(id=key, title=self.text, published=2)]}
            }}), encoding="utf8")
            with patch.dict(os.environ, {"DISCOVER_NEWS_FILE": str(path)}):
                for invalid in (dict(body, text="Older"), dict(body, text="Unpublished"), dict(body, article=key+"1")):
                    with self.assertRaises(ValueError):
                        self.worker.match(invalid)
                self.encode.assert_not_called()
                self.assertEqual(self.worker.match(body)["tickers"], ["KXBTC-1"])
                self.assertFalse(any(k.startswith(key) for k in self.worker.cache.articles))

    def test_price_change_and_catalog_replacements(self):
        first = self.worker.match(self.body)
        self.assertEqual(first['tickers'], ['KXBTC-1'])
        self.assertEqual(first['cache'], 'miss')
        self.row.update(yes=.7, no=.3)
        self.assertEqual(self.worker.match(self.body)['cache'], 'hit')
        self.assertEqual(self.encode.call_count, 2)
        self.row.update(ticker='KXBTC-2')
        fresh = self.worker.match(self.body)
        self.assertEqual(fresh['tickers'], ['KXBTC-2'])
        self.assertEqual(fresh['cache'], 'vector')
        self.assertEqual(self.encode.call_count, 2)
        self.row.update(title='Will inflation increase in November?')
        self.assertEqual(self.worker.match(self.body)['tickers'], [])
        self.row.update(yes=None, no=None)
        with self.assertRaises(ValueError):
            self.worker.match(self.body)
