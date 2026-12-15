"""Capture English feeds directly from publishers for local research."""
from concurrent.futures import ThreadPoolExecutor
import subprocess
import xml.etree.ElementTree as ET
from v2_collect import V2, save, now, write_json
import argparse
from pathlib import Path

FEEDS = {
'Politics': ['feeds.bbci.co.uk/news/politics/rss.xml','thehill.com/feed/','www.politico.com/rss/politicopicks.xml','www.theguardian.com/us-news/us-politics/rss','www.npr.org/rss/rss.php?id=1014','www.pbs.org/newshour/feeds/rss/politics','www.theguardian.com/politics/rss'],
'Geopolitics':['www.aljazeera.com/xml/rss/all.xml','feeds.bbci.co.uk/news/world/rss.xml','www.theguardian.com/world/rss','www.france24.com/en/rss','rss.dw.com/rdf/rss-en-world','www.pbs.org/newshour/feeds/rss/world'],
'Economy':['www.cnbc.com/id/20910258/device/rss/rss.html','www.theguardian.com/business/economics/rss','www.federalreserve.gov/feeds/press_all.xml','feeds.bbci.co.uk/news/business/rss.xml','www.pbs.org/newshour/feeds/rss/economy','www.economist.com/finance-and-economics/rss.xml','www.marketwatch.com/rss/economy','www.theguardian.com/business/useconomy/rss'],
'Finance':['finance.yahoo.com/news/rssindex','www.cnbc.com/id/100003114/device/rss/rss.html','feeds.content.dowjones.io/public/rss/mw_topstories','www.investing.com/rss/news_25.rss','www.investing.com/rss/news_1.rss','www.investing.com/rss/news_11.rss'],
'Crypto':['www.coindesk.com/arc/outboundfeeds/rss/','cointelegraph.com/rss','decrypt.co/feed','bitcoinmagazine.com/feed','cryptoslate.com/feed/'],
'Sports':['www.espn.com/espn/rss/news','www.espn.com/espn/rss/nba/news','www.espn.com/espn/rss/nfl/news','feeds.bbci.co.uk/sport/football/rss.xml','www.theguardian.com/sport/rss','feeds.bbci.co.uk/sport/rss.xml'],
'Esports':['www.hltv.org/rss/news','dotesports.com/feed','esportsinsider.com/feed','www.esports.net/feed/','esports.gg/feed/','www.dexerto.com/esports/feed/','www.gosugamers.net/rss','www.vlr.gg/rss'],
'Technology':['techcrunch.com/feed/','www.theverge.com/rss/index.xml','feeds.arstechnica.com/arstechnica/index','openai.com/news/rss.xml','www.wired.com/feed/rss','www.theguardian.com/technology/rss'],
'Entertainment':['variety.com/feed/','deadline.com/feed/','www.billboard.com/feed/','www.hollywoodreporter.com/feed/','www.theguardian.com/film/rss','www.theguardian.com/music/rss','feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml'],
'Weather':['www.theguardian.com/world/weather/rss','www.theguardian.com/environment/extreme-weather/rss','www.accuweather.com/en/weather-news/feed','www.noaa.gov/news-features/rss.xml','www.theweathernetwork.com/en/rss/weather-forecasts','www.foxweather.com/feeds/rss','yaleclimateconnections.org/feed/','www.climate.gov/feeds/news-features.rss','www.theguardian.com/environment/climate-crisis/rss','www.nhc.noaa.gov/index-at.xml'],
'Science':['www.nasa.gov/feed/','www.space.com/feeds/all','www.sciencedaily.com/rss/top.xml','feeds.bbci.co.uk/news/science_and_environment/rss.xml','www.theguardian.com/science/rss','spacenews.com/feed/'],
'Culture':['www.theguardian.com/culture/rss','www.theguardian.com/lifeandstyle/rss','www.theguardian.com/technology/social-media/rss','people.com/feed/','www.tmz.com/rss.xml','www.theguardian.com/media/rss','www.buzzfeed.com/index.xml','www.rollingstone.com/feed/']
}


def fetch_source(item):
    folder,topic,i,src=item
    url='https://'+src
    try:
        raw=subprocess.check_output(['curl','-q','-fsSL','--compressed','--proto','=https',
            '--max-time','18','--max-filesize','8000000',url],stderr=subprocess.DEVNULL)
        xml=ET.fromstring(raw)
        n=sum(e.tag.split('}')[-1] in ('entry','item') for e in xml.iter())
        if n:
            print(topic,n,src,flush=True)
            return save(folder,topic+'-'+str(i),url,raw,now(),topic=topic,term=src,count=n)
    except (ET.ParseError,subprocess.CalledProcessError):
        pass
    print('Unavailable',src,flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--folder',type=Path,default=V2/'feeds')
    folder=parser.parse_args().folder
    folder.mkdir(parents=True,exist_ok=False)
    start=now()
    with ThreadPoolExecutor(6) as pool:
        pages=list(filter(None,pool.map(fetch_source,[(folder,k,i,v) for k,items in FEEDS.items() for i,v in enumerate(items)])))
    write_json(folder/'index.json',dict(started_at=start,finished_at=now(),pages=pages))
