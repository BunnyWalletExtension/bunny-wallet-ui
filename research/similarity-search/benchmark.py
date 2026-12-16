"""Run as a script. V2 replay excludes encoding and transport."""
import argparse
import csv
import json
import platform
import random
import resource
import sys
from datetime import datetime, timezone
from time import perf_counter

import faiss
import numpy as np

from dataset import MATCHING, PINS, TOKENIZER, V2, VECTOR_HASH, digest, frozen, require
from collect import write_json
from evaluate import ndcg
from exact_search import Catalog
from v2_weights_eval import hit


def save(path, rows, columns):
    with path.open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


def quality(rankings, labels, statuses):
    keys = [k for k in labels if all(set(r[k][:3]) <= labels[k].keys() for r in rankings.values())]
    direct = [k for k in labels if statuses[k] == 'direct' and
              all(hit(r[k], labels[k]) is not None for r in rankings.values())]
    require(keys and direct, 'No comparable judgments')
    return {name: dict(n=len(keys), ndcg3=sum(ndcg(r[k], labels[k], 3) for k in keys)/len(keys),
                       hits=sum(hit(r[k], labels[k]) for k in direct), direct=len(direct),
                       changed3=sum(v[:3] != rankings['WBG'][k][:3] for k, v in r.items()))
            for name, r in rankings.items()}


def measure(samples):
    return {f'{stage}_p{p}': float(np.percentile([s[stage] for s in samples], p))
            for stage in samples[0] for p in (50, 95, 99)}


def run(args):
    faiss.omp_set_num_threads(1)
    start = perf_counter()
    docs, queries, vectors, reference, labels, statuses, hashes = frozen(args.root)
    loaded = perf_counter()
    n = len(docs)
    out = V2.parent/'similarity-search'/datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
    out.mkdir(parents=True)
    print(out, flush=True)
    write_json(out/'ids.json', list(docs))
    engines = {}
    builds = {}
    for name in ('numpy', 'flat'):
        t = perf_counter()
        engines[name] = Catalog(1, docs, vectors[:n], name)
        builds[name] = perf_counter()-t
    rng = random.Random(args.seed)
    order = list(range(len(queries)))
    rng.shuffle(order)
    require(0 <= args.rebuild <= len(order) and args.repeats > 0, 'Invalid sample size')
    ranks = {'WBG': reference, 'numpy': {}, 'flat': {}}
    differences, metrics = [], []
    timings = {m: [] for m in ('numpy', 'flat', 'rebuild')}
    with (out/'per-query.jsonl').open('w') as log:
        for repeat in range(args.repeats):
            for i in order[:60] + order if repeat == 0 else order:
                q = queries[i]
                key = q['_id']
                # Each first-pass warm-up precedes the complete shuffled replay.
                warm = repeat == 0 and len(timings['numpy']) < 60
                methods = ['numpy', 'flat']
                rng.shuffle(methods)
                if not warm and i in order[:args.rebuild]:
                    methods.append('rebuild')
                dense = {}
                for name in methods:
                    t = perf_counter()
                    engine = engines[name] if name in engines else Catalog(1, docs, vectors[:n], 'numpy')
                    built = perf_counter()
                    fused, branch, lexical, times = engine.search(q['text'], vectors[n+i], lambda: 0)
                    payload = json.dumps(fused)
                    end = perf_counter()
                    times.update(build=1000*(built-t), serialize=1000*(end-built)-sum(times.values()),
                                 total=1000*(end-t))
                    timings[name].append(times)
                    ids = [h['doc_id'] for h in fused]
                    dense[name] = branch
                    if not warm:
                        target = ranks['numpy' if name == 'rebuild' else name]
                        require(target.setdefault(key, ids) == ids, 'Unstable ranking '+key)
                    record = dict(query_id=key, method=name, repeat=repeat, warmup=warm, ms=times)
                    if not repeat and not warm:
                        record.update(dense=branch, lexical=lexical, fused=ids)
                    print(json.dumps(record), file=log)
                    del engine
                if not repeat and not warm:
                    a, b = dense['numpy'], dense['flat']
                    left, right = [[h['doc_id'] for h in hits] for hits in (a, b)]
                    if left != right or any(r[key] != reference[key] for r in ranks.values()):
                        differences.append(dict(query_id=key, overlap=len(set(left)&set(right)),
                            first_diff=next((j for j,(x,y) in enumerate(zip(left,right),1) if x != y), ''),
                            **{m: json.dumps(r[key][:3]) for m,r in ranks.items()},
                            **{m+'_boundary': json.dumps(e.dense.search(vectors[n+i],52)[47:])
                               for m,e in engines.items()}))
            print('Finished replay', repeat+1, flush=True)
    scores = quality(ranks, labels, statuses)
    for name, samples in timings.items():
        if samples:
            measured = samples[60:] if name in engines else samples
            metrics.append(dict(method=name, count=len(measured), **measure(measured)))
    save(out/'metrics.csv', metrics, metrics[0].keys())
    save(out/'disagreements.csv', differences,
         ['query_id','overlap','first_diff','WBG','numpy','flat','numpy_boundary','flat_boundary'])
    meta = dict(dataset=hashes, pins=PINS, tokenizer=TOKENIZER, vectors=VECTOR_HASH,
                platform=platform.platform(), machine=platform.machine(), python=sys.version,
                numpy=np.__version__, faiss=faiss.__version__, threads=faiss.omp_get_max_threads(),
                seed=args.seed, order=[queries[i]['_id'] for i in order], repeats=args.repeats,
                rebuild=args.rebuild, warmup=60, load_seconds=loaded-start, build_seconds=builds,
                peak_rss_native=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss, quality=scores,
                scripts={p.name:digest(p.read_bytes()) for p in MATCHING.with_name('similarity-search').glob('*.py')})
    write_json(out/'manifest.json', meta)
    lines = ['# V2 · 20K × 1.200 · Granite + Weighted BM25', '',
             '| Method | nDCG@3 | Hit@3 | Changed top 3 vs WBG |', '|---|---|---|---|']
    for name, s in scores.items():
        lines.append(f"| {name} | {s['ndcg3']:.4f} ({s['n']}) | {s['hits']}/{s['direct']} | {s['changed3']} |")
    lines += ['', 'Precomputed queries, single client, milliseconds. No HTTP or encoding.', '',
              '| Method | N | Total p50 | p95 | p99 | BM25 p95 | Vector p95 |', '|---|---|---|---|---|---|---|']
    for m in metrics:
        lines.append('| {method} | {count} | {total_p50:.3f} | {total_p95:.3f} | {total_p99:.3f} | {bm25_p95:.3f} | {dense_p95:.3f} |'.format(**m))
    lines += ['', f'{len(differences)} queries with different dense order or fused rankings. See disagreements.csv.']
    (out/'REPORT.md').write_text('\n'.join(lines)+'\n')
    print(*lines, sep='\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=type(V2), default=V2)
    parser.add_argument('--seed', type=int, default=23)
    parser.add_argument('--repeats', type=int, default=3)
    parser.add_argument('--rebuild', type=int, default=1, help='Queries rebuilt per pass')
    run(parser.parse_args())
