"""Multilabel cosine KNN and one binary logistic classifier per topic."""
import argparse
from pathlib import Path

import numpy as np
from scipy.special import expit, softmax
import sklearn
from sklearn.linear_model import LogisticRegression

from split import DEST
from score import records
from t0 import load, write_csv, write_json
from t2 import PILOT, project, run

NEIGHBORS = (5, 15)
TEMPERATURE = .05
ALPHA = .1


def knn(x, build, train, k):
    """Vote with softmax cosine weights. Never count a build row as its own neighbor."""
    if not 0 < k < len(build):
        raise ValueError("Need more build examples than neighbors")
    scores = x @ x[build].T
    scores[build, np.arange(len(build))] = -np.inf
    nearest = np.argsort(-scores, axis=1, kind="stable")[:, :k]
    weights = softmax(np.take_along_axis(scores, nearest, axis=1) / TEMPERATURE, axis=1)
    return np.einsum("ij,ijk->ik", weights, train[nearest])


def logistic(x, build, train, balanced):
    coefficients, biases = [], []
    penalty = ({"alpha": ALPHA} if "alpha" in LogisticRegression().get_params()
               else {"C": 1 / ALPHA})
    for y in train.T:
        if not y.any() or y.all():
            raise ValueError("Each topic needs positive and negative build examples")
        model = LogisticRegression(**penalty, class_weight="balanced" if balanced else None,
                                   solver="lbfgs", max_iter=1000, tol=1e-7)
        model.fit(x[build], y)
        coefficients.append(model.coef_[0])
        biases.append(model.intercept_[0])
    weights = np.stack(coefficients)
    bias = np.array(biases)
    return expit(x @ weights.T + bias), weights, bias


def classifiers(rows, raw, build, train):
    x, origin = project(raw, build, True)
    support = {"shared": train.sum(axis=0).tolist()}
    ids = [rows[i]["item_id"] for i in build]
    for k in NEIGHBORS:
        values = knn(x, build, train, k)
        yield f"knn-{k}", values, support, "model.npz", dict(
            origin=origin, ids=ids, vectors=x[build], labels=train, k=k, temperature=TEMPERATURE)
    for balanced in (False, True):
        values, weights, bias = logistic(x, build, train, balanced)
        mode = "logistic-balanced" if balanced else "logistic"
        yield mode, values, support, "model.npz", dict(
            origin=origin, ids=ids, weights=weights, bias=bias, balanced=balanced, alpha=ALPHA)


def compare_errors(out):
    def errors(method):
        return {r["item_id"] for r in records(out / method / "evaluation/errors.jsonl")}

    baseline = errors("T0")
    rows = []
    for folder in sorted(out.glob("?-*")):
        current = errors(folder.name)
        rows.append(dict(method=folder.name, corrected=len(baseline - current),
                         regressed=len(current - baseline), both_wrong=len(baseline & current)))
    write_csv(out / "changes-vs-t0.csv", rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=DEST)
    parser.add_argument("--embeddings", type=Path)
    parser.add_argument("--out", type=Path, default=DEST / "t3/pilot-v2")
    parser.add_argument("--review", type=Path, default=PILOT)
    args = parser.parse_args()
    run(args.root, args.embeddings or args.root / "t2", args.out, args.review, classifiers, "T3")
    compare_errors(args.out)
    manifest = args.out / "run.json"
    write_json(manifest, dict(**load(manifest), sklearn=sklearn.__version__, centered=True,
                               neighbors=NEIGHBORS, temperature=TEMPERATURE, alpha=ALPHA))
