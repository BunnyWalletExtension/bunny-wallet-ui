"""Match a later RSS capture against a preceding market observation, fail closed."""
import argparse
from datetime import timedelta
from pathlib import Path

from benchmark import save_lines
from build import utc
from collect import write_json
from retrieve import load_pilot
from v2_build import articles
from v2_collect import V2, read_pages


def contemporaneous(time,first,last,age=300):
    return last<=time<=first+timedelta(seconds=age)


def attach(root,feeds,out):
    corpus,_,questions,hashes=load_pilot(root)
    first=min(utc(d['observed_at']) for d in corpus.values())
    last=max(utc(d['observed_at']) for d in corpus.values())
    seen_ids=set()
    seen_titles=set()
    for folder in ['feeds','extra']:
        for page,raw in read_pages(root/folder):
            if 'venue' in page:
                continue
            for q in articles(page,raw,utc(page['observed_at'])):
                seen_ids.add(q['_id'])
                seen_titles.add(q['text'].casefold())
    matches=[]
    for page,raw in read_pages(feeds):
        for q in articles(page,raw,utc(page['observed_at'])):
            when=utc(q['published_at'])
            if not contemporaneous(when,first,last) or q['_id'] in seen_ids or q['text'].casefold() in seen_titles:
                continue
            seen_ids.add(q['_id'])
            seen_titles.add(q['text'].casefold())
            q.update(track='preceding_observation',snapshot_id='prior-'+q['_id'],as_of=when.isoformat())
            ids=[key for key,d in corpus.items() if utc(d['open_at'])<=when<utc(d['close_at'])]
            matches.append(dict(query=q,doc_ids=ids,oldest_age_seconds=(when-first).total_seconds()))
    out.mkdir(exist_ok=True)
    save_lines(out/'aligned.jsonl',matches)
    write_json(out/'summary.json',dict(inputs=hashes,first=first.isoformat(),last=last.isoformat(),
        max_age_seconds=300,eligible=[dict(id=r['query']['_id'],topic=r['query']['topic'],
            time=r['query']['published_at'],source=r['query']['publisher'],markets=len(r['doc_ids'])) for r in matches],
        caveat='Publisher timestamps are unverified. Market state observed before publication, not continuously monitored.'))
    print('Time-aligned candidates',len(matches))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=V2)
    parser.add_argument('--feeds',type=Path)
    parser.add_argument('--output',type=Path)
    args=parser.parse_args()
    attach(args.root,args.feeds or args.root/'next-feeds',args.output or args.root/'time-aligned')
