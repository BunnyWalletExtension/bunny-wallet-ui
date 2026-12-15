"""Audit the blind split and replay V2 probes separately from the held-out news."""
import argparse
from pathlib import Path

from collect import write_json
from entity_rank import Engine
from retrieve import document_text, load, load_pilot, read_jsonl
from stage4 import dense_hits, granite
from v2_controls import CASES
from v3_holdout import METHODS, REVIEW, V2, V3, check_lock, duplicate, rank, sha, signature
from verify_run import require
from build import utc


def audit(root):
    lock = check_lock(root)
    folder = root/'review'
    meta = load(folder/'manifest.json')
    require(sha(root/'lock.json')==meta['lock'] and sha(V2/REVIEW)==meta['development'],'Split changed')
    for name,value in {**meta['checksums'],'blind.html':meta['blind']}.items():
        require(sha(folder/name)==value,'Changed '+name)
    old,_,dev,_ = load_pilot(V2)
    records = load(V2/REVIEW)['records']
    blocked = {old[k]['event_ticker'] for r in records.values() if r.get('complete') and r['scope']=='pool'
               for k,g in r['grades'].items() if g>0}
    docs = {r['_id']:r for r in read_jsonl(folder/'corpus.jsonl')}
    at = utc(meta['as_of'])
    require(all(utc(d['open_at'])<=utc(d['observed_at'])<=at<utc(d['close_at'])
                for d in docs.values()),'Market outside observation interval')
    questions = read_jsonl(folder/'pool.jsonl')
    ranks = load(folder/'ranks.json')
    groups = load(folder/'strata.json')
    seen = {r['_id']:signature(r) for r in dev}
    require(len(questions)==len(ranks) and ranks.keys()==groups.keys(),'Split mismatch')
    for q in questions:
        k = q['_id']
        require(utc(meta['cutoff'])<utc(q['published_at'])<=utc(q['observed_at'])<=at,'Time overlap')
        require(k not in seen and not any(duplicate(signature(q),s) for s in seen.values()),'Headline leak')
        seen[k] = signature(q)
        require(not q['clues'] and not q['flags'],'Unexpected hints')
        expected = {d for hits in ranks[k].values() for d in hits[:lock['depth']]}
        require(expected==set(q['pool']) and expected<=docs.keys(),'Incomplete judgment pool')
        require(not any(docs[d]['event_ticker'] in blocked for hits in ranks[k].values()
                        for d in hits[:3]),'Known development event in top 3')
        if groups[k]=='disagreement':
            require(ranks[k]['BG'][:3]!=ranks[k]['weighted_only'][:3],'Wrong stratum')
    return docs


def replay(root):
    docs = audit(root)
    events = {d['event_ticker'] for d in docs.values()}
    engine = Engine(docs)
    source = load(V2/'run/manifest.json')
    # Reuse identical 1024-document vector blocks. Keep probes out of the news pool.
    catalog = granite(root,[document_text(docs[k]) for k in engine.ids],source)
    queries = granite(root,[case[2] for case in CASES],source)
    checks = []
    for (topic,targets,text),dense in zip(CASES,dense_hits(engine.ids,catalog,queries),strict=True):
        allowed = set(targets.split()) & events
        positions = {}
        if allowed:
            for name,keys in rank(engine,text,dense).items():
                order = list(dict.fromkeys(docs[d]['event_ticker'] for d in keys))
                positions[name] = next((i for i,e in enumerate(order,1) if e in allowed),None)
        checks.append(dict(topic=topic,text=text,available=sorted(allowed),rank=positions))
    valid = [row for row in checks if row['available']]
    report = dict(available=len(valid),skipped=len(checks)-len(valid),
                  event_hit3={m:sum((r['rank'][m] or 100)<=3 for r in valid) for m in METHODS})
    print(report)
    write_json(root/'controls.json',dict(**report,checks=checks))


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=V3)
    replay(parser.parse_args().root)
