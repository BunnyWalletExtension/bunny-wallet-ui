"""Offline, deterministic preparation of the multi-topic reread benchmark."""
import argparse
from collections import Counter, defaultdict
from datetime import timedelta
from email.utils import parsedate_to_datetime
import html
import json
from pathlib import Path
import re
from urllib.parse import urlsplit, urlunsplit
import xml.etree.ElementTree as ET

from benchmark import save_lines
from build import clean, load, utc
from collect import digest, write_json
from v2_collect import V2, read_pages
from v2_feeds import FEEDS

# Ordered rules are used only for topic metadata, never to create gold relevance.
RULES = {
'Esports': ('esports|e-sports|counter.strike|cs2|valorant|league of legends|dota|lck|vct|blast premier','Counter-Strike|Valorant|League of Legends|Dota'),
'Weather': ('weather|temperature|tropical storm|tornado|snow|rainfall|hurricane|heatwave|flood|climate','Temperature|Snow|Rain|Hurricane|Flood|Climate'),
'Science': ('science|nasa|spacex|starship|artemis|earthquake|asteroid|spacecraft|space exploration|mars|moon landing|pandemic|measles','NASA|SpaceX|Earthquake|Health|Space'),
'Crypto': ('cryptocurrency|crypto|bitcoin|btc|ethereum|eth|solana|xrp|stablecoins?|altcoins?|blockchain|defi','Bitcoin|Ethereum|Solana|XRP|Stablecoin|DeFi'),
'Sports': ('sports|nfl|nba|mlb|soccer|tennis|nhl|basketball|football|fifa|world cup|premier league|olympics|ufc|f1','NBA|NFL|MLB|Tennis|Football|Soccer|NHL|UFC|F1'),
'Geopolitics': ('geopolitics|ceasefire|ukraine|nato|gaza|iran|taiwan|middle east|russia|israel|peace deal|sanctions','Ukraine|Iran|Taiwan|NATO|Gaza|Israel|Russia'),
'Economy': ('economics|economy|inflation|federal reserve|fed|cpi|gdp|unemployment|interest rates?|fomc|recession|tariffs?|payrolls','Inflation|CPI|Fed|GDP|Unemployment|Rates|Tariff'),
'Finance': ('finance|financials|stocks?|equities|commodities|nasdaq|ipo|earnings|crude oil|gold|silver|s&p|treasury yield','Stocks|Nasdaq|IPO|Earnings|Oil|Gold|Silver'),
'Entertainment': ('entertainment|movies?|music|awards|oscar|billboard|netflix|grammy|box office|album|film|emmy','Movie|Music|Oscar|Netflix|Grammy|Billboard|Album'),
'Technology': ('tech|technology|llm|artificial intelligence|ai|openai|chatgpt|gpt|apple|google|anthropic|nvidia|iphone|compute','OpenAI|Nvidia|Apple|Google|Anthropic|AI'),
'Politics': ('politics|elections?|senate|president|congress|democrat|republican|governor|mayor|parliament|trump|white house','Election|Senate|Congress|President|Governor|Trump'),
'Culture': ('culture|pop culture|social media|celebrity|youtube|tiktok|mrbeast|tweets?|influencer|instagram|spotify','YouTube|TikTok|Instagram|Celebrity|Spotify')
}
PATTERNS={k:re.compile(r'\b(?:'+v[0]+r')\b',re.I) for k,v in RULES.items()}
TOPICS=list(FEEDS)


def classify(text, tags='', default=None):
    labels=tags.lower().replace('-',' ')
    explicit=[k for k,p in PATTERNS.items() if p.search(labels)]
    inferred=[k for k,p in PATTERNS.items() if p.search(text)]
    primary=default or next(iter(explicit or inferred),None)
    if not primary:
        return None
    names=RULES[primary][1].split('|')
    sub=next((n for n in names if re.search(r'\b'+n, text+' '+labels,re.I)), 'General')
    return dict(topic=primary,subtopic=sub,secondary=[k for k in dict.fromkeys(explicit+inferred) if k!=primary][:3])


