"""Discover loopback worker. The launcher supplies the trusted editorial registry once."""
import json
import math
import os
import sys
import time
from collections import OrderedDict
from http.server import HTTPServer

from dataset import V2, digest, require
from discover_shadow import Handler, REVISION, encoder, parse
from market_book import MarketBook
from public_matches import PublicMatches, UnstableCatalog
from retrieve import document_text


class DiscoverMatcher:
    def __init__(self, path, articles, encode, clock=time.time):
        self.articles = articles
        self.encode = encode
        self.clock = clock
        self.titles = OrderedDict()
        self.books = OrderedDict()
        self.path = path
        self.cache = None
        self.quotes = {}

    def _book(self, docs):
        # Prices are excluded. A new/edited/missing contract changes the entire scope.
        signature = digest(json.dumps(docs, sort_keys=True).encode())
        if signature in self.books:
            self.books.move_to_end(signature)
            return self.books[signature]
        texts = {k: document_text(d) for k,d in docs.items()}
        missing = list(dict.fromkeys(t for t in texts.values() if t not in self.titles))
        if missing:
            for t, vector in zip(missing, self.encode(missing), strict=True):
                self.titles[t] = vector.copy()
        book = MarketBook(768, venue='Kalshi')
        for k, d in docs.items():
            self.titles.move_to_end(texts[k])
            book.apply(k, 1, dict(d, venue='Kalshi', active=True, opens=0), self.titles[texts[k]])
        while len(self.titles) > 7500:
            self.titles.popitem(last=False)
        self.books[signature] = book
        if len(self.books) > 8:
            self.books.popitem(last=False)
        return book

    def _published_title(self, key):
        path = os.getenv('DISCOVER_NEWS_FILE')
        if not path or not key.startswith("rss-"):
            return self.articles.get(key)
        with open(path, encoding="utf8") as snapshot:
            feeds = json.load(snapshot)["feeds"]
        matches = (row for feed in feeds.values() for row in feed["articles"] if row["id"] == key)
        latest = max(matches, key=lambda row: row["published"], default=None)
        return latest["title"] if latest else None

    def match(self, payload):
        require(isinstance(payload, dict) and set(payload)=={'article','text','sentAt','markets'},
                'Editorial request')
        key = payload['article']
        require(isinstance(key, str) and isinstance(payload["text"], str) and
                self._published_title(key) == payload["text"], 'Unknown article')
        text, docs = parse(payload, self.clock())
        require(docs and len(docs)==len(payload['markets']), 'Incomplete or duplicate catalog')
        self.quotes = {}
        for row in payload['markets']:
            k = row['ticker']
            price = next((v for v in (row.get('yes'), row.get('no'))
                          if type(v) in (int,float) and math.isfinite(v) and 0 < v <= 1), None)
            self.quotes[k] = dict(open=True, closes=docs[k]['closes'], price=price)
        book = self._book(docs)
        # Serialize requests through HTTPServer. No worker shares mutable quotes.
        self.book = book
        if self.cache is None:
            registry = {k+':'+digest(t.encode()):(1,t) for k,t in self.articles.items()}
            self.cache = PublicMatches(self.path, lambda now: self.book.at(now), registry, self.encode,
                                       lambda ids: {k:self.quotes[k] for k in ids}, self.clock,
                                       encoder_key=REVISION+'-cpu-128-title-v1')
        article_id = key+':'+digest(text.encode())
        # Only the title verified against the local publisher snapshot can enter the registry.
        if key.startswith("rss-"):
            self.cache.articles[article_id] = (1, text)
        try:
            result = self.cache.match(dict(article=article_id, version=1))
        finally:
            if key.startswith("rss-"):
                self.cache.articles.pop(article_id, None)
        require(result['reason'] != 'status_unavailable', 'Missing quotes')
        return dict(method='weighted_only', article=key, revision=REVISION,
                    eligible=len(self.cache.catalog.dense.ids),
                    **{k: result[k] for k in ('mode','rawTickers','events','tickers','warnings','cache')})

    def close(self):
        if self.cache:
            self.cache.close()


class LocalHandler(Handler):
    def do_POST(self):
        try:
            super().do_POST()
        except (UnstableCatalog, OSError, RuntimeError):
            self.send_error(503)


if __name__ == '__main__':
    articles = json.load(sys.stdin)
    directory = V2.parent/'similarity-search'/'discover'
    directory.mkdir(exist_ok=True, parents=True)
    matcher = DiscoverMatcher(directory/'public.sqlite', articles, encoder('cpu'))
    with HTTPServer(('127.0.0.1', 0), LocalHandler) as server:
        server.matcher = matcher
        print(server.server_port, flush=True)
        try:
            server.serve_forever()
        finally:
            matcher.close()
