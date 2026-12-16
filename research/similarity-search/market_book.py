"""S3 research baseline. Rebuild both indexes together at a change or time boundary."""
from math import inf, isfinite
from threading import Lock

import numpy as np

from dataset import require
from exact_search import Catalog, unit


class MarketBook:
    """One fixed scope per book. Replay full records, including closures, in source order."""
    def __init__(self, width, venue=None, topic=None):
        self.width = width
        self.venue = venue
        self.topic = topic
        self.rows = {}
        self.lock = Lock()
        self.generation = 0
        self.snapshot = None

    def apply(self, key, sequence, doc, vector):
        """A full-state update. A delayed edit cannot resurrect a closed contract."""
        with self.lock:
            require(type(sequence) is int and sequence >= 0, 'Sequence')
            old = self.rows.get(key)
            if old and sequence < old[0]:
                return False
            require(isinstance(key, str) and key and isinstance(doc.get('venue'), str)
                    and type(doc.get('active')) is bool and isinstance(doc.get('title'), str)
                    and isinstance(doc.get('text'), str), 'Market fields')
            require(isfinite(doc['opens']) and isfinite(doc['closes'])
                    and doc['opens'] < doc['closes'], 'Market interval')
            x = np.array(vector, dtype=np.float32, copy=True)
            require(x.shape == (self.width,), 'Vector width')
            unit([x])
            if old and sequence == old[0]:
                require(old[1] == doc and np.array_equal(old[2], x), 'Conflicting update')
                return False
            self.rows[key] = (sequence, dict(doc), x)
            self.generation += 1
            self.snapshot = None
            return True

    def at(self, now):
        require(isfinite(now), 'Snapshot time')
        with self.lock:
            if self.snapshot is not None and self.start <= now < self.end:
                return self.snapshot
            selected = {}
            start, end = -inf, inf
            for k in sorted(self.rows):
                _, d, _ = self.rows[k]
                if (not d['active'] or self.venue is not None and d['venue'] != self.venue
                        or self.topic is not None and d.get('topic') != self.topic):
                    continue
                if now < d['opens']:
                    end = min(end, d['opens'])
                elif now >= d['closes']:
                    start = max(start, d['closes'])
                else:
                    start, end = max(start, d['opens']), min(end, d['closes'])
                    selected[k] = d
            vectors = (np.stack([self.rows[k][2] for k in selected])
                       if selected else np.empty((0, self.width), dtype=np.float32))
            snapshot = Catalog(self.generation, selected, vectors, 'flat')
            self.start, self.end, self.snapshot = start, end, snapshot
            return snapshot
