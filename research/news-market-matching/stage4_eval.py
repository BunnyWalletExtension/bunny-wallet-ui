"""Evaluate frozen stage 4 rankings on a versioned V2 review export."""
import argparse
from collections import Counter
from pathlib import Path
from statistics import mean

import numpy as np

from benchmark import save_csv, save_lines, status_for
from collect import digest, write_json
from entity_rank import METHODS4
from evaluate import ndcg
from retrieve import load, load_pilot, read_jsonl
from stage4 import baseline
from v2_collect import V2
from v2_review import validate
from verify_run import require

REVIEW = 'reviewed/aae3b2aef9dc3b0b/submitted.json'
SEED = 20261215
REPEATS = 20000


def read_inputs(root, run, review):
    docs, _, queries, hashes = load_pilot(root)
    meta = load(root/'review/manifest.json')
    manifest = load(run/'manifest.json')
    require(manifest['dataset'] == hashes == meta['dataset'], 'Wrong dataset')
    require(manifest['source_run'] == meta['rankings'] ==
            load(root/'run/manifest.json')['ranking_sha256'], 'Wrong source run')
    require(manifest['methods'] == list(METHODS4), 'Wrong methods')
    for name in ('rankings.jsonl', 'controls.jsonl'):
        require(digest((run/name).read_bytes()) == manifest['checksums'][name], 'Edited '+name)
    require(digest((root/'run/BG.jsonl').read_bytes()) == meta['rankings']['BG'], 'Edited BG')
    pool_path = root/'review/pool.jsonl'
    require(digest(pool_path.read_bytes()) == meta['pool_hash'], 'Edited pool')
    pool = {r['_id']: r for r in read_jsonl(pool_path)}
    export = load(review)
    require(export['mode'] == 'v2-assisted' and export['version'] == meta['version'], 'Wrong review')
    require(export['records'].keys() <= pool.keys(), 'Unknown query')
    original = baseline(root, 'BG')
    rows = read_jsonl(run/'rankings.jsonl')
    ranks = {r['query_id']: r for r in rows}
    require(len(rows) == len(ranks) == len(queries) == manifest['queries'], 'Missing query')
    for q in queries:
        k = q['_id']
        row = ranks[k]
        require((row['text'], row['topic']) == (q['text'], q['topic']), 'Changed query')
        require(row['ranks']['BG'] == original[k], 'Changed BG')
        for name in METHODS4:
            ids = row['ranks'][name]
            require(len(ids) == len(set(ids)) == 30 and set(ids) <= docs.keys(), 'Bad ranking')
    controls = read_jsonl(run/'controls.jsonl')
    require(len(controls) == manifest['controls'], 'Missing controls')
    labels, statuses = {}, {}
    for k, record in export['records'].items():
        if record.get('complete') is True:
            grades = validate(pool[k], record, docs)
            statuses[k] = status_for(grades)
            if statuses[k] in ('direct', 'related_only'):
                labels[k] = grades
    require(labels, 'No queries with positive judgments')
    return docs, ranks, controls, labels, statuses, meta['queue']


def common_keys(ranks, labels, depth):
    return sorted(k for k, grades in labels.items()
                  if all(set(ranks[k]['ranks'][name][:depth]) <= grades.keys() for name in METHODS4))


def compare(scores, reference):
    delta = np.asarray(scores) - np.asarray(reference)
    rng = np.random.default_rng(SEED)
    draws = rng.choice(delta, size=(REPEATS, len(delta))).mean(axis=1)
    low, high = np.quantile(draws, [.025, .975])
    return dict(delta=float(delta.mean()), low=float(low), high=float(high),
                wins=int(sum(delta > 0)), ties=int(sum(delta == 0)), losses=int(sum(delta < 0)))


