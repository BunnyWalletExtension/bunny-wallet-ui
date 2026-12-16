"""Export the frozen Kalshi pilot as a server-only lookup and share V2 title patterns."""
import argparse
import json
from pathlib import Path
from tempfile import NamedTemporaryFile

from score import records
from split import DEST
from t0 import TOPICS, digest, load
from v2_build import RULES

SITE = Path(__file__).resolve().parents[2]


def export(root, pilot, out):
    catalog = root / "items.jsonl"
    if digest(catalog.read_bytes()) != load(pilot / "run.json")["t3"]["snapshot"]:
        raise ValueError("T4 snapshot mismatch")
    predictions = {r["item_id"]: r for r in records(pilot / "market_only/predictions.jsonl")}
    entries = {}
    for r in records(catalog):
        if r["source"] != "Kalshi":
            continue
        uid = r["item_id"]
        p = predictions[uid]
        if not uid.startswith("K:") or p["title"] != r["title"] or p["source"] != "Kalshi":
            raise ValueError(uid)
        labels = [p["primary"], *p["secondary"]] if p["primary"] else []
        if set(labels) - set(TOPICS) or uid[2:] in entries:
            raise ValueError(uid)
        entries[uid[2:]] = [r["title"], r["category"], labels]
    if not entries:
        raise ValueError("No Kalshi events")
    out.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile("w", dir=out.parent, delete=False) as f:
        json.dump(dict(version="market_only-v1", events=entries), f, ensure_ascii=False)
    Path(f.name).replace(out)
    print(len(entries), out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=DEST)
    parser.add_argument("--pilot", type=Path, default=DEST / "t4/pilot-v3")
    parser.add_argument("--out", type=Path, default=SITE / "output/market-topics.json")
    parser.add_argument("--patterns", action="store_true")
    args = parser.parse_args()
    export(args.root, args.pilot, args.out)
    if args.patterns:
        patterns = {name: rule[0] for name, rule in RULES.items()}
        (SITE / "lib/topic-patterns.json").write_text(json.dumps(patterns, indent=2) + "\n")
