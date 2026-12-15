"""Capture public Kalshi pages, pilot source checks and official English excerpts."""
import argparse
import csv
import gzip
import hashlib
import html
import json
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[3] / 'output' / 'news-market-matching'
DATA = ROOT / 'benchmark-v1'
API = 'https://external-api.kalshi.com/trade-api/v2'
SERIES = ('KXCPI', 'KXCPIYOY', 'KXFED', 'KXFEDDECISION', 'KXGOVSHUTLENGTH')
RELEASES = {
    'US-FED': ('https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm',
               '2026-12-09T19:00:00Z', r'The Committee decided to raise the target range for the federal funds rate'),
    'US-LAW': ('https://www.whitehouse.gov/briefings-statements/2025/11/congressional-bill-h-r-5371-signed-into-law/',
               '2025-11-13T03:31:06Z', r'On Wednesday, November 12, 2025, the President signed into law'),
    'US-CPI': ('https://www.bls.gov/news.release/archives/cpi_12102026.htm',
               '2026-12-10T13:30:00Z', r'The Consumer Price Index for All Urban Consumers'),
}


def now():
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def write_json(path, record):
    path.write_text(json.dumps(record, indent=2, ensure_ascii=False) + '\n')


def fetch(url):
    return subprocess.run(['curl', '-q', '-fsSL', '--proto', '=https', '--max-time', '25',
                           '--retry', '2', '--max-filesize', '30000000', url],
                          check=True, stdout=subprocess.PIPE).stdout


def posts():
    with (ROOT / 'pilot-posts.csv').open(encoding='utf-8-sig') as f:
        rows = [r for r in csv.DictReader(f) if r['language'] == 'en']
    for row in rows:
        url = f"https://x.com/{row['author_handle']}/status/{row['x_post_id']}"
        if row['canonical_url'] != url or not re.fullmatch(r'https://x.com/\w+/status/\d+', url):
            raise ValueError(row['pilot_id'])
        ms = (int(row['x_post_id']) >> 22) + 1288834974657
        if round(datetime.fromisoformat(row['published_at_utc'].replace('Z', '+00:00')).timestamp() * 1000) != ms:
            raise ValueError('Incorrect post timestamp')
    if len({r['x_post_id'] for r in rows}) != len(rows):
        raise ValueError('Duplicate post')
    return rows


def pages(series, endpoint, request=fetch):
    seen = set()
    params = dict(series_ticker=series, limit=1000)
    while True:
        url = API + endpoint + '?' + urlencode(params)
        start = now()
        raw = request(url)
        end = now()
        data = json.loads(raw)
        if not isinstance(data.get('markets'), list) or 'cursor' not in data:
            raise ValueError(f'Invalid Kalshi response for {series}')
        for market in data['markets']:
            # Older event tickers can predate the KX prefix.
            prefixes = {series} if endpoint == '/markets' else {series, series.removeprefix('KX')}
            if market['event_ticker'].split('-')[0] not in prefixes:
                raise ValueError(f"Unexpected series {market['ticker']}")
        yield raw, dict(url=url, series=series, endpoint=endpoint, started_at=start,
                        observed_at=end, sha256=digest(raw), count=len(data['markets']))
        cursor = data['cursor']
        if cursor in ('', None):
            return
        if not isinstance(cursor, str) or cursor in seen:
            raise ValueError(f'Invalid or repeated cursor for {series}')
        seen.add(cursor)
        params['cursor'] = cursor


def capture(history):
    start = now()
    folder = DATA / 'captures' / start.replace(':', '')
    folder.mkdir(parents=True, exist_ok=False)
    manifest = dict(started_at=start, series=SERIES, history=history, pages=[])
    for endpoint in (['/markets', '/historical/markets'] if history else ['/markets']):
        for series in SERIES:
            for raw, meta in pages(series, endpoint):
                name = f"{len(manifest['pages']):04}-{series}.json.gz"
                (folder / name).write_bytes(gzip.compress(raw, mtime=0))
                manifest['pages'].append(dict(file=name, **meta))
                print(endpoint, series, meta['count'], flush=True)
    manifest['finished_at'] = now()
    # Only completed batches have an index. Ignore abandoned partial downloads.
    write_json(folder / 'index.json', manifest)
    print(folder, flush=True)


def plain(markup):
    return ' '.join(html.unescape(re.sub('<[^>]+>', ' ', markup)).split())


def embed_text(row, data):
    normalize = lambda url: url.replace('twitter.com/', 'x.com/').lower().rstrip('/')
    if (normalize(data['url']) != normalize(row['canonical_url']) or
            normalize(data['author_url']) != normalize('https://x.com/' + row['author_handle'])):
        raise ValueError('Unexpected X post or author')
    match = re.search(r'<p\b[^>]*\blang="([^"]+)"[^>]*>(.*?)</p>', data['html'], re.S)
    if not match or not plain(match[2]):
        raise ValueError('Missing embed body')
    return match[1], plain(match[2])


def public_excerpt(key, page, prefix):
    body = re.sub(r'<(script|style|head)\b[^>]*>.*?</\1>', ' ', page, flags=re.I | re.S)
    text = plain(body)
    if key == 'US-LAW':
        pattern = prefix + r'.{0,20}H\.R\. 5371,.{1,400}?other purposes\.'
    else:
        pattern = prefix + r'.{1,450}?\.(?= |$)'
    match = re.search(pattern, text, re.I)
    if not match:
        raise ValueError(f'Excerpt not found for {key}')
    return match[0]


