import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

export function filterTopics(rows, topic) {
  return topic ? rows.filter(r => r.primary === topic || r.secondary.includes(topic)) : rows;
}

function benchmark(rows, topics) {
  const latencies = [];
  const counts = Object.fromEntries(topics.map(t => [t, filterTopics(rows, t).length]));
  for (let round = 0; round < 110; round++) {
    for (let i = 0; i < topics.length; i++) {
      const t = topics[(i + round) % topics.length];
      const start = performance.now();
      const result = filterTopics(rows, t);
      const elapsed = performance.now() - start;
      if (result.length !== counts[t]) throw Error("Inconsistent filter result");
      if (round >= 10) latencies.push(elapsed);
    }
  }
  latencies.sort((a, b) => a - b);
  return { items: rows.length, counts, empty: Object.values(counts).filter(n => !n).length,
    runs: latencies.length, p95_ms: latencies[Math.ceil(latencies.length * .95) - 1] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [out, ...files] = process.argv.slice(2);
  const { topics } = JSON.parse(readFileSync(join(out, "manifest.json")));
  const results = [];
  for (const [i, path] of files.entries()) {
    const items = readFileSync(path, "utf8").trim().split("\n").map(s => JSON.parse(s));
    for (const source of ["News", "Market", "Kalshi", "Polymarket"]) {
      const rows = items.filter(r => source === "Market" ? r.item_type === "market" : r.source === source);
      results.push({ method: i ? "market_only" : "T0", source, ...benchmark(rows, topics) });
    }
  }
  writeFileSync(join(out, "latency.json"), JSON.stringify({ node: process.version, results }, null, 2));
}
