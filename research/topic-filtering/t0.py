"""Replay the frozen V2 topic rules and prepare a blind event-level audit."""
import argparse
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path
import random
import re
import sys
import unicodedata

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "news-market-matching"))
from v2_build import (TOPICS, V2, articles, classify, digest, load, market_rows,
                      read_pages, refine_market, save_lines, utc, write_json)

OUT = V2.parents[1] / "topic-filtering" / "t0-v1"
FIELDS = ("topic", "secondary", "subtopic")
SOURCES = ("News", "Kalshi", "Polymarket")


def key(text):
    return digest(text.encode())[:20]


def cluster(kind, title):
    normalized = unicodedata.normalize("NFKC", title).casefold()
    # Preserve numbers and decimal points in thresholds.
    return key(kind + "|" + " ".join(re.findall(r"\w+(?:\.\d+)?", normalized)))


def prediction(item_id, source, title, rule, **extra):
    kind = "news" if source == "News" else "market"
    primary = rule["topic"]
    labels = [primary, *rule["secondary"]]
    return dict(item_id=item_id, item_type=kind, source=source, title=title,
                cluster=cluster(kind, title), primary=primary, secondary=rule["secondary"],
                subtopic=rule["subtopic"], topic_scores={t: int(t in labels) for t in TOPICS},
                status="classified" if primary else "unknown", version="T0-v2",
                regex_only=classify(title), **extra)


def read_snapshot(root, at):
    news, contracts = {}, {}
    for name in ("capture", "feeds", "extra"):
        for page, raw in read_pages(root / name):
            if not page.get("venue"):
                for q in articles(page, raw, at):
                    news.setdefault(q["_id"], (q, page["topic"]))
                continue
            body = json.loads(raw)
            kalshi = page["venue"] == "Kalshi"
            events = body["events"] if kalshi else body
            metadata = {}
            for e in events:
                eid = "K:" + e["event_ticker"] if kalshi else "P:" + str(e["id"])
                metadata[eid] = dict(category=e.get("category"), series=e.get("series_ticker"),
                                     tags=[t["slug"] for t in e.get("tags", [])])
            for d in market_rows(page, body, at, include_unknown=True):
                if d["topic"]:
                    refine_market(d)
                contracts[d["_id"]] = (d, metadata[d["event_ticker"]])

    return news, contracts


def replay(root):
    manifest = load(root / "manifest.json")
    at = utc(manifest["as_of"])
    for name, sha in manifest["inputs"].items():
        if digest((root / name / "index.json").read_bytes()) != sha:
            raise ValueError(f"Changed input {name}")
    news, contracts = read_snapshot(root, at)

    def verify(filename, pool):
        path = root / filename
        if digest(path.read_bytes()) != manifest["output_sha256"][filename]:
            raise ValueError(f"Changed snapshot {filename}")
        ids = set()
        with path.open() as f:
            for line in f:
                old = json.loads(line)
                uid = old["_id"]
                if uid in ids or any(old[k] != pool[uid][0][k] for k in FIELDS):
                    raise ValueError(f"T0 mismatch {uid}")
                ids.add(uid)
        return ids

    queries = verify("queries.jsonl", news)
    corpus = verify("corpus.jsonl", contracts)
    yield from items(news, contracts, queries, corpus)


def items(news, contracts, queries=(), corpus=()):
    for uid, (q, topic) in news.items():
        yield prediction(uid, "News", q["text"], q, v2=uid in queries, rss_topic=topic,
                         publisher=q["publisher"], feed=q["page"], date=q["published_at"])
    groups = defaultdict(list)
    for d, meta in contracts.values():
        groups[d["venue"], d["event_ticker"]].append((d, meta))
    for (source, eid), rows in groups.items():
        rows.sort(key=lambda r: (r[0]["_id"] not in corpus, r[0]["_id"]))
        first, meta = rows[0]
        children = [dict(id=d["_id"], title=d["title"], v2=d["_id"] in corpus,
                         override={k: d[k] for k in FIELDS}
                         if any(d[k] != first[k] for k in FIELDS) else None)
                    for d, _ in rows]
        yield prediction(eid, source, first["event"], first, v2=children[0]["v2"],
                         date=first["observed_at"], contracts=children,
                         first_open=min(utc(d["open_at"]) for d, _ in rows).isoformat(), **meta)


def sample(rows, n, seed):
    rng = random.Random(seed)
    selected, seen = [], set()
    for source in SOURCES:
        pool = [r for r in rows if r["source"] == source]
        rng.shuffle(pool)
        for arm in ("random", "miss", "hard", "raw"):
            buckets = defaultdict(list)
            for r in pool:
                if r["cluster"] in seen:
                    continue
                if arm == "miss" and r["primary"]:
                    continue
                if arm == "random" and not r["v2"]:
                    continue
                if arm == "raw" and r["v2"]:
                    continue
                if arm == "hard" and not (r["secondary"]
                                          or (r["regex_only"] or {}).get("topic") != r["primary"]):
                    continue
                group = (r["primary"], r.get("publisher")) if arm != "random" else None
                buckets[group].append(r)
            count = 0
            limit = len(pool) if arm == "miss" else n
            while buckets and count < limit:
                for group in list(buckets):
                    r = buckets[group].pop()
                    if not buckets[group]:
                        del buckets[group]
                    if r["cluster"] in seen:
                        continue
                    seen.add(r["cluster"])
                    selected.append((arm, r))
                    count += 1
                    if count == limit:
                        break
    rng.shuffle(selected)
    return selected


def blind(row):
    examples = list(dict.fromkeys(c["title"] for c in row.get("contracts", [])))
    return dict(review_id=key(row["item_id"]), item_type=row["item_type"],
                title=row["title"], examples=" | ".join(examples[:3]), labels="")


def write_csv(path, rows):
    with path.open("x", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        for row in rows:
            writer.writerow({k: "'" + v if isinstance(v, str) and v.lstrip().startswith(
                ("=", "+", "-", "@")) else v for k, v in row.items()})


def build(root, out, n, seed):
    rows = list(replay(root))
    selected = sample(rows, n, seed)
    out.mkdir(parents=True, exist_ok=False)
    for kind in ("news", "market"):
        save_lines(out / f"{kind}.jsonl", [r for r in rows if r["item_type"] == kind])
    save_lines(out / "queue.jsonl", [dict(review_id=key(r["item_id"]), arm=arm,
               item_id=r["item_id"]) for arm, r in selected])
    write_csv(out / "review.csv", [blind(r) for _, r in selected])
    summary = []
    for source in SOURCES:
        for v2 in (True, False):
            group = [r for r in rows if r["source"] == source and r["v2"] == v2]
            summary.append(dict(source=source, pool="v2" if v2 else "extra", items=len(group),
                                unknown=sum(not r["primary"] for r in group),
                                multi=sum(bool(r["secondary"]) for r in group),
                                **Counter(r["primary"] for r in group if r["primary"])))
    write_csv(out / "audit.csv", [{**dict.fromkeys(TOPICS, 0), **r} for r in summary])
    write_json(out / "run.json", dict(seed=seed, per_arm=n, snapshot=digest(
        (root / "manifest.json").read_bytes()), review_count=len(selected)))
    print(out / "review.csv", len(selected))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=V2)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--seed", type=int, default=20261215)
    parser.add_argument("--per-arm", type=int, default=30)
    args = parser.parse_args()
    if args.per_arm < 1:
        parser.error("--per-arm must be positive")
    build(args.root, args.out, args.per_arm, args.seed)
