"""Evaluate display decisions separately from ranking. Never infer negatives from unknowns."""
import argparse
from collections import Counter
from pathlib import Path

import numpy as np

from abstention import SEMANTIC_MIN, DIRECT_MIN, EVENT_MIN, decide, inspect_candidates
from benchmark import save_lines, status_for
from collect import write_json
from retrieve import document_text, load, read_jsonl
from stage4 import granite, dense_hits
from stage4_eval import REVIEW, read_inputs
from v2_review import validate
from v3_check import audit
from v3_holdout import V2, V3, require, sha

SUBMISSION = V3/'reviewed/95614915026560d6/submitted.json'
METHOD = 'weighted_only'


def observation(q,keys,docs,grades,group,similarities=None,semantic_min=SEMANTIC_MIN):
    entries = inspect_candidates(q['text'],keys,docs,similarities=similarities,semantic_min=semantic_min)
    return dict(query_id=q['_id'],topic=q['topic'],group=group,grades=grades,
                status=status_for(grades),entries=entries,
                positives={docs[k]['event_ticker'] for k,v in (grades or {}).items() if v})


def measure(rows,event_min=EVENT_MIN,direct_min=DIRECT_MIN):
    decisions = []
    stats = Counter()
    for r in rows:
        status,g,entries = r['status'],r['grades'],r['entries']
        decision = decide(entries,event_min,direct_min)
        mode = decision['mode']
        tickers = decision['tickers']
        decisions.append(dict(query_id=r['query_id'],topic=r['topic'],group=r['group'],status=status,
                              decision=decision,trace=entries))
        stats[status] += 1
        if status=='unknown':
            stats['unknown_'+mode]+=1
            continue
        stats['verified']+=1
        stats['served_'+mode]+=1
        if status=='no_match':
            stats['false_shows']+=int(mode!='abstain')
        elif status=='related_only':
            stats['related_shown_ticker']+=int(mode=='direct')
        elif status=='direct':
            before=[g.get(e[0]) for e in entries[:3]]
            after=[g.get(k) for k in tickers]
            for step,labels in [('raw',before),('filtered',after)]:
                stats[step+'_hits']+=int(2 in labels)
                stats[step+'_unresolved']+=int(2 not in labels and None in labels)
        for k in tickers:
            stats['tickers']+=1
            stats['unjudged_tickers']+=int(k not in g)
            stats['direct_tickers']+=int(g.get(k)==2)
        if mode=='event':
            stats['known_event_hits']+=int(bool(set(decision['events']) & r['positives']))
        # Stress test only. Hide positive and unjudged tickers and every known relevant event.
        # This is not a sample of headlines verified no_match on the complete snapshot.
        negatives = [e for e in entries if g.get(e[0])==0 and e[1] not in r['positives']]
        if negatives and status in ('direct','related_only'):
            stats['negative_subsets']+=1
            stats['negative_'+decide(negatives,event_min,direct_min)['mode']]+=1
    for key in ('direct','related_only','unknown','no_match','false_shows','served_direct','served_event',
                'served_abstain','known_event_hits','related_shown_ticker','tickers','unjudged_tickers',
                'direct_tickers','raw_hits','filtered_hits','filtered_unresolved','negative_subsets',
                'negative_direct','negative_event','negative_abstain'):
        stats.setdefault(key,0)
    stats['false_show_rate'] = stats['false_shows']/stats['no_match'] if stats['no_match'] else None
    return dict(stats),decisions


def development(semantic_min=SEMANTIC_MIN):
    docs,ranks,_,labels,statuses,queue = read_inputs(V2,V2/'stage4',V2/REVIEW)
    items=[k for k in queue if k in statuses]
    vectors=granite(V2,[document_text(d) for d in docs.values()]+[r['text'] for r in ranks.values()],
                    load(V2/'run/manifest.json'))
    queries=dict(zip(ranks,vectors[len(docs):],strict=True))
    dense=dense_hits(list(docs),vectors[:len(docs)],np.stack([queries[k] for k in items]))
    scores={k:{h['doc_id']:h['score'] for h in hits} for k,hits in zip(items,dense,strict=True)}
    return [observation(dict(_id=k,**ranks[k]),ranks[k]['ranks'][METHOD],docs,labels.get(k),'dev',scores[k],semantic_min)
            for k in queue if k in statuses]


def replay(submission):
    docs = audit(V3)
    folder = V3/'review'
    export = load(submission)
    meta = load(folder/'manifest.json')
    require(export['mode']=='v3-blind' and export['version']==meta['version'],'Wrong V3 review')
    questions = read_jsonl(folder/'pool.jsonl')
    groups,ranks = load(folder/'strata.json'),load(folder/'ranks.json')
    records = export['records']
    require(records.keys()==groups.keys(),'Incomplete V3 review')
    source = load(V2/'run/manifest.json')
    vectors = granite(V3,[document_text(d) for d in docs.values()],source)
    news = granite(V3,[q['text'] for q in questions],source)
    rows = []
    for q,hits in zip(questions,dense_hits(list(docs),vectors,news),strict=True):
        k = q['_id']
        require(records[k].get('complete') is True and not records[k].get('usedHints'),'Invalid review')
        rows.append(observation(q,ranks[k][METHOD],docs,validate(q,records[k],docs),groups[k],
                                {h['doc_id']:h['score'] for h in hits}))
    return rows


def run(submission,out):
    dev = development()
    cosine_sweep = {str(cutoff):measure(dev if cutoff==SEMANTIC_MIN else development(cutoff))[0]
                    for cutoff in (.84,.87,.9,1.01)}
    sweep = {f'{event}/{direct}':measure(dev,event,direct)[0]
             for event,direct in [(2,3),(2,4),(3,3),(3,4),(4,4),(4,5)]}
    for name,s in sweep.items():
        print(name, 'direct hits',s['filtered_hits'],'event hits',s['known_event_hits'],
              'ticker on related',s['related_shown_ticker'],'negative outputs',
              s['negative_direct']+s['negative_event'],'/',s['negative_subsets'])
    later = replay(submission)
    traces,results = [],{}
    for name,items in [('V2',dev)]+[(group,[r for r in later if r['group']==group])
                                   for group in ('random','disagreement')]:
        stats,decisions = measure(items)
        traces.extend(decisions)
        results[name]=stats
        print(name,stats)
    out.mkdir(exist_ok=True,parents=True)
    save_lines(out/'decisions.jsonl',traces)
    write_json(out/'summary.json',dict(method=METHOD,policy=sha(Path(__file__).with_name('abstention.py')),
               evaluator=sha(Path(__file__)),dev=sha(V2/REVIEW),review=sha(submission),
               semantic_min=SEMANTIC_MIN,event_min=EVENT_MIN,direct_min=DIRECT_MIN,dev_sweep=sweep,cosine_sweep=cosine_sweep,results=results))


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--review',type=Path,default=SUBMISSION)
    parser.add_argument('--output',type=Path)
    args = parser.parse_args()
    run(args.review,args.output or V3/'reviewed'/sha(args.review)[:16]/'abstention')
