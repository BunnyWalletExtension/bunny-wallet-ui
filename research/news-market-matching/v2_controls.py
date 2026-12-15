"""Small, authored event-finding checks. Targets reference this frozen snapshot only."""
from collections import Counter
import argparse
import csv
from pathlib import Path

from collect import write_json
from retrieve import BM25, BRANCH_DEPTH, METHODS, document_text, keyword, load_pilot, rrf, tokens
from v2_collect import V2

# Primary topic, acceptable venue-event IDs, English paraphrase. No news labels.
CASES=[
 ('Politics','P:30829','Who will represent the Democrats in the 2028 US race for the White House?'),
 ('Politics','K:KXONIONACT-30JAN01','Could legislators overturn the ban on onion futures?'),
 ('Geopolitics','P:34044','Will Beijing launch an invasion of Taiwan by the end of 2026?'),
 ('Geopolitics','P:455875','Will shipping through the Strait of Hormuz recover to normal levels by December 31?'),
 ('Economy','P:770451 K:KXFEDDECISION-27JAN','How will the Federal Reserve change interest rates at its January 2027 meeting?'),
 ('Economy','P:48802','Will the US economy enter a recession before 2027?'),
 ('Finance','P:447964','Is eBay going to be bought by GameStop?'),
 ('Finance','P:1040303','Could Anthropic file for bankruptcy and announce it?'),
 ('Crypto','P:153719','Will bitcoins belonging to Satoshi Nakamoto move to another address?'),
 ('Crypto','P:36173','When will BTC reach a price of $150,000?'),
 ('Sports','P:659671','Which club will lift the Champions League trophy in 2027?'),
 ('Sports','P:478277 K:KXNBA-27','Which team will win the 2027 NBA Finals?'),
 ('Esports','P:514523','Can ZywOo get to 36 HLTV most valuable player awards before 2027?'),
 ('Esports','P:1557020','Who takes the Dota series between Legends Gaming and PuckChamp?'),
 ('Technology','P:1103960','Will Indiana put a temporary ban on new data centers?'),
 ('Technology','P:556382','Which lab will lead the AI model rankings when 2026 ends?'),
 ('Entertainment','P:759150','Who will take home the 2027 Academy Award for best picture?'),
 ('Entertainment','P:1285841','How much money will Avengers Doomsday bring in on its first weekend?'),
 ('Weather','K:KXHIGHNY-26DEC14','What will the high be in New York City on December 14, 2026?'),
 ('Weather','P:1553132','How hot will Tokyo get on December 15?'),
 ('Science','P:149793','When will the Doge-1 mission to the Moon lift off?'),
 ('Science','P:90177','Will the United States formally acknowledge the existence of aliens?'),
 ('Culture','P:1353351','When will online play for GTA VI be released?'),
 ('Culture','P:1418268','What sales figures will be reported for GTA VI by year-end 2026?')
]


def run(root,device,batch_size):
    from v2_run import matrix
    import numpy as np
    corpus,snapshots,news,_=load_pilot(root)
    ids=list(corpus)
    events={k:d['event_ticker'] for k,d in corpus.items()}
    q=[dict(_id=str(i),text=text,topic=topic,snapshot_id='reread') for i,(topic,_,text) in enumerate(CASES)]
    for _,targets,_ in CASES:
        if not set(targets.split())<=set(events.values()):
            raise ValueError('Missing control '+targets)
    index=BM25(ids,{k:Counter(tokens(document_text(d))) for k,d in corpus.items()})
    ranks={'B':[index.search(a['text']) for a in q]}
    words=keyword(corpus,snapshots,q)
    ranks['K']=[words[a['_id']]['results'] for a in q]
    for code in 'GRM':
        texts=[document_text(corpus[k]) for k in ids]+[a['text'] for a in news]
        catalog=matrix(root,code,texts,device,batch_size)[:len(ids)]
        probes=matrix(root,code,[a['text'] for a in q],device,batch_size)
        ranks[code]=[[dict(doc_id=ids[j],score=float(row[j])) for j in np.argsort(-row,kind='stable')[:BRANCH_DEPTH]]
                     for row in probes@catalog.T]
        ranks['B'+code]=[rrf(l,d) for l,d in zip(ranks['B'],ranks[code])]
    summary=[]
    for i,(topic,targets,text) in enumerate(CASES):
        result=dict(topic=topic,targets=targets,text=text)
        for method in METHODS:
            ordered=list(dict.fromkeys(events[h['doc_id']] for h in ranks[method][i][:30]))
            result[method]=next((j for j,key in enumerate(ordered,1) if key in targets.split()),None)
        summary.append(result)
    out=root/'controls'
    out.mkdir(exist_ok=True)
    write_json(out/'event-ranks.json',summary)
    with (out/'event-hit3.csv').open('w',newline='') as file:
        writer=csv.writer(file)
        writer.writerow(['topic','n',*METHODS])
        for topic in ['All',*dict.fromkeys(r['topic'] for r in summary)]:
            rows=[r for r in summary if topic in ('All',r['topic'])]
            writer.writerow([topic,len(rows),*[sum(0<(r[k] or 0)<=3 for r in rows) for k in METHODS]])


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=V2)
    parser.add_argument('--device',default='mps')
    parser.add_argument('--batch-size',type=int,default=64)
    args=parser.parse_args()
    run(args.root,args.device,args.batch_size)
