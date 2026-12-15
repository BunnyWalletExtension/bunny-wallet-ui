"""Check pilot rankings against the source snapshots and an optional previous run."""
import argparse
import math
from pathlib import Path

from retrieve import DATA, METHODS, digest, index_rows, load, load_pilot, read_jsonl


def require(condition, context):
    if not condition:
        raise ValueError(context)


def read_rankings(folder, manifest, method):
    path = folder / f'{method}.jsonl'
    require(digest(path.read_bytes()) == manifest['ranking_sha256'][method], f'Checksum mismatch for {path}')
    return index_rows(read_jsonl(path), 'query_id')


def check_fusion(hit, manifest, branches, where):
    components = hit['branches']
    require(components and components.keys() <= branches.keys(), where)
    score = 0
    for name, component in components.items():
        rank = component['rank']
        require(1 <= rank <= manifest['rrf']['depth'], where)
        if rank <= manifest['limit']:
            source = branches[name]
            require(rank <= len(source), where)
            require(source[rank-1]['doc_id'] == hit['doc_id'], where)
            require(source[rank-1]['score'] == component['score'], where)
        score += 1 / (manifest['rrf']['k'] + rank)
    require(math.isclose(score, hit['score'], rel_tol=0, abs_tol=1e-14), where)


def verify(folder, data_dir, previous=None):
    manifest = load(folder / 'manifest.json')
    corpus, snapshots, queries, hashes = load_pilot(data_dir)
    require(manifest['dataset'] == hashes, 'Run and dataset hashes differ')
    require(set(manifest['methods']) == set(METHODS), 'Expected all eight retrieval methods')
    eligible = {key: set(ids) for key, ids in snapshots.items()}
    tables = {method: read_rankings(folder, manifest, method) for method in METHODS}
    query_ids = {q['_id'] for q in queries}
    total = 0
    for method, rows in tables.items():
        require(rows.keys() == query_ids, f'Query set mismatch for {method}')
        for q in queries:
            qid = q['_id']
            row = rows[qid]
            where = f'Check {method} for {qid}'
            require(all(row[k] == q[k] for k in ('as_of', 'track', 'snapshot_id')), where)
            allowed = eligible[q['snapshot_id']]
            require(row['candidates'] == len(allowed), where)
            hits = row['results']
            ids = {h['doc_id'] for h in hits}
            require(ids <= allowed and len(ids) == len(hits) <= manifest['limit'], where)
            if method != 'K':
                require(hits == sorted(hits, key=lambda h: (-h['score'], h['doc_id'])), where)
            for rank, hit in enumerate(hits, 1):
                require(hit['rank'] == rank and hit['ticker'] == corpus[hit['doc_id']]['ticker'], where)
                if method in ('BR', 'BG', 'BM'):
                    check_fusion(hit, manifest, {
                        'bm25': tables['B'][qid]['results'],
                        'dense': tables[method[1]][qid]['results'],
                    }, where)
            total += len(hits)
    print(f'Checked {len(tables) * len(queries)} rankings and {total} hits')
    if previous:
        prior = load(previous / 'manifest.json')
        require(prior['dataset'] == hashes, 'The earlier run used different data')
        for method in prior['methods']:
            old = read_rankings(previous, prior, method)
            require(old.keys() == query_ids, f'Previous query set mismatch for {method}')
            for key in old:
                require(tables[method][key]['results'] == old[key]['results'], f'Changed {method} for {key}')
        print(f"Identical results for {len(prior['methods']) * len(queries)} repeated rankings")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--data', type=Path, default=DATA)
    parser.add_argument('--previous', type=Path)
    options = parser.parse_args()
    verify(options.folder, options.data, options.previous)
