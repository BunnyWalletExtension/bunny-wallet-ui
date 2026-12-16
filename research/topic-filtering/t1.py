"""Fixed English topic prototypes. Learn vocabulary and IDF only on build titles."""
import argparse
import csv
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer

from score import records, score
from split import DEST
from t0 import OUT, TOPICS, key, save_lines, write_csv, write_json

PROFILES = {
    "Politics": "election winner president presidential party parliament house senate district governor mayor congress minister government vote campaign assembly",
    "Geopolitics": "international conflict diplomacy sanctions ceasefire peace war summit NATO EU United Nations Ukraine Russia Israel Gaza China Taiwan",
    "Economy": "economic economy inflation CPI interest rates Fed central bank GDP jobs labor unemployment wages trade deficit tariffs manufacturing",
    "Finance": "market cap price stocks shares earnings bank investment IPO financial investors Nasdaq gold oil bonds treasury S&P 500",
    "Crypto": "crypto cryptocurrency bitcoin BTC ETH Ethereum blockchain token stablecoin Solana DeFi Binance BNB XRP",
    "Sports": "football basketball baseball soccer tennis league playoffs championship match NFL NBA MLB FIFA goals score golf touchdown season yards",
    "Esports": "esports gaming tournament Valorant Counter Strike CS2 Dota League of Legends PGL major VCT FNATIC G2",
    "Technology": "technology software devices smartphone data centers chips AI artificial intelligence models OpenAI Claude Anthropic ChatGPT Nvidia cybersecurity",
    "Entertainment": "movie films television TV music song album release actor actress awards Oscars Netflix series festival box office game",
    "Weather": "weather temperature rainfall rain snow storm hurricane flood heat cold climate warming drought forecast",
    "Science": "science research scientists study space NASA moon rocket astronomy disease pandemic health vaccine medicine mathematics physics",
    "Culture": "culture celebrity social media fashion books art lifestyle influencers viral Instagram TikTok YouTube followers posts",
}


def predict(rows, threshold):
    build = {r["group"]: r["title"] for r in rows if r["split"] == "build"}
    model = TfidfVectorizer(stop_words="english", sublinear_tf=True)
    model.fit(build.values())
    profiles = model.transform(PROFILES[t] for t in TOPICS)
    scores = (model.transform(r["title"] for r in rows) @ profiles.T).toarray()
    for row, values in zip(rows, scores):
        by_topic = dict(zip(TOPICS, map(float, values)))
        labels = sorted((t for t in TOPICS if by_topic[t] >= threshold),
                        key=by_topic.get, reverse=True)
        yield dict(item_id=row["item_id"], item_type=row["item_type"], source=row["source"],
                   title=row["title"], split=row["split"], primary=labels[0] if labels else None,
                   secondary=labels[1:], subtopic=None, topic_scores=by_topic,
                   status="classified" if labels else "unknown", version="T1-tfidf-v1")


def pilot_dev(rows, root, out):
    # No tuning or test-set inspection on pilot labels.
    ids = {key(r["item_id"]): r["item_id"] for r in rows if r["split"] == "dev"}
    with Path(__file__).with_name("pilot-ai.csv").open() as f:
        labels = [r for r in csv.DictReader(f) if r["review_id"] in ids]
    if not labels:
        return
    write_csv(out / "pilot-dev.csv", labels)
    save_lines(out / "queue.jsonl", [dict(review_id=r["review_id"], arm="pilot-dev",
               item_id=ids[r["review_id"]]) for r in labels])
    for name, path in [("t0", root / "items.jsonl"), ("t1", out / "predictions.jsonl")]:
        score(out, out / "pilot-dev.csv", out / name, path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=DEST)
    parser.add_argument("--out", type=Path, default=DEST / "t1")
    parser.add_argument("--threshold", type=float, default=.1)
    args = parser.parse_args()
    if not 0 < args.threshold <= 1:
        parser.error("Expected threshold in (0,1]")
    rows = list(records(args.root / "items.jsonl"))
    args.out.mkdir(parents=True, exist_ok=False)
    save_lines(args.out / "predictions.jsonl", predict(rows, args.threshold))
    write_json(args.out / "config.json", dict(threshold=args.threshold, profiles=PROFILES))
    pilot_dev(rows, args.root, args.out)
