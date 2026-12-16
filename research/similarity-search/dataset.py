"""Read the frozen V2 cache without allowing the encoder to fill missing blocks."""
import sys
from pathlib import Path

import numpy as np

MATCHING = Path(__file__).resolve().parents[1] / 'news-market-matching'
sys.path.insert(0, str(MATCHING))  # Legacy modules use sibling imports, including benchmark.

from checkpoints import DEFAULT_CHECKPOINTS, MODELS, check_weights
from collect import digest
from retrieve import document_text, load, load_pilot, read_jsonl
from stage4_eval import REVIEW, read_inputs
from v2_collect import V2
from vectors import validate
from verify_run import require

PINS = {
    'run/manifest.json': '52ff5998a3c3b09e817582ed29df6fd3c6e5c71afbbea7eaf99d68dd1704fa9f',
    'weights/manifest.json': 'f1b7d4d84070005409f5e9a2a6fa8cad2e806ab4997a70c3ac3fac1329022343',
    REVIEW: '5e4e36d02c2ab488ba8e530d9cc8593817dd44dc758656f8c367405d43c13e0d',
}
TOKENIZER = {
    'tokenizer.json': '6c8aaa9a542084f2457eab775d4eeb51f92a70c0fd9de28d5edb0ddec3c08d30',
    'tokenizer_config.json': 'c16f1b07f93d05be753ec0acf8cb511d895a8bdb09669f6b156df81e3f96c2eb',
}
VECTOR_HASH = '830e11630ec5c79650d015ed8600d714ce9729617ee720110f011a50f5adc003'


def check(root, hashes):
    for name, expected in hashes.items():
        path = root / name
        require(digest(path.read_bytes()) == expected, f'Checksum mismatch: {path}')


def frozen(root=V2):
    check(root, PINS)
    run = load(root/'run/manifest.json')
    weights = load(root/'weights/manifest.json')
    check(root/'weights', weights['checksums'])
    check(MATCHING, {k: weights['scripts'][k] for k in
                     ('entity_rank.py', 'entity_signals.py', 'retrieve.py', 'v2_run.py')})
    _, rev, width, _ = MODELS['G']
    require(run['models']['G'] == list(MODELS['G']) and
            (run['device'], run['batch_size'], run['max_length']) == ('mps', 64, 128), 'Granite config')
    folder = DEFAULT_CHECKPOINTS/rev
    check_weights('G', folder)
    check(folder, TOKENIZER)
    docs, snapshots, queries, hashes = load_pilot(root)
    require(run['dataset'] == weights['dataset'] == hashes, 'Snapshot hashes')
    require(list(snapshots.values()) == [sorted(docs)] == [list(docs)], 'Row order')
    prefixes = {'Polymarket': 'P:', 'Kalshi': 'K:'}
    require(all(k.startswith(prefixes[d['venue']]) for k, d in docs.items()), 'Venue IDs')
    _, stage, _, labels, statuses, _ = read_inputs(root, root/'stage4', root/REVIEW)
    ranks = {r['query_id']: r['ranks']['WBG'] for r in read_jsonl(root/'weights/rankings.jsonl')}
    require(ranks == {k: r['ranks']['weighted_only'] for k, r in stage.items()}, 'WBG mismatch')
    texts = [document_text(d) for d in docs.values()] + [q['text'] for q in queries]
    # Same block keys as v2_run.matrix, strictly read-only even on a cache miss.
    cache = root/'vectors'/f'G-{rev}-mps-64-128'
    blocks = []
    for i in range(0, len(texts), 1024):
        batch = texts[i:i+1024]
        key = digest('\n'.join(batch).encode())
        block = np.load(cache/(key+'.npy'), allow_pickle=False)
        validate(block, len(batch), width, True)
        blocks.append(block)
    vectors = np.vstack(blocks)
    require(digest(vectors.tobytes()) == VECTOR_HASH, 'Granite vector checksum')
    return docs, queries, vectors, ranks, labels, statuses, hashes
