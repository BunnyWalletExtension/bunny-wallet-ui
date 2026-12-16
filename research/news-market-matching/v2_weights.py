"""Replay frozen V2 and vary only lexical weights, with a separate name reranking control."""
import argparse
from pathlib import Path

from benchmark import save_lines
from checkpoints import MODELS
from collect import digest, write_json
from entity_rank import ALIAS_WEIGHT, TERM_BOOST, WEIGHTS, Engine, similarity
from entity_signals import extract
from retrieve import RESULTS, RRF_K, document_text, load, load_pilot, rrf
from stage4 import baseline, dense_hits
from v2_collect import V2
from v2_controls import CASES
from v2_review import boost
from v2_run import matrix
from verify_run import require, verify


def names_only(ids, query, signals):
    # Single-list reciprocal rank preserves original order in the absence of matches.
    # Keyword has no numeric similarity, so use the same scale for all four controls.
    def score(pair):
        rank, doc = pair
        overlap = similarity(query.entities, signals[doc].entities)
        return -(1 + WEIGHTS['entity'] * overlap) / (RRF_K + rank)
    return [doc for _, doc in sorted(enumerate(ids, 1), key=score)]


def ids(hits):
    return [hit['doc_id'] for hit in hits[:RESULTS]]


def rank(root, output):
    require(not output.exists() or not any(output.iterdir()), 'Choose an empty output folder')
    verify(root/'run', root)
    docs, snapshots, queries, hashes = load_pilot(root)
    source = load(root/'run/manifest.json')
    engine = Engine(docs)
    require(list(docs) == engine.ids and list(snapshots.values()) == [engine.ids], 'V2 order')
    require(source['max_length'] == 128, 'Wrong token limit')
    texts = [document_text(d) for d in docs.values()] + [q['text'] for q in queries]
    probes = [dict(topic=t, text=s, targets=targets) for t, targets, s in CASES]
    reference = load(root/'controls/event-ranks.json')
    require(len(reference) == len(probes), 'Control count')
    for q, ref in zip(probes, reference):
        require(all(q[k] == ref[k] for k in q), 'Changed control')
    batch = queries + probes
    features = [extract(q['text']) for q in batch]
    lexical = [engine.lexical(q['text'], f) for q, f in zip(batch, features)]
    ranks = [dict(B=ids(old), WB=ids(new)) for old, new in lexical]
    words = baseline(root, 'K')
    for q, row, f in zip(queries, ranks, features):
        row['K'] = words[q['_id']]
        row['K+name'] = names_only(row['K'], f, engine.signals)
    for code in 'GRM':
        require(source['models'][code] == list(MODELS[code]), 'Wrong encoder revision')
        args = source['device'], source['batch_size']
        vectors = matrix(root, code, texts, *args)
        tests = matrix(root, code, [q['text'] for q in probes], *args)
        catalog = vectors[:len(docs)]
        # Keep the same matrix multiplication batches and tie-breaking as the original run.
        hits = list(dense_hits(engine.ids, catalog, vectors[len(docs):]))
        hits.extend(dense_hits(engine.ids, catalog, tests))
        for row, dense, (old, new), f in zip(ranks, hits, lexical, features, strict=True):
            row[code] = ids(dense)
            row[code+'+name'] = names_only(row[code], f, engine.signals)
            row['B'+code] = ids(rrf(old, dense))
            row['WB'+code] = ids(rrf(new, dense))
    for method in source['methods']:
        original = baseline(root, method)
        for q, row in zip(queries, ranks):
            require(row[method] == original[q['_id']], 'Changed '+method+' '+q['_id'])
    records = []
    for q, row in zip(queries, ranks):
        row.update({m+'+topic': boost(d, q, docs) for m, d in row.items()})
        records.append(dict(query_id=q['_id'], topic=q['topic'], ranks=row))
    controls = []
    for q, row, ref in zip(probes, ranks[len(queries):], reference, strict=True):
        event_ranks = {}
        for m, keys in row.items():
            events = list(dict.fromkeys(docs[k]['event_ticker'] for k in keys))
            pos = next((i for i, event in enumerate(events, 1) if event in q['targets'].split()), None)
            if m in ref:
                require(pos == ref[m], 'Changed control '+m)
            event_ranks[m] = pos
        controls.append(dict(**q, rank=event_ranks))
    output.mkdir(parents=True, exist_ok=True)
    save_lines(output/'rankings.jsonl', records)
    save_lines(output/'controls.jsonl', controls)
    write_json(output/'manifest.json', dict(
        dataset=hashes, source_run=source['ranking_sha256'], models=source['models'],
        terms=TERM_BOOST, alias_weight=ALIAS_WEIGHT, name_weight=WEIGHTS['entity'],
        rrf=source['rrf'], queries=len(queries), documents=len(docs), controls=len(controls),
        scripts={s:digest(Path(__file__).with_name(s).read_bytes()) for s in
                 ('v2_weights.py','stage4.py','entity_rank.py','entity_signals.py','retrieve.py',
                  'v2_review.py','v2_run.py','v2_controls.py')},
        checksums={s:digest((output/s).read_bytes()) for s in ('rankings.jsonl','controls.jsonl')}))
    print('Replayed all V2 rankings and controls:', output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=V2)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    rank(args.root, args.output or args.root/'weights')
