"""Score a complete blind review. Separate random V2 samples from diagnostics."""
import argparse
from collections import defaultdict
import csv
import json
from pathlib import Path

from t0 import TOPICS, OUT, save_lines, write_csv


def parse(value):
    if value == "unknown":
        return None
    if value == "none":
        return set()
    labels = [s.strip() for s in value.split("|")]
    if len(set(labels)) != len(labels) or set(labels) - set(TOPICS):
        raise ValueError(f"Invalid or missing labels: {value!r}")
    return set(labels)


def ratio(a, b):
    return round(a / b, 6) if b else None


def metrics(group):
    scored = [(gold, pred) for gold, pred in group if gold is not None]
    details = []
    counts = []
    for topic in TOPICS:
        support = sum(topic in g for g, _ in scored)
        predicted = sum(topic in p for _, p in scored)
        tp = sum(topic in g and topic in p for g, p in scored)
        counts.append((support, predicted, tp))
        details.append(dict(topic=topic, support=support, predicted=predicted, tp=tp,
                            precision=ratio(tp, predicted), recall=ratio(tp, support),
                            f1=ratio(2 * tp, support + predicted)))
    actual, guesses, correct = map(sum, zip(*counts))
    fs = [2 * t / (a + p) for a, p, t in counts if a + p]
    return dict(total=len(group), scored=len(scored), unknown_review=len(group)-len(scored),
                unknown_prediction=ratio(sum(not p for _, p in group), len(group)),
                exact=ratio(sum(g == p for g, p in scored), len(scored)),
                micro_f1=ratio(2 * correct, actual + guesses),
                macro_f1=ratio(sum(fs), len(fs)), topics=len(fs)), details


def records(path):
    with path.open() as f:
        yield from map(json.loads, f)


def score(root, review, out, predictions=None):
    queue = {q["review_id"]: q for q in records(root / "queue.jsonl")}
    paths = [predictions] if predictions else [root / f"{kind}.jsonl" for kind in ("market", "news")]
    items = {r["item_id"]: r for path in paths for r in records(path)}
    groups = defaultdict(list)
    errors = []
    with review.open(encoding="utf-8-sig", newline="") as f:
        for line in csv.DictReader(f):
            uid = line["review_id"]
            if uid not in queue:
                raise ValueError(f"Unexpected or duplicate id {uid}")
            q = queue.pop(uid)
            row = items[q["item_id"]]
            gold = parse(line["labels"].strip())
            pred = set(row["secondary"])
            if row["primary"]:
                pred.add(row["primary"])
            groups[row["source"], q["arm"]].append((gold, pred))
            if gold is not None and gold != pred:
                errors.append(dict(item_id=row["item_id"], title=row["title"], arm=q["arm"],
                                   source=row["source"], missing=sorted(gold-pred),
                                   extra=sorted(pred-gold)))
    if queue:
        raise ValueError(f"Missing {len(queue)} reviews")
    summary, topics = [], []
    for (source, arm), pairs in sorted(groups.items()):
        overall, details = metrics(pairs)
        summary.append(dict(source=source, arm=arm, **overall))
        topics.extend(dict(source=source, arm=arm, **d) for d in details)
    out.mkdir(parents=True, exist_ok=False)
    write_csv(out / "scores.csv", summary)
    write_csv(out / "topics.csv", topics)
    save_lines(out / "errors.jsonl", errors)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("review", type=Path)
    parser.add_argument("--root", type=Path, default=OUT)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--predictions", type=Path)
    args = parser.parse_args()
    score(args.root, args.review, args.out, args.predictions)
