"""Prepare blind review and score the frozen BunnyWallet pilot and explicit controls."""
import argparse
import csv
from collections import Counter, defaultdict
import json
from pathlib import Path
import random
from statistics import mean

from auto_label import select_queue, suggest
from control_queries import CONTROL
from evaluate import agreement, score, summarize
from pilot_labels import propose
from retrieve import DATA, METHODS, digest, load, load_pilot, read_jsonl, write_json
from verify_run import read_rankings, require, verify

RUN = DATA / 'runs' / 'pilot-2026-12-14-cpu'
OUT = DATA / 'benchmark'
SEED = 20261214


def save_lines(path, rows):
    with path.open('w', encoding='utf-8') as handle:
        for row in rows:
            print(json.dumps(row, ensure_ascii=False, allow_nan=False), file=handle)


def save_csv(path, rows):
    with path.open('w', encoding='utf-8', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def inputs(root, run):
    verify(run, root)
    manifest = load(run / 'manifest.json')
    corpus, snapshots, queries, hashes = load_pilot(root)
    runs = {code: read_rankings(run, manifest, code) for code in METHODS}
    ranking = {q['_id']: {m: [hit['doc_id'] for hit in runs[m][q['_id']]['results']]
                           for m in METHODS} for q in queries}
    return corpus, snapshots, queries, ranking, hashes


def pool_for(q, ids, ranks, corpus, extras):
    rng = random.Random(f"{SEED}-{q['_id']}")
    top = {doc for hits in ranks.values() for doc in hits[:10]}
    pool = top | set(extras or {})
    if extras and 2 in extras.values():
        pool.update(doc for hits in ranks.values() for doc in hits[:30])
    # Sample confusable contracts from other dates without relying on the best method.
    events = {corpus[d]['event_ticker'] for d in pool}
    series = {corpus[d]['series'] for d in pool}
    other_dates = [i for i in ids if corpus[i]['series'] in series and corpus[i]['event_ticker'] not in events]
    pool.update(rng.sample(other_dates, min(5, len(other_dates))))
    remaining = sorted(set(ids)-pool)
    pool.update(rng.sample(remaining, min(3, len(remaining))))
    ordered = sorted(pool)
    rng.shuffle(ordered)
    return ordered, len(top)


def status_for(grades):
    if grades is None:
        return 'unknown'
    if 2 in grades.values():
        return 'direct'
    return 'related_only' if 1 in grades.values() else 'no_match'


def prepare(corpus, snapshots, queries, ranking):
    pools, proposals, records = {}, {}, []
    for query in queries:
        qid = query['_id']
        ids = snapshots[query['snapshot_id']]
        group, positives, why = propose(query, [corpus[i] for i in ids])
        pool, top_count = pool_for(query, ids, ranking[qid], corpus, positives)
        pools[qid] = pool
        proposals[qid] = (group, positives, why)
        records.append(dict(query_id=qid, track=query['track'], unique_top10=top_count,
                            pairs=len(pool), events=len({corpus[i]['event_ticker'] for i in pool})))
    return pools, proposals, records


def write_page(name, data):
    template = Path(__file__).with_name('review.html').read_text(encoding='utf-8')
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<',r'\u003c')
    (OUT / name).write_text(template.replace('__REVIEW_DATA__',payload),encoding='utf-8')


def build_review(corpus, snapshots, queries, pools, hashes, ranking):
    rng = random.Random(SEED)
    blind = [dict(query_id=q['_id'], text=q['text'], track=q['track'], as_of=q['as_of'],
                  published_at=q.get('published_at'), snapshot_id=q['snapshot_id'], pool=pools[q['_id']])
             for q in queries]
    rng.shuffle(blind)
    fingerprint = digest(json.dumps([hashes, blind], sort_keys=True).encode())
    data = dict(version=fingerprint, questions=blind, documents=corpus, snapshots=snapshots)
    write_page('review.html', data)
    save_lines(OUT / 'pool.jsonl', blind)
    sources = {row['source_id']:row for row in read_jsonl(DATA/'sources.jsonl')}
    hints = {q['_id']:suggest(q,sources[q['source_id']],[corpus[k] for k in snapshots[q['snapshot_id']]])
             for q in queries}
    queue = select_queue(queries, hints, ranking, corpus, SEED)
    revision = digest(json.dumps([fingerprint, hints, queue], sort_keys=True).encode())
    write_page('assisted.html', dict(data, suggestions=hints, queue=queue, assistVersion=revision))
    save_lines(OUT/'auto-labels.jsonl', (dict(query_id=k, **hint) for k,hint in hints.items()))
    info = dict(version=revision, priority=queue, total=len(hints))
    print('Review queue',len(queue),'of',len(hints),OUT/'assisted.html')
    return fingerprint, info


def review_record(record, query, pool, corpus, ids):
    require(record.get('complete') is True, 'Expected a completed record')
    require(record.get('coverage') in ('pool','snapshot','unknown'), 'Invalid scope')
    if record['coverage'] == 'unknown':
        return None
    event_grades, exceptions = record['events'], record['exceptions']
    event_ids = {corpus[d]['event_ticker'] for d in ids}
    require(event_grades.keys() <= event_ids and exceptions.keys() <= set(ids), 'Out-of-scope judgment')
    require(all(type(x) is int and 0 <= x <= 2 for x in [*event_grades.values(), *exceptions.values()]),
            'Invalid grade')
    grades = {}
    for doc in ids:
        value = exceptions.get(doc, event_grades.get(corpus[doc]['event_ticker']))
        if value is not None:
            grades[doc] = value
    require(set(pool) <= grades.keys(), 'Unjudged pooled pair')
    if record['coverage']=='snapshot':
        require(len(grades)==len(ids), 'Incomplete catalog review')
    require(max(grades.values(), default=0)>0 or record['coverage']=='snapshot',
            'Confirm full scope or use unknown for an empty positive set')
    if max(grades.values(), default=0)>0:
        evidence = record.get('evidence','').strip()
        require(evidence and evidence in query['text'], 'Evidence must occur in the original query')
    return grades


def assess(corpus, snapshots, queries, ranking, pools, proposals, output, source, records=None):
    judgments, reviews, metrics, per_track = [], [], [], defaultdict(list)
    events = {i:d['event_ticker'] for i,d in corpus.items()}
    qrels = defaultdict(list)
    for q in queries:
        qid, track = q['_id'], q['track']
        ids = snapshots[q['snapshot_id']]
        pool = pools[qid]
        group, positives, reason = proposals[qid]
        exhaustive = source == 'control'
        if records is not None:
            record = records.get(qid, {})
            reviewed = record.get('complete') is True
            grades = review_record(record, q, pool, corpus, ids) if reviewed else None
            reason = record.get('note','') if reviewed else ''
            evidence = record.get('evidence','') if reviewed else ''
            exhaustive = grades is not None and record['coverage']=='snapshot'
        else:
            scope = ids if exhaustive else pool
            grades = None if positives is None else {doc:positives.get(doc,0) for doc in scope}
            evidence = q['text'] if positives else ''
        status = status_for(grades)
        reviews.append(dict(query_id=qid, track=track, snapshot_id=q['snapshot_id'], source=source, group=group, status=status,
                            exhaustive=exhaustive, reason=reason, evidence=evidence, judged=len(grades or {})))
        if track not in qrels:
            qrels[track] = []
        for doc, grade in (grades or {}).items():
            qrels[track].append((qid,doc,grade))
            judgments.append(dict(query_id=qid, track=track, snapshot_id=q['snapshot_id'], doc_id=doc, grade=grade, source=source,
                                  reason=reason if grade else 'outside_target', evidence=evidence if grade else ''))
        for method, hits in ranking[qid].items():
            # Explicit baseline: display the first three candidates with no score threshold.
            scores = score(hits, grades or {}, status, events, exhaustive=exhaustive, displayed=hits[:3])
            row = dict(query_id=qid, method=method, track=track, group=group, status=status,
                       returned=len(hits), top10=len(hits[:10]), judged=sum(d in (grades or {}) for d in hits[:10]),
                       metrics=scores)
            metrics.append(row)
            per_track[track,method].append(row)
    output.mkdir(parents=True,exist_ok=True)
    (output/'qrels').mkdir(exist_ok=True)
    for track, rows in qrels.items():
        with (output/'qrels'/f'{track}.tsv').open('w',encoding='utf-8',newline='') as handle:
            writer = csv.writer(handle, delimiter='\t',lineterminator='\n')
            writer.writerow(['query-id','corpus-id','score'])
            writer.writerows(rows)
    save_lines(output/'judgments.jsonl', judgments)
    save_lines(output/'reviews.jsonl', reviews)
    save_lines(output/'per-query.jsonl', metrics)
    summaries, flat = {}, []
    for (track,method),rows in per_track.items():
        result = summarize(rows)
        summaries.setdefault(track,{})[method] = result
        row = dict(track=track, method=method, judged_at_10=result['judged_at_10'], empty=result['empty'])
        for key in ['ndcg3','ndcg10','direct_ndcg3','event_hit3','hit3','hit30','recall30_known',
                    'recall30','false_show','show_related_only','display_hit3']:
            metric = result['metrics'].get(key,{})
            row[key] = metric.get('mean')
            row[key+'_n'] = metric.get('n',0)
        flat.append(row)
    save_csv(output/'scores.csv',flat)
    counts = {t: dict(Counter(r['status'] for r in reviews if r['track']==t)) for t in summaries}
    report = dict(source=source,display_policy='simulate_unfiltered_top3',counts=counts,results=summaries)
    if records is not None:
        done = [q['_id'] for q in queries if records.get(q['_id'],{}).get('complete')]
        seconds = sum(records[qid].get('seconds',0) for qid in done)
        report['workload'] = dict(completed=len(done), active_seconds=seconds,
                                  pooled_pairs=sum(len(pools[qid]) for qid in done))
    write_json(output/'scores.json', report)
    print(source,counts)


def compare_reviews(first, second, fingerprint, queries, pools, snapshots, corpus):
    paired = []
    for path in (first, second):
        export = load(path)
        require(export['version']==fingerprint, 'Review version mismatch')
        grades = {}
        for q in queries:
            key = q['_id']
            row = export['records'].get(key, {})
            if row.get('complete'):
                values = review_record(row,q,pools[key],corpus,snapshots[q['snapshot_id']])
                if values is not None:
                    grades.update({(key,d):values[d] for d in pools[key]})
        paired.append(grades)
    return agreement(*paired)


def main(review=None, second=None):
    OUT.mkdir(exist_ok=True)
    data = inputs(DATA, RUN)
    corpus, snapshots, queries, ranking, hashes = data
    pools, proposals, workload = prepare(*data[:4])
    fingerprint, assisted = build_review(corpus,snapshots,queries,pools,hashes,ranking)
    save_csv(OUT/'workload.csv',workload)
    if second:
        require(review is not None, 'Supply --review for the first set of labels')
        print(compare_reviews(review,second,fingerprint,queries,pools,snapshots,corpus))
        return
    if review:
        export = load(review)
        require(export['version']==fingerprint, 'Review version mismatch')
        require(export['records'].keys() <= pools.keys(), 'Unknown query ID')
        require(any(r.get('complete') is True for r in export['records'].values()), 'No completed reviews')
        mode = export.get('mode','blind')
        require(mode in ('blind','assisted'), 'Unknown review mode')
        if mode=='assisted':
            require(export.get('assistVersion')==assisted['version'], 'Suggestion version mismatch')
        target = OUT / 'reviewed' / digest(review.read_bytes())[:16]
        assess(*data[:4],pools,proposals,target,'reviewer_assisted' if mode=='assisted' else 'reviewer',export['records'])
        write_json(target/'submitted.json',export)
        print(target)
        return
    assess(*data[:4],pools,proposals,OUT/'provisional','provisional')
    controls = inputs(CONTROL,CONTROL/'run')
    cpools, cproposals, _ = prepare(*controls[:4])
    assess(*controls[:4],cpools,cproposals,CONTROL/'scores','control')
    write_json(OUT/'manifest.json',dict(version=fingerprint, seed=SEED, dataset=hashes, assisted=assisted,
        retrieval=load(RUN/'manifest.json')['ranking_sha256'],controls=controls[4],
        top10_pairs=sum(w['unique_top10'] for w in workload), review_pairs=sum(map(len,pools.values())),
        mean_pairs=mean(map(len,pools.values())), event_groups=sum(w['events'] for w in workload),
        scripts={p:digest(Path(__file__).with_name(p).read_bytes()) for p in
                 ('benchmark.py','auto_label.py','review.html','pilot_labels.py','evaluate.py','control_queries.py')}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--review',type=Path)
    parser.add_argument('--second',type=Path)
    options = parser.parse_args()
    main(options.review,options.second)
