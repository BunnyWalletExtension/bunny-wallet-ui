"""Offline paired replay of topic filters and unchanged V2 candidate lists."""
import argparse
import csv
from pathlib import Path
from statistics import mean
import subprocess

from score import metrics, parse, records
from split import DEST
from t0 import TOPICS, V2, digest, load, save_lines, write_csv, write_json
from evaluate import score
from stage4_eval import REVIEW, compare, read_inputs
from v2_review import boost
from verify_run import require

PILOT = DEST / "t4/pilot-v3"
MODES = ("off", "v2", "multi_t0", "multi_t4")


def weights(row):
    if not row or not row["primary"]:
        return {}
    return {**dict.fromkeys(row["secondary"], .5), row["primary"]: 1.}


def rerank(hits, query, candidates):
    """Strongest shared label product. Unclassified items retain their exact slot."""
    if not query:
        return list(hits)
    scored = []
    slots = []
    for i, doc in enumerate(hits):
        labels = candidates.get(doc)
        if labels:
            bonus = max(w * labels.get(t, 0.) for t, w in query.items())
            scored.append(((i + 4) / (1 + .4 * bonus), i, doc))
            slots.append(i)
    result = list(hits)
    for slot, (_, _, doc) in zip(slots, sorted(scored)):
        result[slot] = doc
    return result


def exposed_groups(pilot, catalog):
    used = set()
    for folder in (pilot, pilot / "build-cv"):
        with (folder / "audit.csv").open(encoding="utf-8-sig") as f:
            used.update(r["item_id"] for r in csv.DictReader(f))
    groups = {r["item_id"]: r["group"] for r in records(catalog)}
    seen = {groups[uid] for uid in used}
    return {uid for uid, group in groups.items() if group in seen}


def replay(root, predicted, out, exposed):
    docs, original, _, labels, statuses, _ = read_inputs(root, root / "stage4", root / REVIEW)
    path = root / "weights/rankings.jsonl"
    manifest = load(path.parent / "manifest.json")
    require(digest(path.read_bytes()) == manifest["checksums"][path.name], "Changed V2 ranks")
    for name, sha in manifest["dataset"].items():
        require(digest((root / name).read_bytes()) == sha, "Changed " + name)
    events = {d: row["event_ticker"] for d, row in docs.items()}
    queries = {q["_id"]: q for q in records(root / "queries.jsonl")}
    ranks = {r["query_id"]: r["ranks"] for r in records(path)}
    inputs = {}
    for name, items in predicted.items():
        require((set(events.values()) | set(queries)) <= items.keys(), "Incomplete predictions")
        inputs[name] = {d: weights(items[event]) for d, event in events.items()}
    details, report, differences, sensitivity = [], [], [], []
    for base in ("BG", "WBG"):
        results, clean = {}, set()
        for uid, grades in sorted(labels.items()):
            hits = ranks[uid][base]
            require(len(set(hits)) == len(hits) == 30, "Expected 30 distinct candidates")
            if uid not in exposed and all(events[d] not in exposed for d in hits):
                clean.add(uid)
            ref = "BG" if base == "BG" else "weighted_only"
            require(hits == original[uid]["ranks"][ref], "V2 baseline mismatch")
            variants = dict(off=hits, v2=boost(hits, queries[uid], docs))
            require(variants["v2"] == ranks[uid][base + "+topic"], "Changed V2 boost")
            for name, candidates in inputs.items():
                variants["multi_" + name] = rerank(hits, weights(predicted[name][uid]), candidates)
            results[uid] = {}
            for mode, ranking in variants.items():
                require(sorted(ranking) == sorted(hits), "Candidate set changed")
                evaluated = score(ranking, grades, statuses[uid], events)
                results[uid][mode] = evaluated
                details.append(dict(base=base, no_overlap=uid in clean, query=uid, title=queries[uid]["text"], mode=mode,
                                    top3=ranking[:3], missing=[d for d in ranking[:3] if d not in grades],
                                    ndcg3=evaluated["ndcg3"], hit3=evaluated.get("hit3"),
                                    direct_known=any(grades.get(d) == 2 for d in ranking)))
        common = [uid for uid, row in results.items() if all(m["ndcg3"] is not None for m in row.values())]
        direct = [uid for uid in results if statuses[uid] == "direct"]
        judged = [uid for uid in direct if all(m["hit3"] is not None for m in results[uid].values())]
        for mode in MODES:
            values = [results[u][mode]["ndcg3"] for u in common]
            report.append(dict(base=base, mode=mode, n=len(common), ndcg3=mean(values),
                direct=len(direct), hit3_n=len(judged), hit3=sum(results[u][mode]["hit3"] for u in judged),
                known_in_30=sum(results[u][mode]["hit30"] == 1 for u in direct),
                recall30=mean(results[u][mode]["recall30_known"] for u in direct)))
            subset = [u for u in common if u in clean]
            subset_direct = [u for u in judged if u in clean]
            sensitivity.append(dict(base=base, mode=mode, n=len(subset),
                ndcg3=mean(results[u][mode]["ndcg3"] for u in subset) if subset else None,
                hit3_n=len(subset_direct), hit3=sum(results[u][mode]["hit3"] for u in subset_direct)))
            if mode != "multi_t4":
                candidate = [results[u]["multi_t4"]["ndcg3"] for u in common]
                differences.append(dict(base=base, reference=mode, **compare(candidate, values)))
    save_lines(out / "per-query.jsonl", details)
    write_csv(out / "ranking.csv", report)
    write_csv(out / "paired.csv", differences)
    write_csv(out / "no-overlap.csv", sensitivity)


