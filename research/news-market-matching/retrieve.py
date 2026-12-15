"""Run keyword, English BM25, dense retrieval and RRF on identical pilot snapshots."""
import argparse
import json
import math
import platform
import resource
import subprocess
import time
from collections import Counter, defaultdict
from pathlib import Path
import re

from build import DATA, clean, digest, load
from checkpoints import DEFAULT_CHECKPOINTS, MODELS
from collect import now, write_json

RESULTS = 30
BRANCH_DEPTH = 50
RRF_K = 60
BM25_K1 = 1.2
BM25_B = 0.75
METHODS = ('K', 'B', 'G', 'BG', 'R', 'BR', 'M', 'BM')
TOKEN = re.compile(
    r'(?<![a-z0-9])h\s*\.\s*r\s*\.|(?:>=|<=|≥|≤|[=<>])|'
    r'(?<![\d.])[-+]?(?:\d+(?:[.,]\d+)*|\.\d+)\s*(?:%|bps\b|bp\b)?|'
    r'[a-z]+(?:[’\x27][a-z]+)?'
)
URL = re.compile(r'https?://\S+', re.I)


def tokens(value):
    words = []
    value = value.lower().replace('−', '-').replace('–', '-')
    for match in TOKEN.finditer(URL.sub(' ', value)):
        token = re.sub(r'\s+', '', match[0])
        token = {'≤': '<=', '≥': '>='}.get(token, token)
        if token.endswith('bp') and token[:-2].lstrip('+-').isdigit():
            token += 's'
        words.append(token)
    return words


def ranked(scores, limit):
    return [{'doc_id': doc_id, 'score': float(score)}
            for doc_id, score in sorted(scores.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]]


class BM25:
    def __init__(self, doc_ids, counts):
        self.postings = defaultdict(list)
        lengths = {doc_id: sum(counts[doc_id].values()) for doc_id in doc_ids}
        self.n = len(lengths)
        avg_length = sum(lengths.values()) / self.n if self.n else 0
        for doc_id in doc_ids:
            denominator = BM25_K1 * (1 - BM25_B + BM25_B * lengths[doc_id] / avg_length) if avg_length else BM25_K1
            for token, freq in counts[doc_id].items():
                contribution = freq * (BM25_K1 + 1) / (freq + denominator)
                self.postings[token].append((doc_id, contribution))

    def search(self, text):
        scores = defaultdict(float)
        matches = defaultdict(list)
        for term in dict.fromkeys(tokens(text)):
            rows = self.postings.get(term, ())
            df = len(rows)
            if not df:
                continue
            idf = math.log1p((self.n - df + .5) / (df + .5))
            for doc_id, contribution in rows:
                scores[doc_id] += idf * contribution
                matches[doc_id].append(term)
        return [dict(hit, terms=matches[hit['doc_id']]) for hit in ranked(scores, BRANCH_DEPTH)]


def rrf(bm25, dense):
    contributions = defaultdict(dict)
    for branch, hits in (('bm25', bm25), ('dense', dense)):
        for rank, hit in enumerate(hits[:BRANCH_DEPTH], 1):
            contributions[hit['doc_id']][branch] = dict(rank=rank, score=hit['score'])
    scores = {doc_id: sum(1 / (RRF_K + h['rank']) for h in branches.values())
              for doc_id, branches in contributions.items()}
    return [dict(hit, branches=contributions[hit['doc_id']]) for hit in ranked(scores, RESULTS)]


def read_jsonl(path):
    with path.open(encoding='utf-8') as source:
        return [json.loads(line) for line in source if line.strip()]


def index_rows(rows, key):
    mapped = {row[key]: row for row in rows}
    if len(mapped) != len(rows):
        raise ValueError(f'Duplicate {key}')
    return mapped


def load_pilot(data_dir):
    files = ('corpus.jsonl', 'snapshots.jsonl', 'queries.jsonl', 'reread.jsonl')
    manifest = load(data_dir / 'manifest.json')
    hashes = {name: digest((data_dir / name).read_bytes()) for name in files}
    if any(value != manifest['output_sha256'][name] for name, value in hashes.items()):
        raise ValueError('Pilot checksum mismatch. Rebuild the dataset before retrieval.')
    corpus = index_rows(read_jsonl(data_dir / files[0]), '_id')
    snapshots = index_rows(read_jsonl(data_dir / files[1]), 'snapshot_id')
    queries = list(index_rows(
        read_jsonl(data_dir / files[2]) + read_jsonl(data_dir / files[3]), '_id').values())
    used = {}
    for query in queries:
        if query['language'] != 'en' or not clean(query['text']):
            raise ValueError(f"Invalid English query {query['_id']}")
        key = query['snapshot_id']
        if key not in used:
            snapshot = snapshots[key]
            ids = sorted(snapshot['doc_ids'])
            if len({corpus[i]['ticker'] for i in ids}) != len(ids):
                raise ValueError(f'Duplicate ticker in {key}')
            used[key] = ids
    kept = {i: corpus[i] for i in sorted({i for ids in used.values() for i in ids})}
    return kept, used, queries, hashes


