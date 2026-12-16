"""Compare source metadata, title signals and fixed fusion rules on the T3 dev folds."""
import argparse
from collections import Counter
from pathlib import Path

import numpy as np
from sklearn.model_selection import GroupKFold

from score import metrics, records
from split import DEST
from t0 import TOPICS, classify, digest, load, save_lines, write_csv, write_json
from t2 import PILOT, matrix, normalize, prediction, project, reviewed, vote_calibration
from t3 import knn


def rule_topics(rule):
    return [rule["topic"], *rule["secondary"]] if rule else []


def metadata(row):
    if row["source"] == "News":
        return [row["rss_topic"]] if row.get("rss_topic") else []
    tags = row.get("category") if row["source"] == "Kalshi" else " ".join(row["tags"])
    return rule_topics(classify("", tags or ""))


def topics(row):
    return [row["primary"], *row["secondary"]] if row["primary"] else []


def combine(source, regex, knn, baseline):
    """Use one vote per channel. Preserve T0 ordering on ties."""
    votes = Counter(t for labels in (source, regex, knn) for t in set(labels))
    order = list(dict.fromkeys(baseline + source + regex + knn))
    majority = sorted((t for t in order if votes[t] >= 2), key=votes.get, reverse=True)
    if baseline:
        anchored = baseline[:1] + [t for t in majority if t != baseline[0]]
    else:
        anchored = majority or knn
    return majority, anchored, votes


def predict(row, neighbor):
    source, regex = metadata(row), rule_topics(row["regex_only"])
    knn, baseline = topics(neighbor), topics(row)
    majority, anchored, votes = combine(source, regex, knn, baseline)
    channels = dict(metadata=source, regex=regex, knn=knn, T0=baseline,
                    majority=majority, anchored=anchored,
                    market_only=anchored if row["item_type"] == "market" else baseline)
    for method, labels in channels.items():
        scores = {t: int(t in labels) for t in TOPICS}
        if method in ("majority", "anchored") or (
                method == "market_only" and row["item_type"] == "market"):
            scores = {t: votes[t] / 3 for t in TOPICS}
        elif method == "knn":
            scores = neighbor["topic_scores"]
        yield method, dict(item_id=row["item_id"], source=row["source"], title=row["title"],
                           item_type=row["item_type"], split=row["split"],
                           primary=labels[0] if labels else None, secondary=labels[1:],
                           subtopic=row["subtopic"] if method == "T0" else None,
                           topic_scores=scores, status="classified" if labels else "unknown",
                           version=f"T4-{method}-v1")


def segment(source, gold):
    if gold is None:
        return "unknown"
    if not source:
        return "missing"
    if not source & gold:
        return "conflict"
    return "extra" if source - gold else "consistent"


def evaluate(out, examples):
    summary, details, changes, audit = [], [], [], []
    for row, gold, preds in examples:
        group = segment(preds["metadata"], gold)
        audit.append(dict(item_id=row["item_id"], source=row["source"], title=row["title"],
                          segment=group, review="unknown" if gold is None else "|".join(sorted(gold)) or "none",
                          **{m: "|".join(sorted(p)) for m, p in preds.items()}))
    write_csv(out / "audit.csv", audit)
    for method in examples[0][2]:
        errors = []
        for row, gold, preds in examples:
            if gold is not None and gold != preds[method]:
                errors.append(dict(item_id=row["item_id"], title=row["title"], source=row["source"],
                                   missing=sorted(gold-preds[method]), extra=sorted(preds[method]-gold)))
        save_lines(out / method / "errors.jsonl", errors)
        for source in ("All", "News", "Kalshi", "Polymarket"):
            for group in ("all", "conflict", "extra", "missing", "consistent"):
                sample = [(g, p) for r, g, p in examples if source in ("All", r["source"])
                          and group in ("all", segment(p["metadata"], g))]
                if not sample:
                    continue
                overall, per_topic = metrics([(g, p[method]) for g, p in sample])
                keys = dict(method=method, source=source, segment=group)
                summary.append(dict(**keys, **overall))
                details.extend(dict(**keys, **d) for d in per_topic)
                valid = [(g, p) for g, p in sample if g is not None]
                changes.append(dict(**keys,
                    corrected=sum(p["T0"] != g == p[method] for g, p in valid),
                    regressed=sum(p["T0"] == g != p[method] for g, p in valid),
                    both_wrong=sum(p["T0"] != g != p[method] for g, p in valid)))
    write_csv(out / "comparison.csv", summary)
    write_csv(out / "topics.csv", details)
    write_csv(out / "changes-vs-t0.csv", changes)


