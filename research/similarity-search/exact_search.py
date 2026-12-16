"""Resident, versioned hybrid search. Row order is always ascending exchange ID."""
import json
from hashlib import sha256
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from time import perf_counter

import faiss
import numpy as np

from dataset import require
from entity_rank import Engine
from entity_signals import extract
from retrieve import rrf


def unit(rows):
    x = np.array(rows, dtype=np.float32, order='C', copy=True)
    require(x.ndim == 2 and x.shape[1] > 0 and np.isfinite(x).all(), 'Invalid vectors')
    norms = np.linalg.norm(x, axis=1, keepdims=True)
    require(np.isfinite(norms).all() and (norms > 0).all(), 'Invalid norms')
    x /= norms
    return x


class Exact:
    def __init__(self, ids, vectors, backend):
        self.ids = tuple(ids)
        require(list(self.ids) == sorted(set(self.ids)), 'Expected unique sorted IDs')
        self.x = unit(vectors)
        require(len(self.ids) == len(self.x), 'Row count')
        require(backend in ('numpy', 'flat'), 'Backend')
        self.index = None
        if backend == 'flat':
            self.index = faiss.IndexFlatIP(self.x.shape[1])
            self.index.add(self.x)

    def search(self, vector, k=50):
        q = unit([vector])
        require(q.shape[1] == self.x.shape[1] and k >= 0, 'Dimension or depth')
        n = len(self.ids)
        k = min(k, n)
        if not k:
            return []
        if self.index is None:
            scores = self.x @ q[0]
            rows = np.argsort(-scores, kind='stable')[:k]
            values = scores[rows]
        else:
            # Fetch the complete tie group at the cutoff before breaking ties by ID.
            size = min(k + 1, n)
            while True:
                scores, indices = self.index.search(q, size)
                if size == n or scores[0, k-1] > scores[0, -1]:
                    break
                size = min(size * 2, n)
            order = np.lexsort((indices[0], -scores[0]))[:k]
            rows, values = indices[0, order], scores[0, order]
        return [dict(doc_id=self.ids[i], score=float(s)) for i, s in zip(rows, values)]


class Catalog:
    def __init__(self, version, docs, vectors, backend):
        self.version = version
        self.dense = Exact(docs, vectors, backend)
        self.engine = Engine({k: dict(d) for k, d in docs.items()}) if docs else None

    def checksum(self):
        docs = self.engine.docs if self.engine else {}
        state = sha256(json.dumps([self.version, self.dense.ids, docs],
                                  sort_keys=True, allow_nan=False).encode())
        state.update(self.dense.x.tobytes())
        return state.hexdigest()

    def search(self, text, vector, clock):
        start = perf_counter()
        lexical = self.engine.lexical(text, extract(text))[1] if self.engine else []
        mid = perf_counter()
        dense = self.dense.search(vector)
        end = perf_counter()
        fused = rrf(lexical, dense)
        merged = perf_counter()
        now = clock()
        visible = [h for h in fused if self.engine.docs[h['doc_id']].get('closes', np.inf) > now]
        return visible, dense, lexical, dict(bm25=1000*(mid-start), dense=1000*(end-mid),
                                             rrf=1000*(merged-end), filter=1000*(perf_counter()-merged))


class Store:
    def __init__(self, catalog):
        self.current = catalog
        self.lock = Lock()
        self.worker = ThreadPoolExecutor(max_workers=1)

    def refresh(self, version, build, expected_hash):
        def replace():
            with self.lock:
                if version <= self.current.version:
                    return False
            candidate = build()
            require(candidate.version == version, 'Version mismatch')
            require(candidate.checksum() == expected_hash, 'Catalog checksum')
            with self.lock:
                self.current = candidate
            return True
        return self.worker.submit(replace)

    def search(self, *args):
        with self.lock:
            snapshot = self.current
        return snapshot.version, snapshot.search(*args)

    def close(self):
        self.worker.shutdown()
