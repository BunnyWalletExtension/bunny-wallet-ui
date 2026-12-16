"""Local, single-worker HTTP replay of title-only Discover requests at V2 snapshot time."""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.client import HTTPConnection
from http.server import HTTPServer
from threading import Thread

import numpy as np

from dataset import V2, frozen, require
import faiss
from abstention import decide, inspect_candidates
from build import utc
from collect import write_json
from discover_shadow import Handler, Matcher, REVISION, encoder, parse, warnings
from entity_signals import extract
from exact_search import Catalog
from retrieve import document_text

timer = time.perf_counter


class Resident:
    def __init__(self, docs, vectors, method, encode, now):
        self.catalog = Catalog(1, docs, vectors, method)
        self.encode = encode
        self.now = now
        self.stages = []

    def match(self, payload):
        require(payload.get('version') == 1, 'Snapshot')
        text, _ = parse(dict(payload, markets=[]), self.now)
        start = timer()
        vector = self.encode([text])[0]
        encoded = timer()
        hits, dense, _, stages = self.catalog.search(text, vector, lambda: self.now)
        keys = [h['doc_id'] for h in hits]
        engine = self.catalog.engine
        similarities = {h['doc_id']: h['score'] for h in dense}
        entries = inspect_candidates(text, keys, engine.docs, engine.signals, similarities)
        query = extract(text)
        result = dict(method='weighted_only', rawTickers=keys[:3], eligible=len(engine.ids),
                      **decide(entries), warnings=[warnings(query,engine.signals[k]) for k in keys[:3]],
                      revision=REVISION)
        self.stages.append(dict(**stages, encode=(encoded-start)*1000))
        return result


class ReplayServer(HTTPServer):
    request_queue_size = 64


def run():
    faiss.omp_set_num_threads(1)
    docs, queries, *_ = frozen()
    now = utc(queries[0]['as_of']).timestamp()
    markets = [dict(ticker=k, title=d['title'], closeAt=d['close_at'], eventTicker=d['event_ticker'])
               for k,d in docs.items() if d['venue']=='Kalshi' and utc(d['close_at']).timestamp()>now][:500]
    request = dict(text=queries[0]['text'], sentAt=int(now*1000), markets=markets)
    _, subset = parse(request, now)
    require(len(subset) == 500, 'Incomplete snapshot')
    out = V2.parent/'similarity-search'/datetime.now(timezone.utc).strftime('http-%Y%m%dT%H%M%S.%fZ')
    out.mkdir(parents=True)
    print(out, flush=True)
    start = timer()
    encode = encoder('cpu')
    model_seconds = timer()-start
    stages = {}
    samples, summary, builds, reference = [], [], {}, {}
    with ReplayServer(('127.0.0.1', 0), Handler) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        for method in ('current', 'numpy', 'flat'):
            start = timer()
            if method == 'current':
                matcher = Matcher(encode, clock=lambda: now)
            else:
                vectors = encode([document_text(d) for d in subset.values()])
                matcher = Resident(subset, vectors, method, encode, now)
            builds[method] = timer()-start
            server.matcher = matcher

            def send(q):
                begin = timer()
                payload = dict(text=q['text'], sentAt=int(now*1000))
                payload.update(dict(markets=markets) if method=='current' else dict(version=1))
                client = HTTPConnection(*server.server_address, timeout=60)
                try:
                    client.request('POST', '/rank', json.dumps(payload), {'Content-Type':'application/json'})
                    response = client.getresponse()
                    require(response.status == 200, str(response.status))
                    result = json.load(response)
                finally:
                    client.close()
                elapsed = (timer()-begin)*1000
                require(result['method']=='weighted_only' and result['eligible']==500, 'Fallback')
                return dict(query=q['_id'], ms=elapsed, top=result['rawTickers'])

            first = send(queries[0])
            print(method, 'first', first['ms'], flush=True)
            for clients in (1, 4, 16, 32):
                rows = []
                with ThreadPoolExecutor(clients) as pool:
                    for repeat in range(3):
                        begin = timer()
                        for row in pool.map(send, queries[1:33]):
                            key = row['query']
                            row.update(method=method, clients=clients, repeat=repeat,
                                       changed=reference.setdefault(key,row['top']) != row['top'])
                            rows.append(row)
                        duration = timer()-begin
                        samples.extend(rows[-32:])
                        print(method, clients, repeat, round(32/duration, 1), flush=True)
                        rows[-1]['batch_seconds'] = duration
                p50,p95,p99 = np.percentile([r['ms'] for r in rows], [50,95,99])
                summary.append(dict(method=method, clients=clients, first=first['ms'], p50=p50,
                                    p95=p95, p99=p99, changed=sum(r['changed'] for r in rows),
                                    qps=len(rows)/sum(r.get('batch_seconds',0) for r in rows)))
            if method != 'current':
                stages[method] = matcher.stages
        server.shutdown()
        worker.join()
    write_json(out/'stages.json', stages)
    write_json(out/'manifest.json', dict(snapshot=now, tickers=list(subset), model_seconds=model_seconds,
                                        revision=REVISION, device='cpu', build_seconds=builds, summary=summary))
    (out/'per-query.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in samples))
    print(summary)


if __name__ == '__main__':
    run()