def filters(pilot, out):
    summary, topics = [], []
    for split, folder in [("dev", pilot), ("build-cv", pilot / "build-cv")]:
        with (folder / "audit.csv").open(encoding="utf-8-sig") as f:
            rows = list(csv.DictReader(f))
        for method in ("T0", "market_only"):
            for source in ("All", "News", "Market", "Kalshi", "Polymarket"):
                pairs = [(parse(r["review"]), parse(r[method] or "none")) for r in rows
                         if source in ("All", r["source"]) or (source == "Market" and r["source"] != "News")]
                overall, details = metrics(pairs)
                tp = sum(d["tp"] for d in details)
                retrieved = sum(d["predicted"] for d in details)
                relevant = sum(d["support"] for d in details)
                keys = dict(split=split, source=source, method=method)
                summary.append(dict(**keys, scored=overall["scored"], tp=tp, retrieved=retrieved,
                                    relevant=relevant, precision=tp/retrieved if retrieved else None,
                                    recall=tp/relevant if relevant else None))
                topics.extend(dict(**keys, **d) for d in details)
    write_csv(out / "filter-summary.csv", summary)
    write_csv(out / "filter-topics.csv", topics)


def run(root, pilot, out, catalog):
    out.mkdir(parents=True, exist_ok=False)
    paths = {"t0": pilot / "T0/predictions.jsonl", "t4": pilot / "market_only/predictions.jsonl"}
    predicted = {k: {r["item_id"]: r for r in records(path)} for k, path in paths.items()}
    require(predicted["t0"].keys() == predicted["t4"].keys(), "Catalog mismatch")
    filters(pilot, out)
    require(digest(catalog.read_bytes()) == load(pilot / "run.json")["t3"]["snapshot"], "Changed catalog")
    replay(root, predicted, out, exposed_groups(pilot, catalog))
    write_json(out / "manifest.json", dict(topics=TOPICS, review=REVIEW,
               review_hash=digest((root / REVIEW).read_bytes()),
               predictions={k: digest(p.read_bytes()) for k, p in paths.items()}))
    subprocess.run(["node", str(Path(__file__).with_name("filter-bench.mjs")), str(out),
                    *map(str, paths.values())], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=V2)
    parser.add_argument("--pilot", type=Path, default=PILOT)
    parser.add_argument("--out", type=Path, default=DEST / "impact-v1")
    parser.add_argument("--catalog", type=Path, default=DEST / "items.jsonl")
    args = parser.parse_args()
    run(args.root, args.pilot, args.out, args.catalog)
