"""Compare S1 and S4 with the same Flat index, historical clock and public articles."""
import csv
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.client import HTTPConnection
from threading import Thread
from time import perf_counter

import numpy as np

from dataset import V2, frozen, require
from http_replay import Handler, ReplayServer, Resident, encoder, faiss, parse, utc
from public_matches import PublicMatches, POLICY, REVISION
from collect import write_json
from retrieve import document_text


def run():
    faiss.omp_set_num_threads(1)
    docs, queries, *_ = frozen()
    now = utc(queries[0]['as_of']).timestamp()
    markets = [dict(ticker=k, title=d['title'], closeAt=d['close_at'], eventTicker=d['event_ticker'])
               for k,d in docs.items() if d['venue']=='Kalshi' and utc(d['close_at']).timestamp()>now][:500]
    _, subset = parse(dict(text=queries[0]['text'], sentAt=int(now*1000), markets=markets), now)
    require(len(subset) == 500, 'Incomplete snapshot')
    articles = {q['_id']: (1, q['text']) for q in queries[1:129]}
    hot = list(articles)[:32]
    fresh = iter(list(articles)[32:])
    states = {k: dict(open=True, closes=d['closes'], price=0.5) for k,d in subset.items()}
    encode = encoder('cpu')
    vectors = encode([document_text(d) for d in subset.values()])
    baseline = Resident(subset, vectors, 'flat', encode, now)
    baseline.match(dict(text=queries[0]['text'], sentAt=int(now*1000), version=1))
    out = V2.parent/'similarity-search'/datetime.now(timezone.utc).strftime('cache-%Y%m%dT%H%M%S.%fZ')
    out.mkdir(parents=True)
    print(out, flush=True)
    cache = PublicMatches(out/'matches.sqlite', baseline.catalog, articles, encode,
                          lambda ids: {k: states[k] for k in ids}, clock=lambda: now)
    rows, metrics, reference = [], [], {}
    fields = ('rawTickers','mode','tickers','events','reason','warnings')
    for key in list(articles)[32:]:
        result = baseline.match(dict(text=articles[key][1], sentAt=int(now*1000), version=1))
        reference[key] = {k: result[k] for k in fields}
    with ReplayServer(('127.0.0.1', 0), Handler) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()

        def send(key):
            start = perf_counter()
            payload = (dict(text=articles[key][1], sentAt=int(now*1000), version=1)
                       if method == 'flat' else dict(article=key, version=1))
            conn = HTTPConnection(*server.server_address, timeout=60)
            try:
                conn.request('POST', '/rank', json.dumps(payload), {'Content-Type':'application/json'})
                response = conn.getresponse()
                require(response.status == 200, str(response.status))
                result = json.load(response)
            finally:
                conn.close()
            elapsed = (perf_counter()-start)*1000
            decision = {k: result[k] for k in fields}
            return dict(article=key, ms=elapsed, cache=result.get('cache'), result=decision)

        try:
            for method in ('flat', 'cold', 'hot', 'mixed'):
                server.matcher = baseline if method == 'flat' else cache
                for clients in ([1] if method=='cold' else [1,4,16,32]):
                    batch = []
                    duration = 0
                    with ThreadPoolExecutor(clients) as pool:
                        for repeat in range(1 if method=='cold' else 3):
                            keys = hot.copy()
                            if method == 'mixed':
                                keys[::4] = [next(fresh) for _ in range(8)]
                            start = perf_counter()
                            results = list(pool.map(send, keys))
                            duration += perf_counter()-start
                            for r in results:
                                require(reference.setdefault(r['article'], r['result']) == r['result'],
                                        'Changed ranking or policy '+r['article'])
                                expected = dict(flat=None, cold='miss', hot='hit',
                                                mixed='hit' if r['article'] in hot else 'miss')
                                require(r['cache'] == expected[method],
                                        'Unexpected cache path')
                                r.update(method=method, clients=clients, repeat=repeat)
                            batch.extend(results)
                    rows.extend(batch)
                    p50,p95,p99 = np.percentile([r['ms'] for r in batch], [50,95,99])
                    metrics.append(dict(method=method, clients=clients, n=len(batch),
                                        hits=sum(r['cache']=='hit' for r in batch),
                                        p50=p50,p95=p95,p99=p99,qps=len(batch)/duration))
                    print(metrics[-1], flush=True)
        finally:
            server.shutdown()
            worker.join()
            cache.close()
    write_json(out/'manifest.json', dict(snapshot=now, tickers=list(subset), articles=list(articles),
               policy=POLICY, revision=REVISION, device='cpu', simulated_quotes=True,
               catalog=baseline.catalog.checksum(), summary=metrics))
    (out/'per-query.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in rows))
    with (out/'metrics.csv').open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=metrics[0].keys())
        writer.writeheader()
        writer.writerows(metrics)


if __name__ == '__main__':
    run()
