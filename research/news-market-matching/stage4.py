"""Reproduce the V2 Granite hybrid and run controlled entity-aware variants offline."""
import argparse
import contextlib
import io
import json
from pathlib import Path

import numpy as np

from benchmark import save_lines
from checkpoints import MODELS
from collect import digest, write_json
from entity_rank import Engine, METHODS4, TERM_BOOST, ALIAS_WEIGHT, WEIGHTS
from retrieve import BRANCH_DEPTH, document_text, load, load_pilot, read_jsonl
from v2_collect import V2
from v2_controls import CASES
from v2_run import matrix
from verify_run import require, verify

OUT=V2/'stage4'
SOURCES=('stage4.py','entity_rank.py','entity_signals.py','v2_run.py','v2_controls.py','retrieve.py')


def granite(root,texts,manifest):
    require(manifest['models']['G']==list(MODELS['G']),'Unexpected Granite revision')
    require(manifest['max_length']==128,'Granite token limit mismatch')
    with contextlib.redirect_stdout(io.StringIO()):
        return matrix(root,'G',texts,manifest['device'],manifest['batch_size'])


def dense_hits(ids,catalog,queries):
    for i in range(0,len(queries),64):
        scores=queries[i:i+64]@catalog.T
        for row in scores:
            order=np.argsort(-row,kind='stable')[:BRANCH_DEPTH]
            yield [dict(doc_id=ids[j],score=float(row[j])) for j in order]


def data(root):
    docs,snapshots,queries,hashes=load_pilot(root)
    require(len(snapshots)==1 and list(docs)==next(iter(snapshots.values())), 'Expected V2 snapshot')
    manifest=load(root/'run'/'manifest.json')
    require(manifest['dataset']==hashes,'Dataset mismatch')
    texts=[document_text(d) for d in docs.values()]+[q['text'] for q in queries]
    vectors=granite(root,texts,manifest)
    return Engine(docs),queries,vectors[:len(docs)],vectors[len(docs):],manifest


def baseline(root,method):
    return {row['query_id']:[d['doc_id'] for d in row['results']]
            for row in read_jsonl(root/'run'/(method+'.jsonl'))}


def benchmark(root,out):
    verify(root/'run',root)
    engine,queries,catalog,qvec,source=data(root)
    expected=baseline(root,'BG')
    expected_dense=baseline(root,'G')
    out.mkdir(parents=True,exist_ok=True)
    if (out/'manifest.json').exists():
        raise ValueError('Completed run exists. Use --output for a fresh run.')
    records=[]
    for i,(q,hits) in enumerate(zip(queries,dense_hits(engine.ids,catalog,qvec),strict=True),1):
        key=q['_id']
        require([h['doc_id'] for h in hits[:30]]==expected_dense[key], 'Changed Granite ranks '+key)
        result=engine.rank(q['text'],hits)
        require(result['ranks']['BG']==expected[key], 'Changed baseline '+key)
        require(all(len(r)==len(set(r))==30 for r in result['ranks'].values()),key)
        records.append(dict(query_id=key,text=q['text'],topic=q['topic'],**result))
        if i%200==0:
            print('Verified and ranked',i,flush=True)
    save_lines(out/'rankings.jsonl',records)
    tests=[]
    probes=granite(root,[case[2] for case in CASES],source)
    reference=load(root/'controls'/'event-ranks.json')
    for (topic,targets,text),hits,ref in zip(CASES,dense_hits(engine.ids,catalog,probes),reference,strict=True):
        require((ref['text'],ref['targets'])==(text,targets),'Changed control set')
        trials=engine.rank(text,hits)
        result={}
        for method,keys in trials['ranks'].items():
            events=list(dict.fromkeys(engine.docs[k]['event_ticker'] for k in keys))
            result[method]=next((j for j,eid in enumerate(events,1) if eid in targets.split()),None)
        require(result['BG']==ref['BG'],'Control baseline mismatch')
        tests.append(dict(topic=topic,text=text,targets=targets,rank=result))
    save_lines(out/'controls.jsonl',tests)
    write_json(out/'manifest.json',dict(dataset=source['dataset'],source_run=source['ranking_sha256'],
        methods=METHODS4,weights=WEIGHTS,terms=TERM_BOOST,alias_weight=ALIAS_WEIGHT,
        queries=len(queries),documents=len(catalog),controls=len(tests),granite=MODELS['G'],
        scripts={name:digest(Path(__file__).with_name(name).read_bytes()) for name in SOURCES},
        checksums={name:digest((out/name).read_bytes()) for name in ('rankings.jsonl','controls.jsonl')}))
    print('Wrote',out)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=V2)
    parser.add_argument('--output',type=Path)
    parser.add_argument('--query',help='English title to rank against the frozen V2 catalog')
    parser.add_argument('--method',choices=METHODS4,help='Ranking to explain with --query (default full)')
    args=parser.parse_args()
    if args.method and args.query is None:
        parser.error('--method requires --query')
    if args.query is not None:
        if not args.query.strip():
            parser.error('Empty query')
        engine,_,catalog,_,source=data(args.root)
        vec=granite(args.root,[args.query],source)
        hits=next(dense_hits(engine.ids,catalog,vec))
        result=engine.rank(args.query,hits,args.method or 'full')
        result['method']=args.method or 'full'
        result['baseline']=result.pop('ranks')['BG'][:3]
        print(json.dumps(result,ensure_ascii=False,indent=2))
    else:
        benchmark(args.root,args.output or args.root/'stage4')


if __name__=='__main__':
    main()
