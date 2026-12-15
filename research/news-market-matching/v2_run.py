"""Offline bulk retrieval. Throughput mode, never presented as single-query latency."""
import argparse
from collections import Counter
from pathlib import Path
from benchmark import save_lines

import numpy as np

from checkpoints import MODELS, DEFAULT_CHECKPOINTS, check_weights
from collect import digest, write_json
from retrieve import (BM25, METHODS, BRANCH_DEPTH, RESULTS, RRF_K, document_text, keyword,
                      load_pilot, tokens, rrf)
from v2_collect import V2
from verify_run import verify


def matrix(root,code,texts,device,batch_size):
    import torch
    from sentence_transformers import SentenceTransformer
    from vectors import validate
    repo,rev,width,norm=MODELS[code]
    source=DEFAULT_CHECKPOINTS/rev
    check_weights(code,source)
    half=device=='mps'
    cache=root/'vectors'/f'{code}-{rev}-{device}-{batch_size}-128'
    cache.mkdir(parents=True,exist_ok=True)
    model=None
    blocks=[]
    for i in range(0,len(texts),batch_size*16):
        batch=texts[i:i+batch_size*16]
        key=digest('\n'.join(batch).encode())
        path=cache/(key+'.npy')
        if path.exists():
            block=np.load(path,allow_pickle=False)
        else:
            if model is None:
                torch.set_num_threads(4)
                model=SentenceTransformer(str(source),device=device,local_files_only=True,trust_remote_code=False,
                    model_kwargs={'dtype':torch.float16 if half else torch.float32})
                model.max_seq_length=128
                model.eval()
            block=model.encode(batch,batch_size=batch_size,show_progress_bar=False,
                               convert_to_numpy=True).astype('float32')
            if norm:
                block/=np.linalg.norm(block,axis=1,keepdims=True)
            validate(block,len(batch),width,norm)
            tmp=path.with_suffix('.tmp.npy')
            np.save(tmp,block)
            tmp.replace(path)
        validate(block,len(batch),width,norm)
        blocks.append(block)
        print(code,i+len(block),'/',len(texts),flush=True)
    return np.vstack(blocks)


def bulk(root,device,batch_size):
    c,s,q,hashes=load_pilot(root)
    keys=list(c)
    texts=[document_text(c[k]) for k in keys]+[a['text'] for a in q]
    if len(s)!=1 or next(iter(s.values()))!=keys:
        raise ValueError('Expected one shared snapshot')
    out=root/'run'
    out.mkdir(exist_ok=True)
    if (out/'manifest.json').exists():
        raise ValueError('Completed run already exists')
    stats={}
    def save(method,rows):
        # No per-request timing in batch mode.
        save_lines(out/(method+'.jsonl'),(
            dict(query_id=a['_id'],track=a['track'],snapshot_id=a['snapshot_id'],as_of=a['as_of'],
                 candidates=len(keys),elapsed_ms=None,results=[
                     dict(hit,rank=i,ticker=c[hit['doc_id']]['ticker'])
                     for i,hit in enumerate(rows[a['_id']][:RESULTS],1)]) for a in q
        ))
        stats[method]=digest((out/(method+'.jsonl')).read_bytes())
    counts={key:Counter(tokens(document_text(c[key]))) for key in keys}
    index=BM25(keys,counts)
    lexical={a['_id']:index.search(a['text']) for a in q}
    save('B',lexical)
    print('BM25 done',flush=True)
    for code in ('G','R','M'):
        vectors=matrix(root,code,texts,device,batch_size)
        dense={}
        for i in range(0,len(q),64):
            scores=vectors[len(keys)+i:len(keys)+i+64]@vectors[:len(keys)].T
            for a,row in zip(q[i:i+64],scores):
                order=np.argsort(-row,kind='stable')[:BRANCH_DEPTH]
                dense[a['_id']]=[dict(doc_id=keys[j],score=float(row[j])) for j in order]
        save(code,dense)
        save('B'+code,{key:rrf(lexical[key],hits) for key,hits in dense.items()})
    words={}
    for i in range(0,len(q),120):
        words.update({k:v['results'] for k,v in keyword(c,s,q[i:i+120]).items()})
        print('K',len(words),flush=True)
    save('K',words)
    write_json(out/'manifest.json',dict(dataset=hashes,methods=list(METHODS),limit=RESULTS,rrf=dict(k=RRF_K,depth=BRANCH_DEPTH),
          ranking_sha256=stats,device=device,batch_size=batch_size,models=MODELS,max_length=128,
          dtype='float16' if device=='mps' else 'float32',timing='unmeasured (batch mode)',
          code={name:digest(Path(__file__).with_name(name).read_bytes()) for name in
                ('v2_run.py','retrieve.py','keyword.mjs','checkpoints.py')}))
    verify(out,root)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,default=V2)
    parser.add_argument('--device',choices=['cpu','mps'],default='mps')
    parser.add_argument('--batch-size',type=int,default=64)
    args=parser.parse_args()
    bulk(args.root,args.device,args.batch_size)
