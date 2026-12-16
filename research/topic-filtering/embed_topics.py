"""Cache normalized title embeddings using the pinned local retrieval checkpoints."""
import argparse
from importlib.metadata import version
from pathlib import Path

import numpy as np

from score import records
from split import DEST
from t0 import digest, write_json
from checkpoints import DEFAULT_CHECKPOINTS, MODELS, check_weights


def embed(root, out, code, device, batch):
    from vectors import DEPENDENCIES, SentenceTransformer, catalog_vectors, torch

    repo, revision, width, _ = MODELS[code]
    path = DEFAULT_CHECKPOINTS / revision
    hashes = check_weights(code, path)
    if device == "cpu":
        torch.set_num_threads(4)
    model = SentenceTransformer(str(path), device=device, local_files_only=True,
                                trust_remote_code=False, model_kwargs={"dtype": torch.float32})
    model.max_seq_length = 128
    model.eval()
    texts = {r["item_id"]: r["title"] for r in records(root / "items.jsonl")}
    config = dict(repo=repo, revision=revision, width=width, weights=hashes, device=device,
                  batch=batch, max_tokens=128, versions={k: version(k) for k in DEPENDENCIES})
    cache = out / "cache" / f"{code}-{digest(repr(config).encode())[:20]}.npz"
    matrix, _, unique = catalog_vectors(model, texts, cache, True, width, batch)
    folder = out / code
    folder.mkdir(parents=True, exist_ok=True)
    np.savez(folder / "titles.npz", ids=list(texts), vectors=matrix)
    write_json(folder / "model.json", dict(**config, distinct=unique,
               snapshot=digest((root / "items.jsonl").read_bytes())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("code", choices=("G", "M"))
    parser.add_argument("--root", type=Path, default=DEST)
    parser.add_argument("--out", type=Path, default=DEST / "t2")
    parser.add_argument("--device", choices=("cpu", "mps"), default="mps")
    parser.add_argument("--batch", type=int, default=64)
    args = parser.parse_args()
    embed(args.root, args.out, args.code, args.device, args.batch)
