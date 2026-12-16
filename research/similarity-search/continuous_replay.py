"""S3: force a catalog update inside every worker's quote lookup, then verify against NumPy."""
import argparse
import json
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import datetime, timezone
from pathlib import Path
from threading import Barrier
from time import perf_counter

import numpy as np

from dataset import V2, require
from abstention import decide, inspect_candidates
from collect import write_json
from exact_search import Catalog
from market_book import MarketBook
from public_matches import PublicMatches

NOW = 10
ARTICLES = {
    'btc': (1, 'BTC price at $150K by June 2027'),
    'eth': (1, 'ETH price at $5000 by June 2027'),
    'event': (1, 'BTC price forecast'),
    'other': (1, 'Football match in Berlin'),
}
VECTORS = dict(zip((a[1] for a in ARTICLES.values()), ([1,0], [0,1], [1,0], [-1,0])))


def record(key, seq, eth=False, active=True):
    title = ('Will Ethereum hit $5,000 by June 30, 2027?' if eth
             else 'Will Bitcoin hit $150,000 by June 30, 2027?')
    doc = dict(title=title, text='', event_ticker='event-'+key, venue='Kalshi',
               active=active, opens=1, closes=100)
    return key, seq, doc, [0,1] if eth else [1,0]


def updates(cycles):
    for i in range(cycles):
        # New IDs win ties, forcing changes to the top results rather than the tail.
        key = f'K:{cycles-i:06}'
        yield 'add', record(key, 1)
        yield 'edit', record(key, 2, eth=True)
        yield 'close', record(key, 3, eth=True, active=False)
        yield 'late', record(key, 2, eth=True)
        yield 'duplicate', record(key, 3, eth=True, active=False)
        yield 'reopen', record(key, 4, eth=True)


def quote(seq, doc):
    return dict(open=doc['active'], closes=doc['closes'], price=seq/10)


def reference(records):
    """Rebuild independently from the source records, without MarketBook or SQLite."""
    docs = {k:d for k,(_,d,_) in sorted(records.items())
            if d['active'] and d['opens'] <= NOW < d['closes']}
    index = Catalog(0, docs, [records[k][2] for k in docs], 'numpy')
    expected = {}
    for key, (_,text) in ARTICLES.items():
        fused, dense, _, _ = index.search(text, VECTORS[text], lambda: NOW)
        ids = [h['doc_id'] for h in fused]
        evidence = inspect_candidates(text, ids, docs, index.engine.signals,
                                      {h['doc_id']: h['score'] for h in dense})
        result = decide(evidence)
        expected[key] = (ids, dict(**result, rawTickers=ids[:3],
                                   prices={k:records[k][0]/10 for k in result['tickers']}))
    return expected


def run(out, cycles=50, workers=4):
    require(cycles > 0 and workers > 0, 'Positive cycles and workers required')
    out.mkdir(parents=True, exist_ok=False)
    history = [record(f'K:base{i:03}', 1, eth=bool(i%2)) for i in range(64)]
    records = {k:(seq,d,x) for k,seq,d,x in history}
    expected = reference(records)
    counts, operations, modes = Counter(), Counter(), Counter()
    latencies = []
    phases = list(updates(cycles))
    split = 6*(cycles//2)
    chunks = [phases[:split], phases[split:]] if split else [phases]
    generation = len(history)
    previous = expected
    with (out/'reads.jsonl').open('w') as log, (out/'updates.jsonl').open('w') as events:
        for chunk in chunks:
            book = MarketBook(2, venue='Kalshi')
            for item in history:
                book.apply(*item)
            require(book.generation == generation, 'Replay changed version')
            # Each connection reads the same database. Stop all readers after fetching
            # old quotes and release them only once the writer has committed the update.
            gate = Barrier(workers+1, timeout=30)
            with ExitStack() as stack:
                caches = []
                for _ in range(workers):
                    cache = PublicMatches(out/'matches.sqlite', book.at, ARTICLES,
                                          lambda texts: [VECTORS[t] for t in texts],
                                          lambda keys: {k:quote(*records[k][:2]) for k in keys},
                                          clock=lambda: NOW)
                    stack.callback(cache.close)
                    caches.append(cache)
                pool = stack.enter_context(ThreadPoolExecutor(workers))
                for article in ARTICLES:
                    warm = caches[0].match(dict(article=article, version=1))
                    if chunk is not chunks[0]:
                        require(warm['cache']=='hit', 'Restart lost cache')
                for op, item in chunk:
                    def read(worker):
                        article = list(ARTICLES)[worker % len(ARTICLES)]
                        cache = caches[worker]
                        first = True

                        def states(keys):
                            nonlocal first
                            values = {k:quote(*records[k][:2]) for k in keys}
                            if first:
                                first = False
                                gate.wait()
                                gate.wait()
                            return values

                        cache.states = states
                        payload = dict(article=article, version=1)
                        result = cache.match(payload)
                        elapsed = (perf_counter()-published)*1000
                        hot = cache.match(payload)
                        return article, result, hot, elapsed

                    futures = [pool.submit(read, i) for i in range(workers)]
                    gate.wait()
                    key, seq, doc, vector = item
                    changed = op not in ('late','duplicate')
                    require(book.apply(*item) == changed, 'Wrong update disposition')
                    if changed:
                        records[key] = (seq,doc,vector)
                        generation += 1
                    history.append(item)
                    published = perf_counter()
                    gate.wait()
                    responses = [f.result() for f in futures]
                    if changed:
                        expected = reference(records)
                    operations[op] += 1
                    print(json.dumps(dict(op=op, record=item, generation=generation)), file=events)
                    for article, result, hot, elapsed in responses:
                        ids, truth = expected[article]
                        if changed:
                            latencies.append(elapsed)
                        require(result['retries'] == int(changed) and hot['retries'] == 0,
                                'Unexpected retry count')
                        require(hot['cache']=='hit', 'Repeated read bypassed cache')
                        counts['top3_changes'] += previous[article][0][:3] != ids[:3]
                        for response in (result, hot):
                            print(json.dumps(dict(op=op, article=article, result=response,
                                                  expected=truth, generation=generation)), file=log)
                            require(response['catalog_version']==generation, 'Stale catalog')
                            require(all(response[k]==v for k,v in truth.items()), 'Wrong ranking or quote')
                            require(response['unavailable']==0, 'Unexpected quote failure')
                            counts['reads'] += 1
                            counts['retries'] += response['retries']
                            counts['hits'] += response['cache']=='hit'
                            modes[response['mode']] += 1
                        stored = [r[0] for r in caches[0].db.execute(
                            'SELECT ticker FROM matches WHERE article=? ORDER BY rank', (article,))]
                        require(stored == ids, 'Stale SQLite ranking')
                    previous = expected
                require(caches[0].db.execute('PRAGMA integrity_check').fetchone()==('ok',), 'SQLite')
    summary = dict(cycles=cycles, readers=workers, restarts=len(chunks)-1, operations=dict(operations),
                   modes=dict(modes), **counts, update_to_response_ms=dict(zip(
                       ['p50','p95','p99'], np.percentile(latencies,[50,95,99]).tolist())))
    write_json(out/'summary.json', summary)
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cycles', type=int, default=50)
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    folder = V2.parent/'similarity-search'/datetime.now(timezone.utc).strftime('continuous-%Y%m%dT%H%M%S.%fZ')
    print(folder, flush=True)
    print(run(folder, args.cycles, args.workers))
