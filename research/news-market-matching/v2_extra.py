"""Target short-dated and less frequent categories not covered by the first pages."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import subprocess
from urllib.parse import urlencode
from pathlib import Path
import json

import v2_feeds
from v2_collect import V2, save, now, write_json, API, request

EXTRA = {
'Finance':['www.investing.com/rss/news_1065.rss','www.investing.com/rss/news_285.rss','feeds.content.dowjones.io/public/rss/RSSMarketsMain','www.nasdaq.com/feed/rssoutbound?category=Markets','www.nasdaq.com/feed/rssoutbound?category=Stocks','www.theguardian.com/business/stockmarkets/rss','www.theguardian.com/business/commodities/rss','www.theguardian.com/business/markets/rss','www.fool.com/feeds/index.aspx','www.investors.com/feed/'],
'Weather':['www.wunderground.com/blog/JeffMasters/rss.xml','www.theguardian.com/uk/weather/rss','www.theguardian.com/us-news/us-weather/rss','www.theguardian.com/world/natural-disasters/rss','www.severe-weather.eu/feed/','weather.com/rss','www.weather.gov/rss_page.php?site_name=nws','www.nesdis.noaa.gov/news/feed','www.weather.gov/xml/current_obs/KJFK.xml','www.metoffice.gov.uk/blog/feed','www.weather.gov/xml/current_obs/KLAX.xml','www.theguardian.com/world/hurricanes/rss','www.theguardian.com/world/flooding/rss','www.theguardian.com/australia-news/australia-weather/rss','www.theguardian.com/world/heatwaves/rss','www.theguardian.com/world/wildfires/rss','www.theguardian.com/world/snow/rss','www.theguardian.com/world/drought/rss','www.theguardian.com/world/storms/rss'],
'Esports':['www.dust2.us/rss','www.dust2.dk/rss','www.esports.net/news/csgo/feed/','www.esports.net/news/lol/feed/','www.esports.net/news/dota/feed/','www.dexerto.com/league-of-legends/feed/','www.dexerto.com/valorant/feed/','siege.gg/feed','esports-news.co.uk/feed/','www.valo2asia.com/feed/'],
'Crypto':['news.bitcoin.com/feed/','www.coinspeaker.com/feed/','cryptopotato.com/feed/'],
'Entertainment':['www.theguardian.com/tv-and-radio/rss','pitchfork.com/feed/feed-news/rss','www.stereogum.com/feed/'],
'Politics':['www.theguardian.com/us-news/donaldtrump/rss','www.theguardian.com/us-news/us-congress/rss'],
}
SERIES='KXBTC KXETH KXSOL KXINX KXNASDAQ100 KXCPI KXFEDDECISION KXHIGHNY KXHIGHCHI KXHIGHLAX KXNBA KXNBAGAME KXNFLGAME KXLOLGAME KXCS2GAME KXVALORANTGAME KXGOVSHUT KXSPACEX KXOSCARBP KXTRUMPMENTION'.split()

def series(item):
    folder,key=item
    url=API+'/events?'+urlencode(dict(status='open',with_nested_markets='true',limit=40,series_ticker=key))
    try:
        raw=request(url)
        body=json.loads(raw)['events']
        if body:
            print(key,len(body),flush=True)
            return save(folder,key,url,raw,now(),venue='Kalshi',count=sum(len(e['markets']) for e in body))
    except subprocess.CalledProcessError:
        print('Unavailable',key)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--folder',type=Path,default=V2/'extra')
    folder=parser.parse_args().folder
    folder.mkdir(parents=True,exist_ok=False)
    start=now()
    with ThreadPoolExecutor(4) as pool:
        pages=list(filter(None,pool.map(series,[(folder,k) for k in SERIES])))
        pages.extend(filter(None,pool.map(v2_feeds.fetch_source,[(folder,k,i,v) for k,items in EXTRA.items() for i,v in enumerate(items)])))
    write_json(folder/'index.json',dict(started_at=start,finished_at=now(),pages=pages))
