"""Compare prefiltered Flat and a separately rebuilt NumPy baseline on V2."""
from datetime import datetime, timezone
import json
import random

import numpy as np

from dataset import V2, frozen, require
from build import utc
from collect import write_json
from exact_search import Catalog
from market_book import MarketBook


def replay():
    docs, queries, vectors, *_, hashes = frozen()
    now = utc(queries[0]['as_of']).timestamp()
    order = list(docs)
    rng = random.Random(23)
    rng.shuffle(order)
    indices = rng.sample(range(len(queries)), 32)
    topic = queries[indices[0]]['topic']
    by_topic = sorted(order, key=lambda k: docs[k]['topic'] != topic)
    out = V2.parent/'similarity-search'/datetime.now(timezone.utc).strftime('filters-%Y%m%dT%H%M%S.%fZ')
    out.mkdir(parents=True)
    print(out, flush=True)
    results = []
    with (out/'filters.jsonl').open('w') as log:
        for mode, ranked in [('random', order), ('topic', by_topic)]:
            for count in (20000, 2000, 200, 20, 7, 0):
                if mode == 'topic' and count in (20000, 0):
                    continue
                chosen = set(ranked[:count])
                book = MarketBook(768)
                baseline, rows = {}, []
                for i,(k,d) in enumerate(docs.items()):
                    row = dict(title=d['title'], text=d['text'], venue=d['venue'],
                               opens=utc(d['open_at']).timestamp(), closes=utc(d['close_at']).timestamp(),
                               active=k in chosen)
                    book.apply(k, 1, row, vectors[i])
                    if k in chosen:
                        baseline[k] = row
                        rows.append(i)
                flat = book.at(now)
                ref = Catalog(1, baseline, vectors[rows], 'numpy')
                require(list(flat.dense.ids) == sorted(chosen), 'Wrong scope')
                overlap, changed = [], 0
                for i in indices:
                    args = queries[i]['text'], vectors[len(docs)+i], lambda: now
                    def ids(engine):
                        return [[h['doc_id'] for h in hits] for hits in engine.search(*args)[:3]]
                    fused, dense, lexical = ids(flat)
                    truth, exact, bm25 = ids(ref)
                    require(lexical == bm25 and len(dense) == min(50,count)
                            and set(fused+dense+lexical) <= chosen, 'Filter leakage or shortfall')
                    if count:
                        overlap.append(len(set(dense)&set(exact))/min(50,count))
                    changed += fused[:3] != truth[:3]
                    print(json.dumps(dict(mode=mode, n=count, query=queries[i]['_id'],
                                          dense=dense, exact=exact, top=fused[:3], reference=truth[:3])), file=log)
                results.append(dict(mode=mode, n=count, topic=topic, topic_count=sum(
                    docs[k]['topic']==topic for k in chosen), recall=float(np.mean(overlap)) if count else None,
                    changed=changed, queries=len(indices)))
                print(results[-1], flush=True)
    write_json(out/'filters.json', dict(seed=23, dataset=hashes, results=results))


if __name__ == '__main__':
    replay()
