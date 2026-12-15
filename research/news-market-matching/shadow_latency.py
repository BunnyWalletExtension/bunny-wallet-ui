"""Sequential local HTTP timings. Uses public V3 data only and excludes live market fetch."""
import argparse
import json
from math import ceil
import time
from urllib.request import build_opener, ProxyHandler, Request

from collect import write_json
from retrieve import read_jsonl
from v3_holdout import V3
from verify_run import require


def benchmark(port,root):
    markets = [dict(ticker=d['_id'],title=d['title'],closeAt=d['close_at'])
               for d in read_jsonl(root/'review/corpus.jsonl')
               if d['venue']=='Kalshi' and float_timestamp(d['close_at'])>time.time()+600][:500]
    require(len(markets)==500,'Refresh the market snapshot')
    questions = read_jsonl(root/'review/pool.jsonl')[:51]
    require(len(questions)==51,'Need 51 queries')
    client = build_opener(ProxyHandler({}))
    times = []
    for q in questions:
        start = time.perf_counter()
        payload = dict(markets=markets,text=q['text'],sentAt=int(time.time()*1000))
        request = Request(f'http://127.0.0.1:{port}/rank',json.dumps(payload).encode(),
                          headers={'Content-Type':'application/json'})
        with client.open(request,timeout=15) as response:
            result = json.load(response)
        times.append(round((time.perf_counter()-start)*1000,2))
        require(result['method']=='weighted_only' and result['eligible']==len(markets),'Unexpected fallback')
    warm = sorted(times[1:])
    summary = dict(n=len(warm),markets=len(markets),revision=result['revision'],first_ms=times[0],
                   p50_ms=warm[ceil(len(warm)*.5)-1],p95_ms=warm[ceil(len(warm)*.95)-1])
    print(summary)
    write_json(root/'shadow-latency.json',dict(**summary,warm_ms=times[1:],tickers=[m['ticker'] for m in markets]))


def float_timestamp(value):
    from build import utc
    return utc(value).timestamp()


if __name__=='__main__':
    from pathlib import Path
    parser = argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--root',type=Path,default=V3)
    args = parser.parse_args()
    benchmark(args.port,args.root)
