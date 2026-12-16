"""Score a completed independent sheet against the fixed pilot without refitting."""
import argparse
import csv
from pathlib import Path
from tempfile import TemporaryDirectory

from score import parse, records, score
from split import DEST
from t0 import digest, key, load, write_csv, write_json


def verify(root, sheet, out):
    queue = list(records(root / "queue.jsonl"))
    expected = {q["review_id"] for q in queue}
    if len(queue) != 300 or len(expected) != 300 or any(
            q["review_id"] != key(q["item_id"]) for q in queue):
        raise ValueError("Expected the frozen 300-item queue")
    with sheet.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    if len(rows) != len(expected) or {r["review_id"] for r in rows} != expected:
        raise ValueError("Missing, unexpected or duplicate review IDs")
    missing = sum(not (r.get("labels") or "").strip() for r in rows)
    if missing:
        raise ValueError(f"{missing} reviews are blank")
    for r in rows:
        parse(r["labels"].strip())
    hashes = load(root / "impact-v1/manifest.json")["predictions"]
    paths = {k: root / "t4/pilot-v3" / name / "predictions.jsonl"
             for k, name in [("t0", "T0"), ("t4", "market_only")]}
    if any(digest(p.read_bytes()) != hashes[k] for k, p in paths.items()):
        raise ValueError("Changed predictions")
    results = []
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        raise FileExistsError(out)
    with TemporaryDirectory(dir=out.parent) as tmp:
        dest = Path(tmp) / "report"
        for method, path in paths.items():
            score(root, sheet, dest / method, path)
            with (dest / method / "scores.csv").open(encoding="utf-8-sig") as f:
                results.extend(dict(method=method, **r) for r in csv.DictReader(f))
        write_csv(dest / "comparison.csv", results)
        write_json(dest / "manifest.json", dict(predictions=hashes, sheet=digest(sheet.read_bytes()),
                   queue=digest((root / "queue.jsonl").read_bytes())))
        dest.rename(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("sheet", type=Path)
    parser.add_argument("--root", type=Path, default=DEST)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    verify(args.root, args.sheet, args.out)