def evaluate(root, run, review, out):
    docs, ranks, controls, labels, statuses, queue = read_inputs(root, run, review)
    shared = common_keys(ranks, labels, 3)
    deep = common_keys(ranks, labels, 10)
    require(shared, 'No shared judged top 3')
    direct = [k for k in shared if statuses[k] == 'direct']
    scores, hits, rows, topics = {}, {}, [], []
    changes, missing = [], []
    for k, grades in labels.items():
        row = ranks[k]
        unseen = {}
        for name, ids in row['ranks'].items():
            for pos, doc in enumerate(ids[:10], 1):
                if doc not in grades:
                    unseen.setdefault(doc, {})[name] = pos
        for doc, positions in unseen.items():
            missing.append(dict(query_id=k, order=queue.index(k)+1, text=row['text'], doc_id=doc,
                                title=docs[doc]['title'], best=min(positions.values()), methods=positions))
    for name in METHODS4:
        def top(key, depth=3):
            return ranks[key]['ranks'][name][:depth]
        scores[name] = {k: ndcg(top(k), labels[k], 3) for k in shared}
        hits[name] = {k: int(any(labels[k][doc] == 2 for doc in top(k))) for k in direct}
        graded10 = sum(len(set(top(k, 10)) & grades.keys()) for k, grades in labels.items())
        rows.append(dict(method=name, n=len(shared), ndcg3=mean(scores[name].values()),
                         **compare(list(scores[name].values()), list(scores['BG'].values())),
                         hit3=sum(hits[name].values()), direct=len(direct),
                         controls_hit3=sum((r['rank'][name] or 100) <= 3 for r in controls),
                         changed_top3=sum(top(k) != ranks[k]['ranks']['BG'][:3] for k in ranks),
                         judged10=graded10/(10*len(labels)), n10=len(deep),
                         ndcg10=mean(ndcg(top(k, 10), labels[k], 10) for k in deep) if deep else None))
        for topic in sorted({r['topic'] for r in ranks.values()}):
            group = [k for k in shared if ranks[k]['topic'] == topic]
            remaining = [k for k in shared if ranks[k]['topic'] != topic]
            topics.append(dict(topic=topic, method=name, n=len(group),
                               delta_without=mean(scores[name][k]-scores['BG'][k] for k in remaining) if remaining else None,
                               unknown=sum(s == 'unknown' and ranks[k]['topic'] == topic for k,s in statuses.items()),
                               ndcg3=mean(scores[name][k] for k in group) if group else None,
                               delta=mean(scores[name][k]-scores['BG'][k] for k in group) if group else None,
                               hit3=sum(hits[name].get(k,0) for k in group),
                               direct=sum(k in hits[name] for k in group)))
        for k in shared:
            old = ranks[k]['ranks']['BG'][:3]
            if top(k) == old:
                continue
            def describe(ids):
                return ' | '.join(f"[{labels[k][doc]}] {docs[doc]['title']}" for doc in ids)
            changes.append(dict(method=name, order=queue.index(k)+1, query_id=k, topic=ranks[k]['topic'],
                                text=ranks[k]['text'], delta=scores[name][k]-scores['BG'][k],
                                direct_before=hits['BG'].get(k), direct_after=hits[name].get(k),
                                before=describe(old), after=describe(top(k))))
    coverage = {feat: dict(all=sum(bool(r['query'][feat]) for r in ranks.values()),
                           judged=sum(bool(ranks[k]['query'][feat]) for k in shared))
                for feat in ('entities','events','dates','amounts')}
    summary = dict(review_sha256=digest(review.read_bytes()), run_sha256=digest((run/'manifest.json').read_bytes()),
                   evaluator_sha256=digest(Path(__file__).read_bytes()), seed=SEED, repeats=REPEATS,
                   statuses=Counter(statuses.values()), pairs=sum(map(len,labels.values())),
                   queries=len(ranks), controls=len(controls), shared3=len(shared), shared10=len(deep),
                   missing3=sum(r['best'] <= 3 for r in missing), missing10=len(missing),
                   coverage=coverage, results=rows)
    out.mkdir(parents=True,exist_ok=True)
    save_csv(out/'ablation.csv',rows)
    save_csv(out/'by-topic.csv',topics)
    if changes:
        save_csv(out/'changes.csv',changes)
    else:
        (out/'changes.csv').write_text('')
    save_lines(out/'missing.jsonl',sorted(missing,key=lambda r:(r['best'],r['order'])))
    write_json(out/'summary.json',summary)
    print('Shared top 3 / top 10', len(shared),len(deep),'Missing pairs',len(missing))
    for row in rows:
        print('{method:14} {ndcg3:.4f} {delta:+.4f} [{low:+.4f},{high:+.4f}] '
              '{wins}/{ties}/{losses} {hit3}/{direct} {controls_hit3}'.format(**row))
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=V2)
    parser.add_argument('--run',type=Path)
    parser.add_argument('--review',type=Path)
    parser.add_argument('--output',type=Path)
    args = parser.parse_args()
    run = args.run or args.root/'stage4'
    path = args.review or args.root/REVIEW
    target = args.output or (run/digest(path.read_bytes())[:16] if args.review else run)
    evaluate(args.root,run,path,target)
