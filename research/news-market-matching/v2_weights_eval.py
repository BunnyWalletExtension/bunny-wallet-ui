"""Evaluate frozen name-weight variants, including paired and common judged subsets."""
import argparse
import csv
from itertools import product
from pathlib import Path
from statistics import mean

from benchmark import save_csv, save_lines
from collect import digest, write_json
from evaluate import ndcg
from retrieve import METHODS, load, read_jsonl
from stage4_eval import REVIEW, REPEATS, SEED, compare, read_inputs
from v2_collect import V2
from verify_run import require


def pairs():
    for suffix in ('', '+topic'):
        for m in METHODS:
            yield m+suffix, ('W'+m if m.startswith('B') else m+'+name')+suffix


def hit(top, grades):
    if any(grades.get(d) == 2 for d in top[:3]):
        return 1
    return 0 if set(top[:3]) <= grades.keys() else None


def bounds(before, after, grades, missing):
    # Complete the same missing labels on both sides, recomputing ideal DCG.
    delta = []
    for values in product(range(3), repeat=len(missing)):
        full = {**grades, **dict(zip(missing, values))}
        delta.append(ndcg(after, full, 3) - ndcg(before, full, 3))
    return min(delta), max(delta)


def evaluate(root, run):
    review = root/REVIEW
    docs, stage4, _, labels, statuses, queue = read_inputs(root, root/'stage4', review)
    meta = load(run/'manifest.json')
    original = load(root/'run/manifest.json')
    require(meta['dataset'] == original['dataset'] and meta['source_run'] == original['ranking_sha256'],
            'Different V2 run')
    for name, sha in meta['checksums'].items():
        require(digest((run/name).read_bytes()) == sha, 'Changed '+name)
    controls = read_jsonl(run/'controls.jsonl')
    ranks = {r['query_id']:r['ranks'] for r in read_jsonl(run/'rankings.jsonl')}
    require(ranks.keys() == stage4.keys() and len(ranks) == meta['queries'], 'Query set mismatch')
    require(len(controls) == meta['controls'], 'Control count')
    methods = [m for pair in pairs() for m in pair]
    for key, row in ranks.items():
        require(set(row) == set(methods), 'Method mismatch')
        require(row['WBG'] == stage4[key]['ranks']['weighted_only'], 'Changed stage 4 '+key)
        for m, ids in row.items():
            require(len(ids) == len(set(ids)) <= 30 and set(ids) <= docs.keys(), m)
    with (review.parent/'scores.csv').open() as f:
        old = {r['method']:r for r in csv.DictReader(f) if r['topic'] == 'All'}
    known = sorted(labels)
    direct = [k for k in known if statuses[k] == 'direct']
    scores, hits, missing, details = {}, {}, {}, []
    for k in known:
        unjudged = sorted({d for ids in ranks[k].values() for d in ids[:3]} - labels[k].keys())
        if unjudged:
            missing[k] = unjudged
    for m in methods:
        scores[m] = {k:ndcg(ranks[k][m], labels[k], 3) for k in known}
        hits[m] = {k:hit(ranks[k][m], labels[k]) for k in direct}
        if m in old:
            require(abs(mean(scores[m].values())-float(old[m]['ndcg3'])) < 1e-12, 'Wrong nDCG '+m)
            require(abs(mean(hits[m].values())-float(old[m]['hit3'])) < 1e-12, 'Wrong hit '+m)
    common = [k for k in known if k not in missing]
    common10 = [k for k in known if all(set(v[:10]) <= labels[k].keys() for v in ranks[k].values())]
    all_hits = [k for k in direct if all(hits[m][k] is not None for m in methods)]
    require(common and all_hits, 'No comparable judgments')
    rows, topics = [], []
    for a,b in pairs():
        paired = [k for k in known if scores[a][k] is not None and scores[b][k] is not None]
        def values(m, keys):
            return [scores[m][k] for k in keys]
        def control(m):
            return sum((c['rank'][m] or 100) <= 3 for c in controls) if m in controls[0]['rank'] else None
        stats = compare(values(b, common), values(a, common))
        limits = [bounds(ranks[k][a], ranks[k][b], labels[k], missing.get(k, [])) for k in known]
        row = dict(base=a, method=b, n=len(common), before=mean(values(a,common)),
                   after=mean(values(b,common)), **stats,
                   direct=len(all_hits), hit_before=sum(hits[a][k] for k in all_hits),
                   hit_after=sum(hits[b][k] for k in all_hits),
                   paired_n=len(paired), paired_before=mean(values(a,paired)), paired_after=mean(values(b,paired)),
                   min_delta=mean(v[0] for v in limits), max_delta=mean(v[1] for v in limits),
                   n10=len(common10), control_before=control(a), control_after=control(b),
                   changed_top3=sum(r[a][:3] != r[b][:3] for r in ranks.values()))
        for m, field in [(a,'before10'),(b,'after10')]:
            row[field] = mean(ndcg(ranks[k][m],labels[k],10) for k in common10) if common10 else None
        rows.append(row)
        for topic in sorted({stage4[k]['topic'] for k in known}):
            group = [k for k in common if stage4[k]['topic'] == topic]
            if group:
                topics.append(dict(base=a,method=b,topic=topic,n=len(group),
                                   before=mean(values(a,group)),after=mean(values(b,group)),
                                   delta=mean(scores[b][k]-scores[a][k] for k in group)))
        for k in known:
            details.append(dict(base=a,method=b,query_id=k,order=queue.index(k)+1,
                                topic=stage4[k]['topic'],text=stage4[k]['text'],
                                before=scores[a][k],after=scores[b][k],
                                hit_before=hits[a].get(k),hit_after=hits[b].get(k),
                                top_before=ranks[k][a][:3],top_after=ranks[k][b][:3]))
        print(f"{b:14} {row['before']:.4f} -> {row['after']:.4f} {row['delta']:+.4f}"
              f" {row['wins']}/{row['ties']}/{row['losses']} hit {row['hit_before']}->{row['hit_after']}")
    save_csv(run/'scores.csv', rows)
    save_csv(run/'by-topic.csv', topics)
    save_lines(run/'per-query.jsonl', details)
    save_lines(run/'missing.jsonl', (dict(query_id=k, order=queue.index(k)+1, text=stage4[k]['text'],
               doc_id=d, title=docs[d]['title'],methods=[m for m in methods if d in ranks[k][m][:3]])
               for k, ids in missing.items() for d in ids))
    write_json(run/'summary.json', dict(review_sha256=digest(review.read_bytes()),
               run_sha256=digest((run/'manifest.json').read_bytes()), evaluator_sha256=digest(Path(__file__).read_bytes()),
               seed=SEED, repeats=REPEATS, judged=len(known), common3=len(common), common10=len(common10),
               missing3=sum(map(len,missing.values())), direct=len(all_hits), results=rows))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=V2)
    parser.add_argument('--run', type=Path)
    args = parser.parse_args()
    evaluate(args.root, args.run or args.root/'weights')
