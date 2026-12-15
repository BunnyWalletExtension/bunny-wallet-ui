"""Controlled English retrieval probes for the observed catalog, scored apart from news."""
import json
from retrieve import DATA, digest, load_pilot, write_json

# These are questions about specific predicates, not statements of actual outcomes.
# An exact target names one ticker. A trailing * gives the entire event grade 1.
CASES = [
    ('Would a 25 basis point rate cut at the January 2027 FOMC meeting count?', 'KXFEDDECISION-27JAN-C25'),
    ('Does the January 2027 Fed meeting end with a hike of exactly 25 bps?', 'KXFEDDECISION-27JAN-H25'),
    ('Will the Fed leave rates unchanged at its March 2027 meeting?', 'KXFEDDECISION-27MAR-H0'),
    ('Could the Federal Reserve raise rates by more than 25 bps in March 2027?', 'KXFEDDECISION-27MAR-H26'),
    ('Would a cut exceeding a quarter point at the January 2027 Fed meeting qualify?', 'KXFEDDECISION-27JAN-C26'),
    ('Will the top of the federal funds target range exceed 4.25% after the January 27, 2027 meeting?', 'KXFED-27JAN-T4.25'),
    ('Is the upper bound of the Fed funds range above 4.00% after the March 17, 2027 meeting?', 'KXFED-27MAR-T4.00'),
    ('Will US CPI inflation exceed 3.7% over the twelve months ending December 2026?', 'KXCPIYOY-26DEC-T3.7'),
    ('Is US headline CPI up more than 3.7% year over year for January 2027?', 'KXCPIYOY-27JAN-T3.7'),
    ('Will the year-on-year CPI increase be above 3.0% in March 2027?', 'KXCPIYOY-27MAR-T3.0'),
    ('Will CPI rise more than 0.2% in December 2026?', 'KXCPI-26DEC-T0.2'),
    ('Is the monthly increase in the Consumer Price Index above 0.2% for January 2027?', 'KXCPI-27JAN-T0.2'),
    ('What might the Fed decide at its January 2027 policy meeting?', 'KXFEDDECISION-27JAN*'),
    ('What is the outlook for annual CPI inflation in December 2026?', 'KXCPIYOY-26DEC*'),
    ('Did the Federal Reserve approve a new bank merger?', ''),
    ('Which team won the College Fed Challenge?', ''),
    ('Did Congress pass the funding bill in November 2025?', ''),
    ('How much did the European Central Bank cut rates in January 2027?', ''),
]

CONTROL = DATA / 'benchmark' / 'controls'


def prepare():
    corpus, snapshots, queries, _ = load_pilot(DATA)
    reread = [q for q in queries if q['track'] == 'B_reread_diagnostic']
    snapshots_used = {(q['snapshot_id'], q['as_of']) for q in reread}
    if len(snapshots_used) != 1:
        raise ValueError('Choose one observed snapshot for controls')
    snapshot_id, at = snapshots_used.pop()
    ids = snapshots[snapshot_id]
    docs = [corpus[i] for i in ids]
    tickers = {d['ticker'] for d in docs}
    events = {d['event_ticker'] for d in docs}
    controls = []
    for i, (question, target) in enumerate(CASES, 1):
        if target and target not in tickers and not (target.endswith('*') and target[:-1] in events):
            raise ValueError(f'Control target missing from snapshot: {target}')
        key = f'control-{i:02}'
        controls.append(dict(_id=key, source_id=key, language='en', text=question,
                             track='control', snapshot_id=snapshot_id, as_of=at))
    directory = CONTROL
    directory.mkdir(parents=True, exist_ok=True)
    items = {'corpus.jsonl': docs, 'snapshots.jsonl': [dict(snapshot_id=snapshot_id, doc_ids=ids)],
             'queries.jsonl': controls, 'reread.jsonl': []}
    hashes = {}
    for name, rows in items.items():
        body = ''.join(json.dumps(r, ensure_ascii=False, sort_keys=True) + '\n' for r in rows).encode()
        hashes[name] = digest(body)
        path = directory / name
        if path.exists() and path.read_bytes() != body:
            raise ValueError('Control inputs have changed. Use a new directory.')
        path.write_bytes(body)
    write_json(directory / 'manifest.json', dict(output_sha256=hashes, snapshot_id=snapshot_id,
                                                 as_of=at, description='Synthetic retrieval probes'))
    # Reuse the same content-addressed catalog cache for this subset.
    cache = directory / 'vectors'
    if not cache.exists():
        cache.symlink_to('../../vectors', target_is_directory=True)


if __name__ == '__main__':
    prepare()