def market_rows(page,body,as_of, *, include_unknown=False):
    venue=page['venue']
    kalshi=venue=='Kalshi'
    for event in body['events'] if kalshi else body:
        labels=event.get('category','') if kalshi else ' '.join(t['slug'] for t in event.get('tags',[]))
        if labels=='Science and Technology':
            labels='Technology' if PATTERNS['Technology'].search(event['title']) else 'Science'
        category=classify(event['title'],labels)
        if not category:
            if not include_unknown:
                continue
            category=dict(topic=None,subtopic=None,secondary=[])
        eid=event['event_ticker'] if kalshi else str(event['id'])
        for m in event.get('markets',[]):
            if kalshi:
                if m.get('status')!='active':
                    continue
                start,end=m['open_time'],m['close_time']
                key,title,detail=m['ticker'],m['title'],m.get('yes_sub_title','')
                rules=' '.join(filter(None,[m.get('rules_primary'),m.get('rules_secondary')]))
                volume=m.get('volume_fp')
            else:
                if not (m.get('active') and m.get('acceptingOrders')) or m.get('closed') or m.get('archived'):
                    continue
                start,end=m.get('startDate'),m.get('endDate')
                key,title,detail=str(m['id']),m.get('question'),m.get('groupItemTitle','')
                rules=m.get('description')
                volume=m.get('volume')
            if not (title and rules and start and end and utc(start)<=utc(page['observed_at'])<=as_of<utc(end)):
                continue
            uid=venue[0]+':'+key
            parts=[s for s in (event['title'],detail) if s and s.lower() not in title.lower()]
            yield dict(_id=uid,ticker=uid,event_ticker=venue[0]+':'+eid,venue=venue,
                       title=clean(title),text=clean(' '.join(parts)),event=event['title'],
                       rules_primary=clean(rules),open_at=start,close_at=end,volume=float(volume or 0),
                       observed_at=page['observed_at'],page=page['file'],**category)


def articles(page,raw,as_of):
    if 'dust2.dk' in page['url']:
        return
    for item in ET.fromstring(raw).iter():
        if item.tag.split('}')[-1] not in ('entry','item'):
            continue
        fields={v.tag.split('}')[-1]:v.attrib.get('href') or v.text or '' for v in item}
        title=clean(html.unescape(re.sub('<[^>]+>',' ',fields.get('title',''))))
        link=urlsplit(fields.get('link','').strip())
        pub=fields.get('pubDate') or fields.get('published') or fields.get('date')
        if not pub or len(title)<18 or link.scheme not in ('https','http') or not link.netloc:
            continue
        try:
            at=utc(pub) if re.match('^20[0-9]{2}-',pub) else parsedate_to_datetime(pub)
            if not at.tzinfo or not as_of-timedelta(days=180)<=at<=utc(page['observed_at']):
                continue
        except (TypeError,ValueError):
            continue
        url=urlunsplit((link.scheme,link.netloc,link.path,link.query.split('utm_')[0].rstrip('&'),''))
        key=digest(url.encode())[:16]
        yield dict(_id=key,source_id=key,text=title,url=url,publisher=link.netloc,
                   published_at=at.isoformat(),observed_at=page['observed_at'],page=page['url'],
                   language='en',track='reread',as_of=as_of.isoformat(),snapshot_id='reread',
                   **classify(title,default=page['topic']))


def balance(items, group, n, order):
    buckets=defaultdict(list)
    for row in items:
        buckets[group(row)].append(row)
    ranked=[]
    for key,rows in buckets.items():
        for i,row in enumerate(sorted(rows,key=order)):
            ranked.append((i,order(row),row['_id'],row))
    return [v[-1] for v in sorted(ranked)[:n]]


