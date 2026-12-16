"""S3/S4 experiment with one SQLite connection per worker. Only the trusted article registry supplies text."""
import json
import math
import sqlite3
import time
from hashlib import sha256
from threading import Lock

import numpy as np

from dataset import require
from abstention import decide, inspect_candidates
from discover_shadow import REVISION, warnings
from entity_signals import extract

POLICY = 'weighted-granite-rrf60-abstention-v1'


class UnstableCatalog(RuntimeError):
    """The reader could not verify a single snapshot within the retry budget."""


class PublicMatches:
    def __init__(self, path, catalog, articles, encode, states, clock=time.time,
                 ttl=3600, policy=POLICY, encoder_key=REVISION):
        require(ttl > 0, 'TTL')
        # A bound MarketBook.at can supply the current immutable catalog at read time.
        self.scope = catalog if callable(catalog) else None
        self.catalog = self.scope(clock()) if self.scope else catalog
        self.namespace = (self.catalog.checksum(), policy, encoder_key)
        self.articles = articles
        self.encode, self.states, self.clock, self.ttl = encode, states, clock, ttl
        self.lock = Lock()
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.executescript("""
            PRAGMA foreign_keys=ON;
            CREATE TABLE IF NOT EXISTS articles(
                id TEXT PRIMARY KEY, version INTEGER NOT NULL, content TEXT NOT NULL,
                catalog TEXT NOT NULL, policy TEXT NOT NULL, encoder TEXT NOT NULL,
                vector BLOB NOT NULL, computed REAL NOT NULL, expires REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS matches(
                article TEXT REFERENCES articles(id) ON DELETE CASCADE,
                rank INTEGER CHECK(rank BETWEEN 1 AND 30), ticker TEXT NOT NULL,
                score REAL NOT NULL, evidence TEXT NOT NULL,
                PRIMARY KEY(article, rank), UNIQUE(article, ticker)
            );
            CREATE INDEX IF NOT EXISTS by_market ON matches(ticker, article);
        """)

    def close(self):
        self.db.close()

    def invalidate(self, ticker):
        """Schedule affected articles for recomputation on their next read."""
        with self.lock, self.db:
            ids = [r[0] for r in self.db.execute(
                'SELECT article FROM matches WHERE ticker=? ORDER BY article', (ticker,))]
            self.db.executemany('UPDATE articles SET expires=0 WHERE id=?', [(k,) for k in ids])
            return ids

    def _lookup(self, key, version, text):
        content = sha256(text.encode()).hexdigest()
        select = '''SELECT version, content, catalog, policy, encoder, vector,
                           computed, expires FROM articles WHERE id=?'''
        # Keep metadata and candidates on the same SQLite snapshot across workers.
        with self.db:
            self.db.execute('BEGIN')
            row = self.db.execute(select, (key,)).fetchone()
            now = self.clock()
            if row:
                require(version >= row[0] and (version != row[0] or content == row[1]),
                        'Stale or conflicting article')
                if (version == row[0] and row[2:5] == self.namespace
                        and row[6] <= now < min(row[7], row[6]+self.ttl)):
                    entries = [json.loads(r[0]) for r in self.db.execute(
                        'SELECT evidence FROM matches WHERE article=? ORDER BY rank', (key,))]
                    return entries, 'hit'
        if row and row[1] == content and row[4] == self.namespace[2]:
            vector = np.frombuffer(row[5], dtype=np.float32)
            source = 'vector'
        else:
            vector = np.asarray(self.encode([text])[0], dtype=np.float32)
            source = 'miss'
        hits, dense, _, _ = self.catalog.search(text, vector, self.clock)
        keys = [h['doc_id'] for h in hits]
        engine = self.catalog.engine
        similarities = {h['doc_id']: h['score'] for h in dense}
        entries = inspect_candidates(text, keys, engine.docs, engine.signals, similarities) if keys else []
        require(self.articles.get(key) == (version, text), 'Article changed during ranking')
        computed = self.clock()
        with self.db:
            # Never overwrite a newer publication after a slow computation.
            self.db.execute('BEGIN IMMEDIATE')
            if self.db.execute(select, (key,)).fetchone() != row:
                return entries, source
            self.db.execute('DELETE FROM articles WHERE id=?', (key,))
            self.db.execute('INSERT INTO articles VALUES(?,?,?,?,?,?,?,?,?)',
                            (key, version, content, *self.namespace, vector.tobytes(),
                             computed, computed+self.ttl))
            self.db.executemany('INSERT INTO matches VALUES(?,?,?,?,?)', [
                (key, i, h['doc_id'], h['score'], json.dumps(entry))
                for i, (h, entry) in enumerate(zip(hits, entries, strict=True), 1)])
        return entries, source

    def match(self, payload):
        require(isinstance(payload, dict) and set(payload) == {'article', 'version'}
                and isinstance(payload['article'], str) and type(payload['version']) is int,
                'Public article ID and version required')
        key = payload['article']
        with self.lock:
            article = self.articles.get(key)
            require(article and article[0] == payload['version'], 'Unknown article or version')
            version, text = article
            for attempt in range(3):
                if self.scope:
                    current = self.scope(self.clock())
                    if current is not self.catalog:
                        self.namespace = (current.checksum(), *self.namespace[1:])
                        self.catalog = current
                entries, source = self._lookup(key, version, text)
                try:
                    states = self.states([e[0] for e in entries]) if entries else {}
                except OSError:
                    states = {}
                require(self.articles.get(key) == article, 'Article changed during read')
                now = self.clock()
                result = self._render(entries, source, states, text, now)
                if not self.scope or self.scope(self.clock()) is self.catalog:
                    return dict(result, catalog_version=self.catalog.version, retries=attempt)
            raise UnstableCatalog('Unstable market snapshot')

    def _render(self, entries, source, states, text, now):
        engine = self.catalog.engine
        visible, missing = [], []
        for entry in entries:
            ticker = entry[0]
            if engine.docs[ticker]['closes'] <= now:
                continue
            state = states.get(ticker) if isinstance(states, dict) else None
            if isinstance(state, dict) and state.get('open') is False:
                continue
            if (not isinstance(state, dict) or state.get('open') is not True
                    or not all(type(state.get(k)) in (int, float) and math.isfinite(state[k])
                               for k in ('closes', 'price'))):
                missing.append(ticker)
            elif state['closes'] > now:
                visible.append(entry)
        keys = [e[0] for e in visible[:3]]
        query = extract(text)
        result = decide(visible)
        if missing and not visible:
            result['reason'] = 'status_unavailable'
        return dict(**result, rawTickers=keys, cache=source, unavailable=len(missing),
                    revision=REVISION, prices={k: states[k]['price'] for k in result['tickers']},
                    warnings=[warnings(query, engine.signals[k]) for k in keys])
