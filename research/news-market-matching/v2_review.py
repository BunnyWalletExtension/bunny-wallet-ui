"""Build an offline review queue; evaluate only explicit judgments."""
import argparse
import base64
from collections import Counter, defaultdict
import gzip
import json
import math
from pathlib import Path
import random
import re
from statistics import mean

from benchmark import save_csv, save_lines, status_for
from collect import digest, write_json
from evaluate import score
from retrieve import METHODS, load, load_pilot, read_jsonl, tokens
from v2_build import TOPICS
from v2_collect import V2
from verify_run import require, verify

STOP=set('will what when where over than about after before which should this year with that from have their into more says first other next been since they above between against price market news live update could would here these biggest report latest time during under again today last most tomorrow world just your down three million start today high best game'.split())
SEED=20261214


def terms(text):
    return {word for word in tokens(text) if (len(word)>=4 or word in ('nba','nfl','btc','eth','fed','gdp','cpi','gta','ufc','mlb','nhl','cs2')) and word not in STOP and word.isalpha()}


def boost(hits,query,corpus):
    # Only using a topic available from the source feed. No qrels or inferred future outcomes.
    def weight(pair):
        i,key=pair
        doc=corpus[key]
        bonus=1 if doc['topic']==query['topic'] else .5 if query['topic'] in doc['secondary'] else 0
        return (i+4)/(1+.40*bonus)
    return [key for _,key in sorted(enumerate(hits),key=weight)]


def rankings(root,c,questions):
    byid={q['_id']:q for q in questions}
    for method in METHODS:
        rows=read_jsonl(root/'run'/(method+'.jsonl'))
        for row in rows:
            key=row['query_id']
            hits=[d['doc_id'] for d in row['results']]
            yield key,method,hits
            yield key,method+'+topic',boost(hits,byid[key],c)


def conflict(q,doc):
    news=q['text'].lower()
    contract=(doc['event']+' '+doc['title']).lower()
    organizations=r'\b(?:united nations|un|nato|european union|eu)\b'
    names={'united nations':'un','european union':'eu'}
    groups=[{names.get(x,x) for x in re.findall(organizations,body)} for body in (news,contract)]
    if all(groups) and groups[0].isdisjoint(groups[1]):
        return 'Khác tổ chức'
    topics={q['topic'],*q['secondary']}
    dtopics={doc['topic'],*doc['secondary']}
    if topics.isdisjoint(dtopics) and not ({q['topic'],doc['topic']}=={'Geopolitics','Politics'}):
        return 'Khác chủ đề'
    for pattern,message in [(r'\bbank of (\w+)','Khác ngân hàng'),
                            (r'\b(?:grand theft auto|gta)\s*([ivx]+)\b','Khác phiên bản'),
                            (r'\b(20\d\d)\b','Khác năm'),
                            (r'\b(\d+(?:\.\d+)?)\s*(?:bps\b|basis points?\b)','Khác số điểm cơ bản'),
                            (r'\b(\d+(?:\.\d+)?)\s*%','Khác tỷ lệ')]:
        left,right=set(re.findall(pattern,news)),set(re.findall(pattern,contract))
        if left and right and left.isdisjoint(right):
            return message
    return None


def hints(q,methods,c,words,freq):
    qwords=terms(q['text'])
    votes=Counter(c[h]['event_ticker'] for method,hits in methods.items() if '+' not in method for h in hits[:1])
    pool=set(h for hits in methods.values() for h in hits[:10])
    order={}
    clues={}
    flags={}
    for h in sorted(pool):
        common=sorted(qwords&words[h],key=lambda t:(freq[t],t))
        event=c[h]['event_ticker']
        merit=sum(math.log((len(c)+1)/(1+freq[t])) for t in common)
        order[h]=merit+votes[event]*.45
        if common and (len(common)>1 or (freq[common[0]]<120 and votes[event]>=2)):
            warning=conflict(q,c[h])
            if warning:
                flags[h]=warning
            else:
                clues[h]=common[:5]
    ordered=sorted(order,key=lambda k:(-order[k],k))
    # One suggestion per event; grade 2 always requires manual confirmation.
    chosen={}
    seen=set()
    for h in ordered:
        eid=c[h]['event_ticker']
        if h in clues and eid not in seen and len(chosen)<4:
            chosen[h]=clues[h]
            seen.add(eid)
    return dict(pool=ordered,clues=chosen,flags=flags,disagreement=len(votes),strength=max(order.values(),default=0))


def queue(questions):
    rng=random.Random(SEED)
    buckets=[]
    for topic in TOPICS:
        rows=[q for q in questions if q['topic']==topic]
        rng.shuffle(rows)
        group=[]
        for name,num,sort in [('Ưu tiên kiểm tra',10,lambda q:-q['strength']),
                              ('Xếp hạng khác nhau',5,lambda q:-q['disagreement']),
                              ('Ngẫu nhiên',5,lambda q:0)]:
            chosen=sorted(rows,key=sort)[:num]
            for q in chosen:
                q['selection']=name
                rows.remove(q)
                group.append(q['_id'])
        buckets.append(group)
    return [key for line in zip(*buckets) for key in line]


