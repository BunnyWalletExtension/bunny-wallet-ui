"""Summarize coverage and ranking movements without pretending to know news relevance."""
import argparse
from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean
from benchmark import save_csv
from build import utc
from collect import write_json
from retrieve import METHODS, load_pilot, read_jsonl
from v2_build import TOPICS
from v2_collect import V2
from v2_review import boost


def report(root):
    docs,_,news,_=load_pilot(root)
    queries={q['_id']:q for q in news}
    pool=read_jsonl(root/'review'/'pool.jsonl')
    summary=[]
    for topic in TOPICS:
        questions=[q for q in pool if q['topic']==topic]
        rows=[d for d in docs.values() if d['topic']==topic]
        counts=Counter(d['venue'] for d in rows)
        summary.append(dict(topic=topic,news=len(questions),publishers=len({q['publisher'] for q in questions}),
            markets=len(rows),kalshi=counts['Kalshi'],polymarket=counts['Polymarket'],
            events=len({d['event_ticker'] for d in rows}),priority=sum('selection' in q for q in questions),
            hints=sum(bool(q['clues']) for q in questions),
            flagged=sum(bool(q['flags']) for q in questions),pairs=sum(len(q['pool']) for q in questions)))
    save_csv(root/'coverage.csv',summary)
    out=[]
    for method in METHODS:
        by_topic=defaultdict(list)
        for row in read_jsonl(root/'run'/(method+'.jsonl')):
            q=queries[row['query_id']]
            keys=[r['doc_id'] for r in row['results']]
            adjusted=boost(keys,q,docs)
            def match(hits):
                return any(q['topic']==docs[k]['topic'] for k in hits[:3])
            point=match(keys),match(adjusted),keys[:3]!=adjusted[:3],not keys
            by_topic[q['topic']].append(point)
            by_topic['All'].append(point)
        for topic,vals in by_topic.items():
            a,b,d,e=zip(*vals)
            out.append(dict(method=method,topic=topic,n=len(vals),same_primary_top3=sum(a),
                boosted_same_primary_top3=sum(b),changed_top3=sum(d),empty=sum(e)))
    save_csv(root/'topic-diagnostics.csv',out)
    write_json(root/'diagnostics.json',dict(priority=sum('selection' in q for q in pool),
        titles=len(news),publishers=len({q['publisher'] for q in news}),
        older_than_30d=sum((utc(q['as_of'])-utc(q['published_at'])).total_seconds()>30*86400 for q in news),
        total_pairs=sum(len(q['pool']) for q in pool),
        priority_pairs=sum(len(q['pool']) for q in pool if 'selection' in q),
        hints=sum(len(q['clues']) for q in pool),with_hints=sum(bool(q['clues']) for q in pool),
        priority_with_hints=sum(bool(q['clues']) and 'selection' in q for q in pool)))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=V2)
    report(parser.parse_args().root)
