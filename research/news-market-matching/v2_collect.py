"""Capture dated, replayable, public market pages and market events."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
from pathlib import Path
import subprocess
import time
from urllib.parse import urlencode

from collect import ROOT, API, digest, now, write_json

V2 = ROOT / 'benchmark-v2'
POLY = 'https://gamma-api.polymarket.com/events'
def request(url):
    return subprocess.check_output(['curl','-q','-fsSL','--compressed','--proto','=https',
        '--retry','2','--max-time','40','--max-filesize','75000000',url])


def save(folder, name, url, raw, at, **meta):
    file = name+'.gz'
    (folder/file).write_bytes(gzip.compress(raw,compresslevel=2,mtime=0))
    return dict(file=file,url=url,observed_at=at,sha256=digest(raw),**meta)


def markets(folder, venue, limit):
    rows, cursor = [], ''
    for i in range(limit):
        if venue=='Kalshi':
            params = dict(status='open',with_nested_markets='true',limit=200)
            if cursor:
                params['cursor']=cursor
            url = API+'/events?'+urlencode(params)
        else:
            url = POLY+'?'+urlencode(dict(active='true',closed='false',limit=100,
                                         order='volume24hr',ascending='false',offset=i*100))
        raw=request(url)
        at=now()
        body=json.loads(raw)
        events=body['events'] if venue=='Kalshi' else body
        if not events:
            break
        count=sum(len(e.get('markets',[])) for e in events)
        rows.append(save(folder,f'{venue}-{i:03}',url,raw,at,venue=venue,count=count))
        print(venue,i,len(events),count,flush=True)
        if venue=='Kalshi':
            cursor=body.get('cursor')
            if not cursor:
                break
        time.sleep(.22)
    return rows


def read_pages(folder):
    for page in json.loads((folder/'index.json').read_text())['pages']:
        raw=gzip.decompress((folder/page['file']).read_bytes())
        if digest(raw)!=page['sha256']:
            raise ValueError(page['file'])
        yield page,raw


def capture(folder, kalshi=22, poly=21):
    folder.mkdir(parents=True,exist_ok=False)
    start=now()
    with ThreadPoolExecutor(5) as executor:
        tasks=[executor.submit(markets,folder,'Kalshi',kalshi),
               executor.submit(markets,folder,'Polymarket',poly)]
        pages=[page for task in tasks for page in task.result()]
    write_json(folder/'index.json',dict(started_at=start,finished_at=now(),pages=pages))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--folder',type=Path,default=V2/'capture')
    parser.add_argument('--kalshi',type=int,default=22)
    parser.add_argument('--poly',type=int,default=21)
    opts=parser.parse_args()
    capture(opts.folder,opts.kalshi,opts.poly)