def refine_market(doc):
    # Refine broad venue labels after drawing the sample, keeping the candidate set fixed.
    text=doc['event'].lower()
    original=doc['topic']
    corrected=None
    if doc['ticker'].startswith(('K:KXCS2GAME-','K:KXVALORANTGAME-','K:KXLOLGAME-')):
        corrected='Esports'
    elif re.search(r'\bnato\b|travel advisory|ceasefire|peace agreement',text):
        corrected='Geopolitics'
    elif original=='Entertainment' and re.search(r'youtube|tiktok|instagram|twitter',text):
        corrected='Culture'
    elif original=='Weather' and re.search(r'earthquake|volcano|measles|virus|pandemic|covid',text):
        corrected='Science'
    elif original=='Weather' and re.search(r'\bipo\b',text):
        corrected='Finance'
    if corrected and corrected!=original:
        doc['topic']=corrected
        doc['secondary']=[original]+[t for t in doc['secondary'] if t!=corrected][:2]
        doc['subtopic']=next((name for name in RULES[corrected][1].split('|')
                              if name.lower() in text),'General')
        if doc['ticker'].startswith('K:KXCS2GAME-'):
            doc['subtopic']='Counter-Strike'
        elif doc['ticker'].startswith('K:KXVALORANTGAME-'):
            doc['subtopic']='Valorant'


def prepare(root):
    inputs=['capture','feeds','extra']
    manifests={name:load(root/name/'index.json') for name in inputs}
    at=max(utc(p['observed_at']) for m in manifests.values() for p in m['pages'])
    docs,news={},{}
    for name in inputs:
        for page,raw in read_pages(root/name):
            if page.get('venue'):
                for d in market_rows(page,json.loads(raw),at):
                    docs[d['_id']]=d
            else:
                for q in articles(page,raw,at):
                    news.setdefault(q['_id'],q)
    # Balance by topic, then diversify by event. Fill remaining places across topics.
    corpus,questions=[],[]
    seen=set()
    for topic in TOPICS:
        selected=balance([d for d in docs.values() if d['topic']==topic],lambda d:d['event_ticker'],
                         1900,lambda d:(-d['volume'],d['_id']))
        corpus.extend(selected)
        rows=[]
        for q in sorted(news.values(),key=lambda q:utc(q['published_at']),reverse=True):
            if q['topic']!=topic:
                continue
            key=re.sub('[^a-z0-9]','',q['text'].lower())
            if key not in seen:
                seen.add(key)
                rows.append(q)
        questions.extend(balance(rows,lambda q:q['publisher'],100,lambda q:-utc(q['published_at']).timestamp()))
        print(topic,len(selected),len(rows),flush=True)
    chosen={d['_id'] for d in corpus}
    remaining=[d for d in docs.values() if d['_id'] not in chosen]
    corpus.extend(balance(remaining,lambda d:d['topic'],max(0,20000-len(corpus)),lambda d:(-d['volume'],d['_id'])))
    if len(questions)<1200:
        ids={q['_id'] for q in questions}
        titles={re.sub('[^a-z0-9]','',q['text'].lower()) for q in questions}
        rest=[]
        for q in news.values():
            key=re.sub('[^a-z0-9]','',q['text'].lower())
            if q['_id'] not in ids and key not in titles:
                titles.add(key)
                rest.append(q)
        questions.extend(balance(rest,lambda q:q['topic'],1200-len(questions),lambda q:-utc(q['published_at']).timestamp()))
    if {d['topic'] for d in corpus}!=set(TOPICS) or {q['topic'] for q in questions}!=set(TOPICS):
        raise ValueError('Missing topics')
    for doc in corpus:
        refine_market(doc)
    data={'corpus.jsonl':corpus,'queries.jsonl':questions,'reread.jsonl':[],
          'snapshots.jsonl':[dict(snapshot_id='reread',doc_ids=[d['_id'] for d in corpus],as_of=at.isoformat())]}
    hashes={}
    for file,rows in data.items():
        save_lines(root/file,rows)
        hashes[file]=digest((root/file).read_bytes())
    write_json(root/'manifest.json',dict(as_of=at.isoformat(),output_sha256=hashes,
        inputs={k:digest((root/k/'index.json').read_bytes()) for k in inputs},
        topics=RULES,markets=Counter(d['topic'] for d in corpus),news=Counter(q['topic'] for q in questions),
        events=len({d['event_ticker'] for d in corpus}),venues=Counter(d['venue'] for d in corpus)))
    print(len(corpus),len(questions),len(docs),len(news))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=V2)
    args=parser.parse_args()
    if (args.root/'run').exists():
        raise SystemExit('Use a fresh directory for a new snapshot.')
    prepare(args.root)
