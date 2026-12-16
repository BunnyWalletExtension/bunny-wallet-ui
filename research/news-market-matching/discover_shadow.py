"""Loopback-only Discover shadow ranking on the exact open Kalshi rows supplied by Next."""
import argparse
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import time

import numpy as np

from abstention import decide, inspect_candidates
from build import utc
from checkpoints import DEFAULT_CHECKPOINTS, MODELS, check_weights
from entity_rank import Engine, compare
from entity_signals import extract
from retrieve import document_text, rrf
from stage4 import dense_hits
from verify_run import require

REVISION = MODELS['G'][1]
LIMIT = 2500
MAX_BYTES = 2_000_000


def encoder(device):
    import torch
    from sentence_transformers import SentenceTransformer
    from vectors import validate
    source = DEFAULT_CHECKPOINTS/REVISION
    check_weights('G',source)
    torch.set_num_threads(4)
    if device=='auto':
        device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    model = SentenceTransformer(str(source),device=device,local_files_only=True,trust_remote_code=False,
                                model_kwargs={'dtype':torch.float16 if device=='mps' else torch.float32})
    model.max_seq_length = 128
    model.eval()
    def encode(texts):
        vectors = model.encode(texts,batch_size=64,show_progress_bar=False,convert_to_numpy=True).astype('float32')
        vectors /= np.linalg.norm(vectors,axis=1,keepdims=True)
        validate(vectors,len(texts),MODELS['G'][2],True)
        return vectors
    return encode


def parse(payload,now):
    require(isinstance(payload,dict),'body')
    query = payload.get('text')
    require(isinstance(query,str) and query.strip() and len(query)<=600,'text')
    stamp = payload.get('sentAt')
    require(type(stamp) is int and -2 <= now-stamp/1000 <= 15,'stale request')
    rows = payload.get('markets')
    require(isinstance(rows,list) and len(rows)<=LIMIT,'markets')
    docs = {}
    for row in rows:
        require(isinstance(row,dict),'row')
        for name,size in [('title',1400),('ticker',200),('closeAt',64)]:
            value = row.get(name)
            require(isinstance(value,str) and value.strip() and len(value)<=size,name)
        closes = utc(row['closeAt']).timestamp()
        event = row.get('eventTicker')
        require(event is None or (isinstance(event,str) and event.strip() and len(event)<=200),'eventTicker')
        if closes>now:
            docs[row['ticker']] = dict(title=row['title'],text='',closes=closes,event_ticker=event)
    return query,docs


def warnings(query,market):
    signals = compare(query,market)
    flags = []
    if query.entities and not signals['shared']:
        flags.append('no_shared_entity')
    if signals['conflict']:
        flags.append('different_entity')
    if query.dates and signals['time']<=0:
        flags.append('unverified_date')
    if query.amounts and signals['number']<=0:
        flags.append('unverified_amount')
    return flags


class Matcher:
    def __init__(self,encode,clock=time.time):
        self.encode = encode
        self.clock = clock
        self.cache = OrderedDict()

    def dense(self,engine,text):
        titles = [document_text(engine.docs[k]) for k in engine.ids]
        missing = list(dict.fromkeys(t for t in titles if t not in self.cache))
        # Cache only public market title embeddings. Never cache user text.
        vectors = self.encode(missing+[text])
        for key,vector in zip(missing,vectors[:-1],strict=True):
            self.cache[key] = vector.copy()
        catalog = np.stack([self.cache[t] for t in titles])
        for key in titles:
            self.cache.move_to_end(key)
        while len(self.cache)>2*LIMIT:
            self.cache.popitem(last=False)
        return next(dense_hits(engine.ids,catalog,vectors[-1:]))

    def match(self,payload):
        text,docs = parse(payload,self.clock())
        if not docs:
            return dict(method='empty',rawTickers=[],eligible=0,warnings=[],**decide([]))
        engine = Engine(docs)
        query = extract(text)
        _,weighted = engine.lexical(text,query)
        method = 'weighted_bm25'
        similarities = {}
        if self.encode is not None:
            try:
                hits = self.dense(engine,text)
            except (RuntimeError,ValueError,MemoryError,OSError):
                hits = []
            if hits:
                similarities = {h['doc_id']:h['score'] for h in hits}
                weighted = rrf(weighted,hits)
                method = 'weighted_only'
        now = self.clock()
        eligible = {k for k,d in docs.items() if d['closes']>now}
        keys = [h['doc_id'] for h in weighted if h['doc_id'] in eligible]
        entries = inspect_candidates(text,keys,docs,engine.signals,similarities)
        return dict(method=method if eligible else 'empty',rawTickers=keys[:3],eligible=len(eligible),
                    **decide(entries),warnings=[warnings(query,engine.signals[k]) for k in keys[:3]],
                    revision=REVISION if method=='weighted_only' and eligible else None)


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(5)

    def log_message(self,*args):
        pass

    def do_POST(self):
        if self.path!='/rank' or self.headers.get('Origin') or self.headers.get_content_type()!='application/json':
            self.send_error(403)
            return
        try:
            n = int(self.headers.get('Content-Length','0'))
            require(0<n<=MAX_BYTES,'body size')
            body = json.loads(self.rfile.read(n))
            data = json.dumps(self.server.matcher.match(body)).encode()
        except (ValueError,TypeError,TimeoutError,OverflowError):
            self.send_error(400)
            return
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(data)


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--device',choices=['auto','cpu','mps'],default='auto')
    parser.add_argument('--port',type=int,default=8765)
    args = parser.parse_args()
    try:
        encode = encoder(args.device)
    except (ImportError,OSError,ValueError,RuntimeError) as error:
        print('Granite unavailable, using weighted BM25',type(error).__name__,flush=True)
        encode = None
    with HTTPServer(('127.0.0.1',args.port),Handler) as server:
        server.matcher = Matcher(encode)
        print('Ready on loopback',args.port,'Granite' if encode else 'BM25',flush=True)
        server.serve_forever()
