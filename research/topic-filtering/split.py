"""Prepare grouped temporal splits before fitting any topic model."""
import argparse
from bisect import bisect_left
from collections import Counter, defaultdict
from pathlib import Path
import re
import unicodedata

from t0 import (OUT, SOURCES, V2, blind, digest, items, key, load, read_snapshot,
                replay, save_lines, utc, write_csv, write_json)

V3 = V2.parent / "benchmark-v3"
DEST = OUT.parent / "split-v1"
HELD = {"www.wired.com", "www.pbs.org", "decrypt.co", "www.espn.com"}
MONTHS = "january february march april may june july august september october november december".split()


def tokens(title):
    text = unicodedata.normalize("NFKC", title).casefold()
    text = re.sub(r"\bby\s*[. …_?]*$", "", text)
    text = re.sub(r"\bnew york city\b", "nyc", text)
    words = re.findall(r"[^\W_]+(?:\.\d+)?", text)
    words = [w[:3] if w in MONTHS else w for w in words]
    return tuple(words)


def link(rows):
    # Only compare candidates with a shared, reasonably uncommon token.
    parent = {r["item_id"]: r["item_id"] for r in rows}
    def root(x):
        while x != parent[x]:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    terms = [tokens(r["title"]) for r in rows]
    freq = Counter(w for words in terms for w in set(words))
    postings, exact, children = defaultdict(list), {}, {}
    edges = []
    for i, (r, words) in enumerate(zip(rows, terms)):
        bag = set(words)
        candidates = set()
        for word in sorted(bag):
            if freq[word] <= 200:
                candidates.update(postings[word])
                postings[word].append(i)
        identity = (r["item_type"], words)
        if identity in exact:
            candidates.add(exact[identity])
        exact[identity] = i
        same_contract = set()
        for c in r.get("contracts", []):
            if c["id"] in children:
                same_contract.add(children[c["id"]])
            children[c["id"]] = i
        for j in sorted(candidates | same_contract):
            other = rows[j]
            if r["item_type"] != other["item_type"]:
                continue
            old = set(terms[j])
            similarity = len(bag & old) / max(1, len(bag | old))
            cross = r["source"] != other["source"]
            numbers = lambda b: {w for w in b if any(c.isdigit() for c in w)}
            if j in same_contract:
                rule = "contract"
            elif words == terms[j]:
                rule = "normalized"
            elif (cross and bag ^ old == {"2026"} and "dec" in bag & old
                  and "temperature" in bag & old):
                rule = "december_2026"
            elif numbers(bag) != numbers(old):
                continue
            elif r["item_type"] == "news" and min(len(bag), len(old)) >= 5 and similarity >= .8:
                rule = "near"
            elif cross and similarity >= .55 and len(bag & old) >= 4:
                rule = "candidate"
            else:
                continue
            a, b = root(r["item_id"]), root(other["item_id"])
            if rule != "candidate":
                parent[max(a, b)] = min(a, b)
            edges.append(dict(left=r["item_id"], right=other["item_id"], cross=cross,
                              rule=rule, similarity=round(similarity, 4),
                              title=r["title"], other=other["title"]))
    for r in rows:
        r["group"] = key(root(r["item_id"]))
    return edges


def partition(rows, cutoff):
    groups = defaultdict(list)
    for r in rows:
        groups[r["group"]].append(r)
    dates = {}
    for source in SOURCES:
        values = sorted(utc(r.get("first_open", r["date"])) for r in rows
                        if r["source"] == source and r["wave"] == 2
                        and r.get("publisher") not in HELD)
        dates[source] = min(set(values), key=lambda d: (
            abs(bisect_left(values, d) - len(values) * .8), d))
    for group in groups.values():
        has_old = any(r["wave"] == 2 for r in group)
        held = any(r.get("publisher") in HELD for r in group)
        arms = set()
        for r in group:
            if held:
                arms.add("unseen_source")
            elif not has_old:
                arms.add("test" if utc(r["date"]) > cutoff else "late")
            elif r["wave"] == 2:
                arms.add("build" if utc(r.get("first_open", r["date"])) <
                         dates[r["source"]] else "dev")
        for r in group:
            r["split"] = next(iter(arms)) if len(arms) == 1 else "boundary"
            if has_old and r["wave"] == 3 and not held:
                r["split"] = "repeat"
    return {s: d.isoformat() for s, d in dates.items()}


def prepare(out):
    cutoff = utc(load(V2 / "manifest.json")["as_of"])
    indexes = [V3 / name / "index.json" for name in ("capture", "feeds", "extra")]
    times = [utc(p["observed_at"]) for path in indexes for p in load(path)["pages"]]
    if min(times) <= cutoff:
        raise ValueError("Overlapping captures")
    rows = [dict(r, wave=2) for r in replay(V2)]
    seen = {r["item_id"] for r in rows}
    rows.extend(dict(r, wave=3) for r in items(*read_snapshot(V3, max(times)))
                if r["item_id"] not in seen)
    edges = link(rows)
    dates = partition(rows, cutoff)
    out.mkdir(parents=True, exist_ok=False)
    save_lines(out / "items.jsonl", rows)
    write_csv(out / "links.csv", edges)
    fields = ("item_id", "source", "wave", "date", "first_open", "publisher", "group", "split")
    write_csv(out / "splits.csv", [{k: r.get(k, "") for k in fields} for r in rows])
    counts = Counter((r["source"], r["split"]) for r in rows)
    summary = [dict(source=s, split=a, count=n) for (s, a), n in sorted(counts.items())]
    write_csv(out / "counts.csv", summary)
    write_json(out / "manifest.json", dict(cutoff=cutoff.isoformat(), dev_start=dates,
        held=sorted(HELD), v2=digest((V2 / "manifest.json").read_bytes()),
        v3={p.parent.name: digest(p.read_bytes()) for p in indexes}))
    review_queue(rows, out)
    print(summary, Counter((e["cross"], e["rule"]) for e in edges))


def review_queue(rows, out):
    # Keep previously exposed pilot items out of the new blind sample.
    import json
    with (OUT / "queue.jsonl").open() as f:
        pilot = {json.loads(line)["item_id"] for line in f}
    used = {r["group"] for r in rows if r["item_id"] in pilot}
    review = []
    for arm in ("dev", "test", "unseen_source", "build"):
        for source in SOURCES:
            pool = [r for r in rows if r["source"] == source and r["split"] == arm]
            count = 0
            for r in sorted(pool, key=lambda r: key("blind-v1|" + r["item_id"])):
                if r["group"] in used:
                    continue
                used.add(r["group"])
                review.append(r)
                count += 1
                if count == 30:
                    break
    review.sort(key=lambda r: key("shuffle|" + r["item_id"]))
    write_csv(out / "review.csv", [blind(r) for r in review])
    save_lines(out / "queue.jsonl", [dict(review_id=key(r["item_id"]), item_id=r["item_id"],
               arm=r["split"]) for r in review])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=DEST)
    prepare(parser.parse_args().out)
