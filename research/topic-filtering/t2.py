"""Compare shared and type-specific centroids with group-held-out dev calibration."""
import argparse
import csv
from pathlib import Path

import numpy as np

from score import metrics, parse, records, score
from split import DEST
from t0 import TOPICS, digest, key, load, save_lines, write_csv, write_json

PILOT = Path(__file__).with_name("pilot-ai.csv")
MIN_SUPPORT = 3


def reviewed(rows, path):
    eligible = {key(r["item_id"]): i for i, r in enumerate(rows) if r["split"] in ("build", "dev")}
    labels = {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        for record in csv.DictReader(f):
            uid = record["review_id"]
            if uid not in eligible:
                continue
            i = eligible[uid]
            if i in labels:
                raise ValueError(f"Repeated review {uid}")
            labels[i] = parse(record["labels"].strip())
    return labels


def normalize(x):
    norms = np.linalg.norm(x, axis=1, keepdims=True)
    if not np.isfinite(norms).all() or (norms == 0).any():
        raise ValueError("Invalid or zero vector")
    return x / norms


def centers(x, y, fallback=None):
    # A multi-label sample contributes equally to every positive class.
    counts = y.sum(axis=0)
    sums = y.T @ x
    if (counts == 0).any():
        if fallback is None:
            raise ValueError("Missing build examples for at least one topic")
        sums[counts == 0] = fallback[counts == 0]
    return normalize(sums), counts


def project(x, build, centered):
    origin = x[build].mean(axis=0) if centered else np.zeros(x.shape[1])
    return (normalize(x - origin) if centered else x), origin


def similarities(rows, x, build, y, separate):
    pooled, counts = centers(x[build], y)
    banks = {"shared": pooled}
    support = {"shared": counts.tolist()}
    if not separate:
        return x @ pooled.T, banks, support
    scores = np.empty((len(x), y.shape[1]))
    for kind in ("news", "market"):
        mask = np.array([r["item_type"] == kind for r in rows])
        chosen = mask[build]
        bank, counts = centers(x[build[chosen]], y[chosen], pooled)
        scores[mask] = x[mask] @ bank.T
        banks[kind], support[kind] = bank, counts.tolist()
    return scores, banks, support


def best_threshold(values, truth):
    # Evaluate only complete tie groups, prefer higher thresholds on ties.
    order = np.argsort(-values, kind="stable")
    ranked = values[order]
    ends = np.flatnonzero(np.r_[ranked[1:] != ranked[:-1], True])
    hits = truth[order].cumsum()[ends]
    f1 = 2 * hits / (truth.sum() + ends + 1)
    return float(ranked[ends[f1.argmax()]])


def calibrate(values, truth):
    if not truth.any():
        raise ValueError("No positive labels available for calibration")
    common = best_threshold(values.ravel(), truth.ravel())
    limits = np.array([best_threshold(v, y) if y.sum() >= MIN_SUPPORT else common
                       for v, y in zip(values.T, truth.T)])
    return limits, common


def vote_calibration(values, truth):
    # A cutoff of zero would admit topics without a single supporting neighbor.
    limits, pooled = calibrate(values, truth)
    minimum = max(pooled, np.nextafter(0., 1.))
    return np.where(limits > 0, limits, minimum), pooled


def crossfit(values, truth, groups, fit=calibrate):
    limits = np.empty_like(values, dtype=float)
    for group in sorted(set(groups)):
        held = groups == group
        limits[held] = fit(values[~held], truth[~held])[0]
    return limits


def prediction(row, scores, limits, version):
    labels = [TOPICS[i] for i in np.argsort(-scores, kind="stable") if scores[i] >= limits[i]]
    return dict(item_id=row["item_id"], item_type=row["item_type"], source=row["source"],
                title=row["title"], split=row["split"], primary=labels[0] if labels else None,
                secondary=labels[1:], subtopic=None, topic_scores=dict(zip(TOPICS, map(float, scores))),
                status="classified" if labels else "unknown", version=version)


def matrix(labels, indices):
    return np.array([[t in labels[i] for t in TOPICS] for i in indices], dtype=bool)


def centroid_models(rows, raw, build, train):
    for mode in ("shared", "separate", "centered-shared", "centered-separate"):
        x, origin = project(raw, build, mode.startswith("centered"))
        values, banks, support = similarities(rows, x, build, train, mode.endswith("separate"))
        yield mode, values, support, "centroids.npz", dict(origin=origin, **banks)


def run(root, embeddings, out, review, models=centroid_models, stage="T2"):
    rows = list(records(root / "items.jsonl"))
    labels = reviewed(rows, review)
    build, dev = [np.array([i for i in labels if labels[i] is not None and rows[i]["split"] == arm],
                           dtype=int) for arm in ("build", "dev")]
    groups = np.array([rows[i]["group"] for i in dev])
    if len(set(groups)) < 2 or set(groups) & {rows[i]["group"] for i in build}:
        raise ValueError("Need disjoint build and dev groups and at least two dev groups")
    train, truth = matrix(labels, build), matrix(labels, dev)
    snapshot = digest((root / "items.jsonl").read_bytes())
    out.mkdir(parents=True, exist_ok=False)
    write_json(out / "run.json", dict(snapshot=snapshot, labels=digest(review.read_bytes()),
               topics=TOPICS, min_support=MIN_SUPPORT, build=len(build), dev=len(dev)))
    queue = [dict(item_id=rows[i]["item_id"], arm="dev", review_id=key(rows[i]["item_id"]))
             for i in labels if rows[i]["split"] == "dev"]
    save_lines(out / "queue.jsonl", queue)
    write_csv(out / "dev.csv", [dict(review_id=key(rows[i]["item_id"]),
              labels="unknown" if gold is None else "|".join(sorted(gold)) or "none")
              for i, gold in labels.items() if rows[i]["split"] == "dev"])
    report, diagnostics = [], []

    def evaluate(name, path):
        folder = out / name / "evaluation"
        score(out, out / "dev.csv", folder, path)
        with (folder / "scores.csv").open(encoding="utf-8-sig") as f:
            report.extend(dict(method=name, **r) for r in csv.DictReader(f))
        by_id = {r["item_id"]: r for r in records(path) if r["split"] == "dev"}
        pairs = []
        for i, gold in labels.items():
            if rows[i]["split"] == "dev":
                p = by_id[rows[i]["item_id"]]
                pairs.append((gold, set(p["secondary"]) | ({p["primary"]} if p["primary"] else set())))
        report.append(dict(method=name, source="All", arm="dev", **metrics(pairs)[0]))

    evaluate("T0", root / "items.jsonl")
    evaluate("T1", root / "t1/predictions.jsonl")
    for code in ("G", "M"):
        model = embeddings / code
        config = load(model / "model.json")
        if config["snapshot"] != snapshot:
            raise ValueError("Embedding snapshot mismatch")
        with np.load(model / "titles.npz", allow_pickle=False) as archive:
            if archive["ids"].tolist() != [r["item_id"] for r in rows]:
                raise ValueError("Embedding order mismatch")
            raw = normalize(archive["vectors"].astype(float))
        for mode, values, support, filename, params in models(rows, raw, build, train):
            name = f"{code}-{mode}"
            folder = out / name
            folder.mkdir()
            fit = vote_calibration if mode.startswith("knn-") else calibrate
            limits, common = fit(values[dev], truth)
            held = crossfit(values[dev], truth, groups, fit)
            np.savez(folder / filename, **params)
            predicted = values[dev] >= held
            diagnostics.append(dict(method=name, scored=len(dev), positives=int(truth.sum()),
                top1_hits=int(truth[np.arange(len(dev)), values[dev].argmax(axis=1)].sum()),
                predicted=int(predicted.sum()), correct=int((truth & predicted).sum()),
                extra=int((~truth & predicted).sum()), missed=int((truth & ~predicted).sum())))
            write_json(folder / "thresholds.json", dict(model=config, build_support=support,
                       topics=TOPICS, dev_support=truth.sum(axis=0).tolist(), pooled=common,
                       thresholds=dict(zip(TOPICS, limits.tolist()))))
            version = f"{stage}-{name}-v1"
            save_lines(folder / "predictions.jsonl", (
                prediction(r, s, limits, version) for r, s in zip(rows, values)))
            # Separate files prevent scoring the threshold-fitting rows in sample.
            folds = dict(zip(groups, held))
            save_lines(folder / "dev-held-out.jsonl", (
                prediction(r, values[i], folds.get(r["group"], limits), version + "-held-out")
                for i, r in enumerate(rows) if i in labels and r["split"] == "dev"))
            evaluate(name, folder / "dev-held-out.jsonl")
    write_csv(out / "comparison.csv", report)
    write_csv(out / "diagnostics.csv", diagnostics)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=DEST)
    parser.add_argument("--embeddings", type=Path, default=DEST / "t2")
    parser.add_argument("--out", type=Path, default=DEST / "t2/pilot-v1")
    parser.add_argument("--review", type=Path, default=PILOT)
    args = parser.parse_args()
    run(args.root, args.embeddings, args.out, args.review)
