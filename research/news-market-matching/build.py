"""Offline preparation of the English pilot. Keep reconstructed and observed data separate."""
import csv
import gzip
import json
import re
import unicodedata
from collections import Counter
from datetime import datetime, timezone

from collect import DATA, ROOT, SERIES, digest, posts, write_json

MAX_AGE = 300
ARCHIVE = ROOT.parent / 'senthos-reproduction/kalshi-cohort-2026-q4/market-selection.json'


def utc(value):
    # Python 3.9 expects exactly 3 or 6 fractional digits.
    value = re.sub(r'\.(\d+)(?=Z|[+-])', lambda m: '.' + m[1][:6].ljust(6, '0'), value)
    dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if dt.tzinfo is None:
        raise ValueError('Missing time zone')
    return dt.astimezone(timezone.utc)


def clean(value):
    return ' '.join(unicodedata.normalize('NFC', value or '').split())


def load(path):
    return json.loads(path.read_bytes())


def jsonl(name, rows):
    with (DATA / name).open('w', encoding='utf-8') as out:
        for row in rows:
            print(json.dumps(row, ensure_ascii=False, sort_keys=True), file=out)


def table(name, rows):
    with (DATA / name).open('w', encoding='utf-8', newline='') as out:
        writer = csv.DictWriter(out, list(rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def document(market, series):
    title = clean(market['title'])
    primary = clean(market['rules_primary'])
    yes = clean(market.get('yes_sub_title'))
    secondary = clean(market.get('rules_secondary'))
    if not title or not primary or utc(market['open_time']) >= utc(market['close_time']):
        raise ValueError(f"Invalid contract {market['ticker']}")
    issues = []
    if '>25bps' in title.replace(' ', '') and not re.search(r'more than|greater than|>\s*25', primary, re.I):
        issues.append('verify_comparison')
    row = dict(ticker=market['ticker'], event_ticker=market['event_ticker'], series=series,
               title=title, text=' '.join(filter(None, [yes, primary, secondary])),
               rules_primary=primary, rules_secondary=secondary,
               condition={k: market[k] for k in ('strike_type','custom_strike','floor_strike','cap_strike',
                                                  'early_close_condition') if k in market},
               open_at=market['open_time'], close_at=market['close_time'],
               created_at=market['created_time'], review_flags=issues)
    version = digest(json.dumps(row, sort_keys=True).encode())[:16]
    row['_id'] = row['ticker'] + '@' + version
    return row


def available(doc, at):
    return max(utc(doc['created_at']), utc(doc['open_at'])) <= at


def in_window(doc, state, at):
    return (available(doc, at) and at < utc(doc['close_at']) and
            (not state['settled_at'] or at < utc(state['settled_at'])))


def active(doc, state, at):
    age = (at - utc(state['observed_at'])).total_seconds()
    return (0 <= age <= MAX_AGE and state['status'] == 'active' and
            not doc['review_flags'] and in_window(doc, state, at))


def read_capture(path, corpus):
    index = load(path)
    endpoints = ['/markets', '/historical/markets'] if index['history'] else ['/markets']
    required = {(s, e) for s in SERIES for e in endpoints}
    pages = index['pages']
    if required != {(p['series'], p['endpoint']) for p in pages}:
        raise ValueError('Incomplete endpoint coverage')
    states = {}
    for p in pages:
        raw = gzip.decompress((path.parent / p['file']).read_bytes())
        if digest(raw) != p['sha256']:
            raise ValueError('Corrupt capture')
        for m in json.loads(raw)['markets']:
            if m['market_type'] != 'binary':
                continue
            if m['ticker'] in states:
                raise ValueError('Multiple versions of ticker in one batch')
            doc = document(m, p['series'])
            corpus[doc['_id']] = doc
            states[doc['ticker']] = dict(doc_id=doc['_id'], status=m['status'],
                observed_at=p['observed_at'], settled_at=m.get('settlement_ts'),
                endpoint=p['endpoint'], source_file=str((path.parent / p['file']).relative_to(DATA)))
    return index, states


def audit(row, source, docs, states):
    at = utc(row['published_at_utc'])
    events = row['candidate_event_tickers'].split('|')
    group = [d for d in docs if d['event_ticker'] in events]
    original = [d for d in group if not row['pilot_id'].startswith('X-POL-')
                or d['ticker'].endswith(('-42D', '-43D', '-44D'))]
    def count(items):
        return sum(in_window(d, states[d['ticker']], at) for d in items)
    checked = source.get('status') == 'embed_verified' and source.get('language') == 'en'
    reasons = ['reference_only', 'post_version_unverified', 'no_contemporaneous_snapshot']
    if not checked:
        reasons.append('missing_english_embed')
    if count(original) != int(row['open_candidates_at_publish']):
        reasons.append('window_mismatch')
    return dict(pilot_id=row['pilot_id'], url=row['canonical_url'], published_at=row['published_at_utc'],
                text_available=checked, text_saved=False, version_verified=False, snapshot_verified=False,
                eligible_A=False, eligible_B=False, original_open=count(original),
                expanded_event_total=len(group), expanded_event_open=count(group),
                missing_reason='|'.join(reasons))


def build():
    indexes = sorted((DATA / 'captures').glob('*/index.json'))
    corpus, snapshots, captures = {}, [], []
    history = None
    for path in indexes:
        index, states = read_capture(path, corpus)
        if index['history']:
            history = states
        at = max(utc(p['observed_at']) for p in index['pages'] if p['endpoint'] == '/markets')
        current = [v for v in states.values() if v['endpoint'] == '/markets']
        fresh = all(0 <= (at - utc(p['observed_at'])).total_seconds() <= MAX_AGE
                    for p in index['pages'] if p['endpoint'] == '/markets')
        eligible = [s['doc_id'] for s in current if active(corpus[s['doc_id']], s, at)] if fresh else []
        key = path.parent.name
        captures.append(dict(batch=key, index=str(path.relative_to(DATA)), sha256=digest(path.read_bytes()),
                             total=len(states), active_count=len(eligible), fresh=fresh))
        snapshots.append(dict(snapshot_id=key, kind='observed', observed_at=at.isoformat(), series=SERIES,
                              complete_and_fresh=fresh, doc_ids=sorted(eligible), states=current))
    if not history:
        raise ValueError('Run collect.py pilot first')
    docs = [corpus[s['doc_id']] for s in history.values()]
    archive = {m['market_id']:m for m in load(ARCHIVE)['markets'] if m['series_group'] in SERIES}
    differences = []
    for ticker, old in archive.items():
        if ticker not in history:
            differences.append([ticker, 'missing'])
            continue
        doc = corpus[history[ticker]['doc_id']]
        for field, legacy in [('title','question'), ('rules_primary','rules_primary'),
                              ('rules_secondary','rules_secondary'), ('open_at','open_utc'), ('close_at','closed_utc')]:
            if clean(doc[field]) != clean(old[legacy]):
                differences.append([ticker,field])

    checks = sorted((DATA / 'checks').glob('*.json'))[-1]
    feeds = sorted((DATA / 'feeds').glob('*.json'))
    headlines = sorted((DATA / 'headlines').glob('*.json'))
    inputs = [checks] + feeds[-1:] + headlines[-1:]
    sources = [r for f in inputs for r in load(f)]
    by_id = {r['source_id']:r for r in sources}
    if len(by_id) != len(sources):
        raise ValueError('Duplicate source')
    audits = [audit(r, by_id[r['pilot_id']], docs, history) for r in posts()]
    queries, reopen, time_review = [], [], []
    reconstructed = {}
    latest = snapshots[-1]
    for src in sources:
        if src['kind'] == 'x' and 'text' in src:
            raise ValueError('Reference-only source contains text')
        if src['status'] != 'excerpt':
            continue
        when = utc(src['published_at'])
        if when > utc(src['fetched_at']) or not clean(src['text']):
            raise ValueError('Invalid source text or date')
        source_id = src['source_id']
        # Aggregator timestamps can predate the action described in an updated headline.
        # Use the time we actually saw the title and quarantine the proposed publication time.
        aggregated = src['kind'] == 'rss_headline'
        if aggregated:
            time_review.append(dict(source_id=source_id, publisher=src['publisher'],
                                    reported_at=src['published_at'], fetched_at=src['fetched_at'],
                                    reason='rss_version_and_time_unverified', url=src['url']))
            when = utc(src['fetched_at'])
        if when not in reconstructed:
            key = 'reconstructed-' + when.isoformat()
            doc_ids = sorted(d['_id'] for d in docs if available(d, when) and not d['review_flags'])
            snapshots.append(dict(snapshot_id=key, kind='reconstructed', observed_at=None,
                                  as_of=when.isoformat(), series=SERIES, doc_ids=doc_ids, eligible_B=False))
            reconstructed[when] = key
        query = dict(_id=source_id, source_id=source_id, text=clean(src['text']), language='en',
                     published_at=None if aggregated else src['published_at'], as_of=when.isoformat(),
                     time_basis='observed' if aggregated else 'reported', snapshot_id=reconstructed[when],
                     track='A_diagnostic', duplicate_group=src['url'])
        queries.append(query)
        # This is a separate reading-time simulation, never a replay of the original posting.
        if latest['complete_and_fresh'] and utc(src['fetched_at']) <= utc(latest['observed_at']):
            reopen.append(dict(query, _id=source_id + '-reread', track='B_reread_diagnostic', time_basis='reread',
                               snapshot_id=latest['snapshot_id'], as_of=latest['observed_at']))
    if not queries:
        raise ValueError('Missing diagnostic texts')
    jsonl('corpus.jsonl', sorted(corpus.values(), key=lambda d: d['_id']))
    jsonl('sources.jsonl', sources)
    jsonl('queries.jsonl', queries)
    jsonl('reread.jsonl', reopen)
    jsonl('snapshots.jsonl', snapshots)
    table('pilot-readiness.csv', audits)
    if time_review:
        table('time-review.csv', time_review)
    jsonl('review.jsonl', [dict(ticker=d['ticker'], flags=d['review_flags']) for d in docs if d['review_flags']])
    files = ['sources.jsonl','corpus.jsonl','queries.jsonl','reread.jsonl','snapshots.jsonl',
             'review.jsonl','pilot-readiness.csv']
    if time_review:
        files.append('time-review.csv')
    summary = dict(scope=list(SERIES), age_limit_seconds=MAX_AGE, captures=captures,
        x_count=len(audits), english_embeds=sum(a['text_available'] for a in audits),
        diagnostic_queries=len(queries), reread_queries=len(reopen), historical_eligible_B=0,
        quarantined_times=len(time_review),
        text_sources=dict(Counter(s['kind'] for s in sources if s['status']=='excerpt')),
        corpus_versions=len(corpus), tickers=len(history), events=len({d['event_ticker'] for d in docs}),
        per_series=dict(Counter(d['series'] for d in docs)), flagged=sum(bool(d['review_flags']) for d in docs),
        archive_checked=len(archive), archive_differences=differences,
        input_sha256={str(p.relative_to(ROOT.parent)):digest(p.read_bytes())
                      for p in [ARCHIVE, ROOT / 'pilot-posts.csv', *inputs]},
        output_sha256={f:digest((DATA/f).read_bytes()) for f in files})
    write_json(DATA / 'manifest.json', summary)
    return summary


if __name__ == '__main__':
    print(json.dumps(build(), indent=2, ensure_ascii=False))