def headlines():
    # RSS timestamps are attribution metadata. They do not verify the original version.
    searches = {
        'CPI': ('"November CPI" after:2026-12-07 before:2026-12-12', '2026-12-10T13:30:00+00:00'),
        'FED': ('"Fed" "rate" after:2026-12-06 before:2026-12-11', '2026-12-09T19:00:00+00:00'),
        'POL': ('"government shutdown" "House" after:2025-11-09 before:2025-11-15', '2025-11-13T01:21:56+00:00')
    }
    folder = DATA / 'headlines'
    folder.mkdir(parents=True, exist_ok=True)
    records = []
    seen = set()
    for topic, (query, split) in searches.items():
        url = 'https://news.google.com/rss/search?' + urlencode(
            dict(q=query, hl='en-US', gl='US', ceid='US:en'))
        raw = fetch(url)
        stamp = now()
        publishers = {True: set(), False: set()}
        dates = re.findall(r'(?:after|before):([0-9-]+)', query)
        for item in ET.fromstring(raw).findall('./channel/item'):
            published = parsedate_to_datetime(item.findtext('pubDate')).astimezone(timezone.utc)
            if not dates[0] <= published.date().isoformat() < dates[1]:
                continue
            bucket = publishers[published < datetime.fromisoformat(split)]
            publisher = item.findtext('source')
            title = item.findtext('title').removesuffix(' - ' + (publisher or '')).strip()
            link = item.findtext('link')
            if (not publisher or not title or not link or len(bucket) >= 5 or
                    publisher in bucket or title.casefold() in seen):
                continue
            seen.add(title.casefold())
            bucket.add(publisher)
            records.append(dict(source_id='NEWS-' + topic + '-' + digest(link.encode())[:12],
                kind='rss_headline', publisher=publisher, url=link, endpoint=url,
                published_at=published.isoformat(), time_source='rss_pubDate', text=title,
                status='excerpt', language='en', fetched_at=stamp, sha256=digest(raw),
                use_scope='headline_only'))
        print(topic, 'before', len(publishers[True]), 'after', len(publishers[False]), flush=True)
    if not records:
        raise ValueError('Empty headline feed')
    write_json(folder / (now().replace(':', '') + '.json'), records)


def feed():
    url = 'https://www.federalreserve.gov/feeds/press_all.xml'
    raw = fetch(url)
    stamp = now()
    records = []
    for item in ET.fromstring(raw).findall('./channel/item')[:15]:
        published = parsedate_to_datetime(item.findtext('pubDate')).astimezone(timezone.utc)
        link = item.findtext('link').strip()
        records.append(dict(source_id='RSS-' + Path(link).stem, kind='official_headline',
                            url=link, endpoint=url, published_at=published.isoformat(),
                            text=item.findtext('title').strip(), status='excerpt', language='en',
                            fetched_at=stamp, sha256=digest(raw), use_scope='public_release_title'))
    if not records:
        raise ValueError('Empty feed')
    folder = DATA / 'feeds'
    folder.mkdir(parents=True, exist_ok=True)
    write_json(folder / (stamp.replace(':', '') + '.json'), records)
    print('RSS', len(records), flush=True)


def sources():
    records = []
    for row in posts():
        url = row['canonical_url']
        endpoint = 'https://publish.twitter.com/oembed?url=' + url.replace('x.com/', 'twitter.com/') + '&omit_script=true'
        record = dict(source_id=row['pilot_id'], url=url, kind='x', endpoint=endpoint,
                      published_at=row['published_at_utc'], use_scope=row['use_scope'])
        try:
            lang, text = embed_text(row, json.loads(fetch(endpoint)))
            # The pilot permits references only. Never persist the response or post text.
            record.update(status='embed_verified', language=lang, characters=len(text))
        except (ValueError, KeyError, subprocess.CalledProcessError) as e:
            record.update(status='unavailable', error=str(e))
        records.append(dict(record, fetched_at=now()))
        print(row['pilot_id'], record['status'], record.get('language'), flush=True)
    for key, (url, published, prefix) in RELEASES.items():
        record = dict(source_id=key, url=url, published_at=published, kind='official',
                      language='en', use_scope='public_release_excerpt')
        try:
            raw = fetch(url)
            text = public_excerpt(key, raw.decode('utf-8'), prefix)
            record.update(status='excerpt', text=text, sha256=digest(raw))
        except (ValueError, subprocess.CalledProcessError) as e:
            record.update(status='unavailable', error=str(e))
        print(key, record['status'], flush=True)
        records.append(dict(record, fetched_at=now()))
    folder = DATA / 'checks'
    folder.mkdir(parents=True, exist_ok=True)
    write_json(folder / (now().replace(':', '') + '.json'), records)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['pilot', 'snapshot', 'sources', 'feed', 'headlines'])
    parser.add_argument('--count', type=int, default=1)
    parser.add_argument('--interval', type=int, default=300, help='seconds between captures')
    args = parser.parse_args()
    if args.count < 1 or args.interval < 60 or (args.count > 1 and args.mode != 'snapshot'):
        parser.error('Repeat only snapshot mode with a positive count and interval >= 60s')
    if args.mode in ('pilot', 'headlines'):
        headlines()
    if args.mode in ('pilot', 'feed'):
        feed()
    if args.mode in ('pilot', 'snapshot'):
        for i in range(args.count):
            if i:
                time.sleep(args.interval)
            capture(args.mode == 'pilot')
    if args.mode in ('sources', 'pilot'):
        sources()