def prepare(root):
    verify(root/'run',root)
    c,s,questions,hashes=load_pilot(root)
    ranks=defaultdict(dict)
    for key,method,hits in rankings(root,c,questions):
        ranks[key][method]=hits
    words={k:terms(d['title']+' '+d['event']) for k,d in c.items()}
    freq=Counter(t for v in words.values() for t in v)
    for q in questions:
        q.update(hints(q,ranks[q['_id']],c,words,freq))
    priority=queue(questions)
    version=digest(json.dumps([hashes,questions,priority],sort_keys=True).encode())
    out=root/'review'
    out.mkdir(exist_ok=True)
    save_lines(out/'pool.jsonl',questions)
    write_json(out/'manifest.json',dict(version=version,queue=priority,seed=SEED,
        pairs=sum(len(q['pool']) for q in questions),suggested=sum(len(q['clues']) for q in questions),
        pool_hash=digest((out/'pool.jsonl').read_bytes()),dataset=hashes,
        rankings=load(root/'run'/'manifest.json')['ranking_sha256']))
    docs={key:[d[k] for k in ('title','event','topic','close_at','rules_primary','event_ticker')] for key,d in c.items()}
    payload=dict(version=version,questions=questions,priority=priority,docs=docs,topics=TOPICS)
    raw=json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode()
    data=base64.b64encode(gzip.compress(raw,compresslevel=5,mtime=0)).decode()
    page=Path(__file__).with_name('v2_review.html').read_text()
    (out/'assisted.html').write_text(page.replace('__ARCHIVE__',data))
    print(len(priority),'priority',len(questions),'total',out/'assisted.html')


def validate(q,record,docs):
    if record.get('complete') is not True:
        return None
    scope=record.get('scope')
    require(scope in ('pool','unknown','snapshot'),'Invalid scope')
    if scope=='unknown':
        return None
    grades=record['grades']
    require(isinstance(grades,dict) and grades.keys()<=docs.keys(),'Unknown market')
    require(all(type(v) is int and v in (0,1,2) for v in grades.values()),'Invalid grade')
    if not any(grades.values()):
        require(scope=='snapshot' and record.get('confirmedEmpty') is True,'Unverified negative')
        return dict.fromkeys(docs,0)
    require(scope=='pool','Positive is only reviewed on the pool')
    quote=record.get('evidence','').strip()
    require(bool(quote) and quote in q['text'],'Missing evidence')
    return {**dict.fromkeys(q['pool'],0),**grades}


def assess(root,path):
    verify(root/'run',root)
    c,s,questions,hashes=load_pilot(root)
    out=root/'review'
    meta=load(out/'manifest.json')
    export=load(path)
    require(meta['dataset']==hashes and meta['rankings']==load(root/'run'/'manifest.json')['ranking_sha256'],'Stale pool')
    require(digest((out/'pool.jsonl').read_bytes())==meta['pool_hash'],'Edited pool')
    require(export['version']==meta['version'] and export['mode']=='v2-assisted','Wrong review version')
    queries={q['_id']:q for q in read_jsonl(out/'pool.jsonl')}
    require(export['records'].keys()<=queries.keys(),'Unknown query')
    results={}
    statuses=Counter()
    for key,r in export['records'].items():
        if r.get('complete') is True:
            g=validate(queries[key],r,c)
            statuses[status_for(g)]+=1
            if g is not None:
                results[key]=g
    require(results,'No scorable labels')
    target=root/'reviewed'/digest(path.read_bytes())[:16]
    target.mkdir(parents=True,exist_ok=True)
    write_json(target/'submitted.json',export)
    events={k:d['event_ticker'] for k,d in c.items()}
    metrics=defaultdict(list)
    details=[]
    for key,method,hits in rankings(root,c,questions):
        if key not in results:
            continue
        grades=results[key]
        status=status_for(grades)
        values=score(hits,grades,status,events,exhaustive=status=='no_match')
        # A known hit is valid. A miss across unjudged events must stay unknown.
        distinct=list(dict.fromkeys(events[k] for k in hits))[:3]
        if values.get('event_hit3')==0 and any(k not in grades and events[k] in distinct for k in hits):
            values.pop('event_hit3')
        topic=queries[key]['topic']
        for name in ('All',topic):
            metrics[name,method].append(values)
        details.append(dict(query=key,topic=topic,method=method,status=status,metrics=values))
    flat=[]
    for (topic,method),rows in metrics.items():
        item=dict(topic=topic,method=method,scored_news=len(rows))
        for metric in ('ndcg3','ndcg10','event_hit3','hit3','direct_ndcg3'):
            vals=[r[metric] for r in rows if r.get(metric) is not None]
            item[metric]=mean(vals) if vals else None
            item[metric+'_n']=len(vals)
        flat.append(item)
    save_csv(target/'scores.csv',flat)
    save_lines(target/'per-query.jsonl',details)
    write_json(target/'counts.json',dict(statuses=statuses,unreviewed=len(questions)-sum(statuses.values())))
    with (target/'qrels.tsv').open('w') as out:
        out.write('query-id\tcorpus-id\tscore\n')
        for key,g in results.items():
            for doc,v in g.items():
                out.write(f'{key}\t{doc}\t{v}\n')
    print(target,statuses)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=V2)
    parser.add_argument('--review',type=Path)
    args=parser.parse_args()
    if args.review:
        assess(args.root,args.review)
    else:
        prepare(args.root)
