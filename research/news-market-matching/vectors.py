"""Encode immutable catalog text, then search exact vectors within a snapshot."""
from importlib.metadata import version
from pathlib import Path
from tempfile import NamedTemporaryFile
import time

import numpy as np
import torch
from sentence_transformers import SentenceTransformer

from checkpoints import MODELS, check_weights
from collect import digest

MAX_LENGTH = 512
DEPENDENCIES = ('sentence-transformers', 'transformers', 'torch', 'numpy')


def encode(model, texts, normalized, batch_size):
    vectors = model.encode(texts, normalize_embeddings=normalized, batch_size=batch_size,
                           convert_to_numpy=True, show_progress_bar=len(texts) > batch_size)
    return np.ascontiguousarray(vectors, dtype=np.float32)


def validate(vectors, rows, dimension, normalized):
    if vectors.dtype != np.float32 or vectors.shape != (rows, dimension) or not np.isfinite(vectors).all():
        raise ValueError(f'Invalid embedding matrix {vectors.dtype} {vectors.shape}')
    norms = np.linalg.norm(vectors, axis=1)
    if (norms <= 0).any() or (normalized and not np.allclose(norms, 1, atol=1e-4)):
        raise ValueError('Invalid vector norms')


def catalog_vectors(model, texts, path, normalized, dimension, batch_size):
    keys = {doc_id: digest(body.encode()) for doc_id, body in texts.items()}
    unique = {keys[doc_id]: body for doc_id, body in texts.items()}
    cached = {}
    if path.is_file():
        with np.load(path, allow_pickle=False) as archive:
            hashes, matrix = archive['keys'], archive['matrix']
        validate(matrix, len(hashes), dimension, normalized)
        if len(set(hashes)) != len(hashes):
            raise ValueError(f'Duplicate cache entries in {path}')
        cached = dict(zip(hashes, matrix))
    missing = [key for key in unique if key not in cached]
    # Commit complete groups so an interruption only costs the current group.
    group_size = 16 * batch_size
    for start in range(0, len(missing), group_size):
        group = missing[start:start + group_size]
        encoded = encode(model, [unique[key] for key in group], normalized, batch_size)
        validate(encoded, len(group), dimension, normalized)
        cached.update(zip(group, encoded))
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            np.savez(tmp, keys=np.array(list(cached)), matrix=np.stack(list(cached.values())))
        Path(tmp.name).replace(path)
        print(f'{path.stem[0]} saved {start + len(group)}/{len(missing)} vectors', flush=True)
    matrix = np.stack([cached[key] for key in keys.values()]) if keys else np.empty((0, dimension), np.float32)
    return matrix, len(missing), len(unique)


def exact_search(matrix, vector, doc_ids, depth):
    # doc_ids is already sorted, so stable sorting also applies the documented tie break.
    scores = np.einsum('ij,j->i', matrix, vector)
    indices = np.argsort(-scores, kind='stable')[:depth]
    return [dict(doc_id=doc_ids[i], score=float(scores[i])) for i in indices]


def truncation_count(model, texts):
    tokenizer = model.tokenizer
    count = 0
    for start in range(0, len(texts), 128):
        lengths = tokenizer(texts[start:start+128], truncation=False, return_length=True,
                            verbose=False)['length']
        count += sum(n > MAX_LENGTH for n in lengths)
    return count


def search_model(code, texts, snapshots, queries, root, cache, device, batch_size, depth):
    from retrieve import URL, ms_since
    repo, revision, dimension, normalized = MODELS[code]
    path = root / revision
    if not (path / 'download.json').is_file():
        raise ValueError(f'Checkpoint {code} is missing or incomplete. Run checkpoints.py {code}.')
    weight_hashes = check_weights(code, path)
    if device == 'mps' and not torch.backends.mps.is_available():
        raise RuntimeError('MPS unavailable. Use --device cpu.')
    if device == 'cpu':
        torch.set_num_threads(4)

    started = time.perf_counter()
    model = SentenceTransformer(str(path), device=device, local_files_only=True,
                                trust_remote_code=False, model_kwargs={'dtype': torch.float32})
    model.max_seq_length = MAX_LENGTH
    model.eval()
    if model.get_sentence_embedding_dimension() != dimension:
        raise ValueError(f'Checkpoint {code} has unexpected embedding width')
    loaded_ms = ms_since(started)
    dependency_versions = {name: version(name) for name in DEPENDENCIES}
    cache_config = repr((revision, MAX_LENGTH, normalized, device, batch_size, dependency_versions))
    path = cache / f'{code}-{digest(cache_config.encode())[:24]}.npz'
    started = time.perf_counter()
    catalog, new_vectors, distinct_texts = catalog_vectors(
        model, texts, path, normalized, dimension, batch_size)
    position = {doc_id: i for i, doc_id in enumerate(texts)}
    indexes = {key: catalog[np.array([position[i] for i in ids], dtype=np.intp)]
               for key, ids in snapshots.items()}
    index_ms = ms_since(started)
    query_texts = [' '.join(URL.sub(' ', q['text']).split()) for q in queries]
    # Warm up inference and time a single request at a time. Queries bypass the catalog cache.
    if query_texts:
        encode(model, [query_texts[0]], normalized, 1)
    results = {}
    for q, query_text in zip(queries, query_texts):
        if not query_text:
            results[q['_id']] = ([], 0)
            continue
        started = time.perf_counter()
        vector = encode(model, [query_text], normalized, 1)
        validate(vector, 1, dimension, normalized)
        key = q['snapshot_id']
        hits = exact_search(indexes[key], vector[0], snapshots[key], depth)
        results[q['_id']] = (hits, ms_since(started))
    stats = dict(repo=repo, revision=revision, device=device, dtype='float32', batch_size=batch_size,
                 width=dimension, modules=[type(layer).__name__ for layer in model],
                 max_tokens=MAX_LENGTH, similarity='cosine' if normalized else 'dot_product',
                 dependencies=dependency_versions, weight_sha256=weight_hashes, new_vectors=new_vectors,
                 distinct_catalog_texts=distinct_texts, index_cache_bytes=path.stat().st_size if path.exists() else 0,
                 load_ms=loaded_ms, index_ms=index_ms,
                 truncated_documents=truncation_count(model, list(texts.values())),
                 truncated_queries=truncation_count(model, query_texts))
    return results, stats