def nested_knn(x, y, groups):
    """Train and calibrate from scratch outside each outer test group."""
    def votes(train, queries):
        # Restrict the query pool to this fold, using only the training mean.
        block = np.concatenate([train, queries])
        fit = np.arange(len(train))
        centered, _ = project(x[block], fit, True)
        return knn(centered, fit, y[train], 5)[len(train):]

    scores = np.empty(y.shape, dtype=float)
    limits = np.empty_like(scores)
    folds = np.empty(len(y), dtype=int)
    for fold, (train, held) in enumerate(GroupKFold(5).split(x, groups=groups)):
        inner = np.empty((len(train), y.shape[1]))
        for fit, valid in GroupKFold(4).split(x[train], groups=groups[train]):
            inner[valid] = votes(train[fit], train[valid])
        limits[held] = vote_calibration(inner, y[train])[0]
        scores[held] = votes(train, held)
        folds[held] = fold
    return scores, limits, folds


def build_cv(root, rows, labels, out, snapshot):
    model = root / "t2/G"
    if load(model / "model.json")["snapshot"] != snapshot:
        raise ValueError("Granite snapshot mismatch")
    indices = [i for i in labels if rows[i]["split"] == "build" and labels[i] is not None]
    with np.load(model / "titles.npz", allow_pickle=False) as archive:
        if archive["ids"].tolist() != [r["item_id"] for r in rows]:
            raise ValueError("Granite vector order mismatch")
        x = normalize(archive["vectors"][indices].astype(float))
    groups = np.array([rows[i]["group"] for i in indices])
    scores, limits, folds = nested_knn(x, matrix(labels, indices), groups)
    out.mkdir()
    examples = []
    for j, i in enumerate(indices):
        neighbor = prediction(rows[i], scores[j], limits[j], "T4-build-cv")
        preds = {m: set(topics(p)) for m, p in predict(rows[i], neighbor)}
        examples.append((rows[i], labels[i], preds))
    for method in examples[0][2]:
        (out / method).mkdir()
    write_csv(out / "folds.csv", [dict(item_id=rows[i]["item_id"], group=groups[j],
              fold=folds[j], **dict(zip(TOPICS, limits[j]))) for j, i in enumerate(indices)])
    evaluate(out, examples)


def run(root, t3, out, review):
    manifest = load(t3 / "run.json")
    if manifest["snapshot"] != digest((root / "items.jsonl").read_bytes()) or (
            manifest["labels"] != digest(review.read_bytes())):
        raise ValueError("Use the same snapshot and review as T3")
    rows = list(records(root / "items.jsonl"))
    labels = reviewed(rows, review)
    model = t3 / "G-knn-5"
    held = {p["item_id"]: p for p in records(model / "dev-held-out.jsonl")}
    if set(held) != {rows[i]["item_id"] for i in labels if rows[i]["split"] == "dev"}:
        raise ValueError("Incomplete T3 dev folds")
    out.mkdir(parents=True, exist_ok=False)
    examples = []
    full = {}
    folds = {}
    for i, (row, neighbor) in enumerate(zip(rows, records(model / "predictions.jsonl"), strict=True)):
        uid = row["item_id"]
        if uid != neighbor["item_id"]:
            raise ValueError("T3 prediction order mismatch")
        for method, pred in predict(row, neighbor):
            full.setdefault(method, []).append(pred)
        if uid in held:
            preds = dict(predict(row, held[uid]))
            for method, pred in preds.items():
                pred["version"] += "-held-out"
                folds.setdefault(method, []).append(pred)
            examples.append((row, labels[i], {m: set(topics(p)) for m, p in preds.items()}))
    for method, predictions in full.items():
        folder = out / method
        folder.mkdir()
        save_lines(folder / "predictions.jsonl", predictions)
        save_lines(folder / "dev-held-out.jsonl", folds[method])
    evaluate(out, examples)
    build_cv(root, rows, labels, out / "build-cv", manifest["snapshot"])
    write_json(out / "run.json", dict(t3=manifest, model="G-knn-5", dev=len(examples),
               prediction_hashes={name: digest((model / name).read_bytes()) for name in
                                  ("predictions.jsonl", "dev-held-out.jsonl")}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=DEST)
    parser.add_argument("--t3", type=Path)
    parser.add_argument("--review", type=Path, default=PILOT)
    parser.add_argument("--out", type=Path, default=DEST / "t4/pilot-v3")
    args = parser.parse_args()
    run(args.root, args.t3 or args.root / "t3/pilot-v2", args.out, args.review)
