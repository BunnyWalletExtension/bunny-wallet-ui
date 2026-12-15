"""Freeze a later reread sample and compare locked BG vs weighted_only without review hints."""
import argparse
import base64
from collections import Counter
import gzip
import json
from pathlib import Path
import random
import re
from statistics import mean

from benchmark import save_lines, status_for
from build import utc
from collect import digest, write_json
from entity_rank import Engine
from evaluate import ndcg
from retrieve import document_text, load, load_pilot, read_jsonl, rrf
from stage4 import OUT, SOURCES, dense_hits, granite
from stage4_eval import REVIEW, compare
from v2_build import TOPICS, articles, balance, market_rows, refine_market
from v2_collect import V2, read_pages
from v2_review import terms, validate
from verify_run import require

V3 = V2.parent/'benchmark-v3'
METHODS = ['BG', 'weighted_only']


def sha(path):
    return digest(path.read_bytes())


def freeze(root):
    root.mkdir(parents=True,exist_ok=False)
    source = OUT/'manifest.json'
    write_json(root/'lock.json',dict(methods=METHODS,reference=sha(source),scripts=load(source)['scripts'],
                                     seed=20261215,depth=10,per_topic=10))


def check_lock(root):
    lock = load(root/'lock.json')
    require(lock['methods']==METHODS and lock['reference']==sha(OUT/'manifest.json'), 'Wrong baseline')
    require(lock['scripts']==load(OUT/'manifest.json')['scripts'] ==
            {name:sha(Path(__file__).with_name(name)) for name in SOURCES}, 'Ranking code changed')
    return lock


def signature(q):
    return re.sub('[^a-z0-9]','',q['text'].lower()), terms(q['text'])


def duplicate(a,b):
    x,y = a[1],b[1]
    return a[0]==b[0] or (len(x & y)>=3 and len(x & y) >= .65*len(x | y))


def candidates(root,old):
    folders = ['capture','feeds','extra']
    at = max(utc(p['observed_at']) for f in folders for p in load(root/f/'index.json')['pages'])
    cutoff = utc(load(V2/'next-feeds/index.json')['finished_at'])
    require(at>cutoff, 'Overlapping time periods')
    docs, news = {}, {}
    for folder in folders:
        for page,raw in read_pages(root/folder):
            require(cutoff<utc(page['observed_at'])<=at,'Stale capture')
            if page.get('venue'):
                for d in market_rows(page,json.loads(raw),at):
                    docs[d['_id']] = d
            else:
                for q in articles(page,raw,at):
                    if utc(q['published_at'])>cutoff and q['_id'] not in old:
                        news.setdefault(q['_id'],q)
    corpus = balance(list(docs.values()),lambda d:d['event_ticker'],20000,
                     lambda d:(-d['volume'],d['_id']))
    for d in corpus:
        refine_market(d)
    require({d['venue'] for d in corpus}=={'Kalshi','Polymarket'},'Missing venue')
    seen = list(map(signature,old.values()))
    questions = []
    for q in sorted(news.values(),key=lambda q:q['_id']):
        key = signature(q)
        if not any(duplicate(key,prev) for prev in seen):
            seen.append(key)
            questions.append(q)
    require(questions,'No new headlines')
    return {d['_id']:d for d in sorted(corpus,key=lambda d:d['_id'])},questions,dict(
        cutoff=cutoff.isoformat(),as_of=at.isoformat(),fresh=len(news),deduplicated=len(questions),
        inputs={f:sha(root/f/'index.json') for f in folders},venues=Counter(d['venue'] for d in corpus))


def rank(engine,text,hits):
    from entity_signals import extract
    original,weighted = engine.lexical(text,extract(text))
    return {name:[h['doc_id'] for h in rrf(branch,hits)]
            for name,branch in zip(METHODS,(original,weighted),strict=True)}


