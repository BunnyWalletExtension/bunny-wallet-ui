"""Hold headlines, title-only Granite and display policy fixed while varying market scope."""
import argparse
from collections import Counter
import json
from pathlib import Path

import numpy as np

from dataset import frozen, require, digest, validate
from coverage_vectors import titles
from discover_shadow import REVISION
from build import utc
from abstention import decide, inspect_candidates
from collect import write_json
from retrieve import load
from market_book import MarketBook


def run(folder):
    docs, queries, _, _, labels, statuses, hashes = frozen()
    meta = load(folder/'inputs.json')
    path = folder/'titles.npy'
    require(meta['dataset'] == hashes and meta['revision'] == REVISION
            and meta['vectors'] == digest(path.read_bytes())
            and meta['texts'] == digest('\n'.join(titles(docs, queries)).encode()), 'Title inputs')
    vectors = np.load(path, allow_pickle=False)
    validate(vectors, len(docs)+len(queries), 768, True)
    now = utc(queries[0]['as_of']).timestamp()
    require(all(utc(q['as_of']).timestamp() == now for q in queries), 'Mixed snapshot')
    first = [k for k,d in docs.items() if d['venue']=='Kalshi'][:500]
    summary = {}
    with (folder/'coverage.jsonl').open('w') as log:
        for name, venue in [('first500','Kalshi'), ('kalshi','Kalshi'), ('both',None)]:
            book = MarketBook(768, venue)
            for i, (k,d) in enumerate(docs.items()):
                if name == 'first500' and k not in first:
                    continue
                book.apply(k, 1, dict(title=d['title'], text='', venue=d['venue'], active=True,
                           event_ticker=d['event_ticker'], opens=utc(d['open_at']).timestamp(),
                           closes=utc(d['close_at']).timestamp()), vectors[i])
            catalog = book.at(now)
            engine = catalog.engine
            stats = Counter(markets=len(engine.ids), direct=0, event=0, abstain=0,
                            top3_confirmed=0, top30_confirmed=0, display_confirmed=0)
            reasons = Counter()
            for q, vector in zip(queries, vectors[len(docs):], strict=True):
                hits, dense, _, _ = catalog.search(q['text'], vector, lambda: now)
                ids = [h['doc_id'] for h in hits]
                entries = inspect_candidates(q['text'], ids, engine.docs, engine.signals,
                                             {h['doc_id']: h['score'] for h in dense})
                decision = decide(entries)
                key = q['_id']
                mode = decision['mode']
                stats[mode] += 1
                if key in labels and mode == 'event':
                    events = {docs[k]['event_ticker'] for k,g in labels[key].items() if g > 0}
                    stats['known_event'] += bool(events.intersection(decision['events']))
                if mode == 'direct' and key not in labels:
                    stats['display_outside_positive_labels'] += 1
                if statuses.get(key) == 'direct':
                    grades = labels[key]
                    stats['known_direct'] += 1
                    stats['known_direct_'+mode] += 1
                    if not any(grades.get(k)==2 for k in decision['tickers']):
                        reason = next((e[4] for e in entries if grades.get(e[0])==2), 'outside_top30')
                        reasons[reason] += 1
                    stats['available'] += any(v==2 and k in engine.docs for k,v in grades.items())
                    for stage, keys in [('top3', ids[:3]), ('top30', ids), ('display', decision['tickers'])]:
                        if any(grades.get(k)==2 for k in keys):
                            stats[stage+'_confirmed'] += 1
                        elif any(k not in grades for k in keys):
                            stats[stage+'_unknown'] += 1
                print(json.dumps(dict(scope=name, query=key, topic=q['topic'], raw=ids,
                                      decision=decision, status=statuses.get(key,'unreviewed'))), file=log)
            summary[name] = dict(stats, first_known_miss=dict(reasons))
            print(name, summary[name], flush=True)
    write_json(folder/'coverage.json', summary)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    run(parser.parse_args().folder)