def keyword(corpus, snapshots, queries):
    documents = {key: dict(ticker=key, title=row['title'], closeAt=row['close_at'])
                 for key, row in corpus.items()}
    request = dict(documents=documents, queries=[
        dict(id=q['_id'], text=q['text'], candidates=snapshots[q['snapshot_id']]) for q in queries
    ])
    raw = subprocess.check_output(['node', str(Path(__file__).with_name('keyword.mjs'))],
                                  input=json.dumps(request).encode())
    return index_rows(json.loads(raw), 'id')


def document_text(doc):
    return clean(doc['title'] + ' ' + doc['text'])


def percentile(numbers, quantile):
    return sorted(numbers)[math.ceil(len(numbers) * quantile) - 1] if numbers else None


def ms_since(start):
    return (time.perf_counter() - start) * 1000


def write_run(folder, method, queries, corpus, snapshots, rows):
    results = []
    for q in queries:
        hits, elapsed = rows[q['_id']]
        hits = [dict(hit, rank=rank, ticker=corpus[hit['doc_id']]['ticker'])
                for rank, hit in enumerate(hits[:RESULTS], 1)]
        results.append(dict(query_id=q['_id'], track=q['track'], snapshot_id=q['snapshot_id'],
                            as_of=q['as_of'], candidates=len(snapshots[q['snapshot_id']]),
                            elapsed_ms=elapsed, results=hits))
    with (folder / f'{method}.jsonl').open('w', encoding='utf-8') as stream:
        for row in results:
            print(json.dumps(row, ensure_ascii=False, allow_nan=False), file=stream)
    summary = {}
    for track in sorted({q['track'] for q in queries}):
        group = [row for row in results if row['track'] == track]
        summary[track] = dict(queries=len(group), empty=sum(not r['results'] for r in group),
                              p50_ms=percentile([r['elapsed_ms'] for r in group], .5),
                              p95_ms=percentile([r['elapsed_ms'] for r in group], .95))
    return summary


def run(args):
    corpus, snapshots, queries, hashes = load_pilot(args.data)
    folder = args.output or args.data / 'runs' / now().replace(':', '')
    folder.mkdir(parents=True, exist_ok=False)
    methods = tuple(dict.fromkeys(args.methods))
    stats = {}
    model_stats = {}
    texts = {doc_id: document_text(doc) for doc_id, doc in corpus.items()}
    counts = {doc_id: Counter(tokens(body)) for doc_id, body in texts.items()}
    init_index = time.perf_counter()
    indexes = {key: BM25(ids, counts) for key, ids in snapshots.items()}
    index_ms = ms_since(init_index)
    lexical = {}
    for query in queries:
        start = time.perf_counter()
        lexical[query['_id']] = (indexes[query['snapshot_id']].search(query['text']), ms_since(start))
    if 'K' in methods:
        current = keyword(corpus, snapshots, queries)
        stats['K'] = write_run(folder, 'K', queries, corpus, snapshots, {
            key: (row['results'], row['elapsed_ms']) for key, row in current.items()
        })
    if 'B' in methods:
        stats['B'] = write_run(folder, 'B', queries, corpus, snapshots, lexical)
    for model_code in MODELS:
        hybrid = 'B' + model_code
        if model_code not in methods and hybrid not in methods:
            continue
        from vectors import search_model
        print(f'{model_code} started', flush=True)
        dense, model_stats[model_code] = search_model(
            model_code, texts, snapshots, queries, args.checkpoints, args.data / 'vectors',
            args.device, args.batch_size, BRANCH_DEPTH)
        if model_code in methods:
            stats[model_code] = write_run(folder, model_code, queries, corpus, snapshots, dense)
        if hybrid in methods:
            combined = {}
            for key, (dense_hits, dense_ms) in dense.items():
                lexical_hits, lexical_ms = lexical[key]
                start = time.perf_counter()
                combined[key] = (rrf(lexical_hits, dense_hits), lexical_ms + dense_ms + ms_since(start))
            stats[hybrid] = write_run(folder, hybrid, queries, corpus, snapshots, combined)
        print(f'{model_code} completed', flush=True)

    write_json(folder / 'manifest.json', dict(
        dataset=hashes, methods=list(stats), index_build_ms=index_ms,
        code_sha256={name: digest(Path(__file__).with_name(name).read_bytes())
                     for name in ('retrieve.py', 'keyword.mjs', 'vectors.py', 'checkpoints.py')},
        bm25=dict(k1=BM25_K1, b=BM25_B), rrf=dict(k=RRF_K, depth=BRANCH_DEPTH),
        limit=RESULTS, rows=len(queries), distinct_sources=len({q['source_id'] for q in queries}),
        corpus=len(corpus), snapshots=len(snapshots), stats=stats, models=model_stats,
        system=platform.platform(), python=platform.python_version(),
        node=subprocess.check_output(['node', '--version'], text=True).strip() if 'K' in methods else None,
        process_max_rss_bytes=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss *
        (1 if platform.system() == 'Darwin' else 1024),
        ranking_sha256={method: digest((folder / f'{method}.jsonl').read_bytes()) for method in stats}))
    print(folder, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, default=DATA)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--checkpoints', type=Path, default=DEFAULT_CHECKPOINTS)
    parser.add_argument('--methods', nargs='+', choices=METHODS, default=METHODS)
    parser.add_argument('--device', choices=['cpu', 'mps'], default='cpu')
    parser.add_argument('--batch-size', type=int, default=16)
    args = parser.parse_args()
    if args.batch_size < 1:
        parser.error('Batch size must be positive')
    run(args)
