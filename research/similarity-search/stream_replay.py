"""Run the S3 writer independently of readers. Validate each version after the run."""
import json
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import datetime, timezone
from threading import Event, Lock
from time import perf_counter, sleep

from continuous_replay import ARTICLES, VECTORS, NOW, quote, record, reference, updates
from dataset import V2, require
from collect import write_json
from market_book import MarketBook
from public_matches import PublicMatches, UnstableCatalog


def run(folder, cycles=20, workers=4):
    folder.mkdir(parents=True)
    book = MarketBook(2, venue='Kalshi')
    initial = [record(f'K:base{i:03}', 1, eth=bool(i%2)) for i in range(64)]
    for item in initial:
        book.apply(*item)
    records = {k:(seq,d,x) for k,seq,d,x in initial}
    lock, done = Lock(), Event()
    history = {book.generation: records.copy()}

    def quotes(keys):
        with lock:
            return {k:quote(*records[k][:2]) for k in keys}

    def reader(worker, cache):
        rows = []
        while not done.is_set():
            key = list(ARTICLES)[(worker+len(rows)) % len(ARTICLES)]
            with lock:
                before = book.generation
            try:
                result = cache.match(dict(article=key, version=1))
            except UnstableCatalog:
                result = None
            with lock:
                after = book.generation
            rows.append(dict(worker=worker, article=key, before=before, after=after, result=result))
        return rows

    with ExitStack() as stack:
        caches = []
        for i in range(workers):
            cache = PublicMatches(folder/'matches.sqlite', book.at, ARTICLES,
                                  lambda texts: [VECTORS[t] for t in texts], quotes, clock=lambda: NOW)
            stack.callback(cache.close)
            caches.append(cache)
        pool = stack.enter_context(ThreadPoolExecutor(workers))
        futures = [pool.submit(reader, i, c) for i,c in enumerate(caches)]
        start = perf_counter()
        try:
            with (folder/'updates.jsonl').open('w') as log:
                for i,(op,item) in enumerate(updates(cycles)):
                    # Every fifth cycle sends a burst. No wait for the readers.
                    sleep(.003 if i//6 % 5 == 4 else .08)
                    with lock:
                        changed = book.apply(*item)
                        require(changed == (op not in ('duplicate','late')), 'Update mismatch')
                        if changed:
                            records[item[0]] = item[1:]
                            history[book.generation] = records.copy()
                        print(json.dumps(dict(seconds=perf_counter()-start, op=op,
                                              version=book.generation, record=item)), file=log)
                sleep(.2)
        finally:
            done.set()
        elapsed = perf_counter()-start
        rows = [r for f in futures for r in f.result()]
        require(caches[0].db.execute('PRAGMA integrity_check').fetchone()==('ok',), 'SQLite')
    expected = {v:reference(records) for v,records in history.items()}
    counts = Counter()
    with (folder/'reads.jsonl').open('w') as log:
        for row in rows:
            print(json.dumps(row), file=log)
            result = row['result']
            if result is None:
                counts['unstable'] += 1
                continue
            version = result['catalog_version']
            require(row['before'] <= version <= row['after'], 'Snapshot outside request')
            truth = expected[version][row['article']][1]
            require(all(result[k]==v for k,v in truth.items()), 'Wrong ranking or quote')
            require(result['unavailable']==0, 'Missing quotes')
            counts['verified'] += 1
            counts['overlapping'] += row['before'] != row['after']
            counts['hits'] += result['cache']=='hit'
            counts['retried'] += result['retries'] > 0
    require(counts['verified'] and counts['overlapping'], 'No concurrent reads')
    summary = dict(workers=workers, cycles=cycles, seconds=elapsed, versions=len(history),
                   requests=len(rows), unstable=counts.pop('unstable',0), **counts)
    write_json(folder/'summary.json', summary)
    return summary


if __name__ == '__main__':
    path = V2.parent/'similarity-search'/datetime.now(timezone.utc).strftime('stream-%Y%m%dT%H%M%S.%fZ')
    print(path, flush=True)
    print(run(path))