def select(questions,ranks,docs,blocked,lock):
    rng = random.Random(lock['seed'])
    # Exclude previously judged events surfaced in either top three. Take random rows first.
    possible = []
    for q in questions:
        methods = ranks[q['_id']]
        events = {docs[k]['event_ticker'] for hits in methods.values() for k in hits[:3]}
        if not events & blocked:
            possible.append(q)
    chosen, groups = [], {}
    for topic in TOPICS:
        rows = [q for q in possible if q['topic']==topic]
        rng.shuffle(rows)
        random_set = rows[:lock['per_topic']//2]
        different = [q for q in rows[len(random_set):]
                     if ranks[q['_id']]['BG'][:3]!=ranks[q['_id']]['weighted_only'][:3]]
        for label,subset in [('random',random_set),('disagreement',different[:lock['per_topic']//2])]:
            for q in subset:
                groups[q['_id']] = label
                pool = sorted({d for hits in ranks[q['_id']].values() for d in hits[:lock['depth']]})
                rng.shuffle(pool)
                chosen.append(dict(q,pool=pool,clues={},flags={}))
    rng.shuffle(chosen)
    require(chosen,'No eligible questions')
    return chosen,groups,len(possible)


def render(folder,questions,docs,version):
    fields = ('title','event','topic','close_at','rules_primary','event_ticker')
    payload = dict(version=version,questions=questions,priority=[q['_id'] for q in questions],
                   docs={k:[d[f] for f in fields] for k,d in docs.items()},topics=TOPICS,blind=True)
    raw = json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode()
    data = base64.b64encode(gzip.compress(raw,compresslevel=5,mtime=0)).decode()
    page = Path(__file__).with_name('v2_review.html').read_text()
    (folder/'blind.html').write_text(page.replace('__ARCHIVE__',data))


def prepare(root):
    lock = check_lock(root)
    out = root/'review'
    require(not out.exists(),'Review exists, use a fresh root')
    previous,_,dev,_ = load_pilot(V2)
    records = load(V2/REVIEW)['records']
    blocked = {previous[k]['event_ticker'] for r in records.values() if r.get('complete') and r['scope']=='pool'
               for k,g in r['grades'].items() if g>0}
    docs,questions,info = candidates(root,{q['_id']:q for q in dev})
    print(info,flush=True)
    engine = Engine(docs)
    texts = [document_text(d) for d in docs.values()]+[q['text'] for q in questions]
    vectors = granite(root,texts,load(V2/'run/manifest.json'))
    ranks = {}
    for q,hits in zip(questions,dense_hits(engine.ids,vectors[:len(docs)],vectors[len(docs):]),strict=True):
        ranks[q['_id']] = rank(engine,q['text'],hits)
    pool,groups,n = select(questions,ranks,docs,blocked,lock)
    out.mkdir()
    save_lines(out/'corpus.jsonl',docs.values())
    save_lines(out/'pool.jsonl',pool)
    write_json(out/'ranks.json',{k:ranks[k] for k in groups})
    write_json(out/'strata.json',groups)
    files = {f:sha(out/f) for f in ('corpus.jsonl','pool.jsonl','ranks.json','strata.json')}
    version = digest(json.dumps([files,lock],sort_keys=True).encode())
    render(out,pool,docs,version)
    meta = dict(**info,eligible=n,version=version,checksums=files,lock=sha(root/'lock.json'),
                development=sha(V2/REVIEW),blocked_events=len(blocked),topics=Counter(q['topic'] for q in pool),
                strata=Counter(groups.values()),pairs=sum(len(q['pool']) for q in pool),
                builder=sha(Path(__file__)),blind=sha(out/'blind.html'))
    write_json(out/'manifest.json',meta)
    print('Selected',len(pool),meta['strata'],meta['topics'],meta['pairs'])


def assess(root,path):
    folder = root/'review'
    meta = load(folder/'manifest.json')
    check_lock(root)
    require(sha(root/'lock.json')==meta['lock'],'Changed lock')
    for name,value in meta['checksums'].items():
        require(sha(folder/name)==value,'Changed '+name)
    data = load(path)
    require(data['mode']=='v3-blind' and data['version']==meta['version'],'Wrong review')
    questions = {q['_id']:q for q in read_jsonl(folder/'pool.jsonl')}
    docs = {d['_id']:d for d in read_jsonl(folder/'corpus.jsonl')}
    require(data['records'].keys()<=questions.keys(),'Unknown query')
    groups,ranks = load(folder/'strata.json'),load(folder/'ranks.json')
    summary = dict(review=sha(path),version=meta['version'],strata={})
    for group in ('random','disagreement'):
        keys = [k for k,g in groups.items() if g==group]
        results = {m:[] for m in METHODS}
        hits = Counter()
        statuses = Counter()
        for k in keys:
            record = data['records'].get(k,{})
            require(not record.get('usedHints'),'Unexpected hints')
            if record.get('complete') is not True:
                statuses['pending']+=1
                continue
            grades = validate(questions[k],record,docs)
            status = status_for(grades)
            statuses[status]+=1
            if status not in ('direct','related_only'):
                continue
            for m in METHODS:
                top = ranks[k][m][:3]
                require(set(top)<=grades.keys(),'Unjudged hits')
                results[m].append(ndcg(top,grades,3))
                hits[m]+=int(any(grades[d]==2 for d in top))
        stats = dict(n=len(keys),statuses=statuses,scored=len(results['BG']),direct=statuses['direct'])
        if results['BG']:
            stats.update(ndcg3={m:mean(v) for m,v in results.items()},hit3=hits,
                         paired=compare(results['weighted_only'],results['BG']))
        summary['strata'][group] = stats
    target = root/'reviewed'/sha(path)[:16]
    target.mkdir(parents=True,exist_ok=True)
    write_json(target/'summary.json',summary)
    print(json.dumps(summary,indent=2))
    return summary


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=V3)
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--freeze',action='store_true')
    action.add_argument('--review',type=Path)
    args = parser.parse_args()
    if args.freeze:
        freeze(args.root)
    elif args.review:
        assess(args.root,args.review)
    else:
        prepare(args.root)
