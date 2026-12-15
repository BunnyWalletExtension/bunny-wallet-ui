import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { rankMarkets } from "../../lib/related-markets.ts";

const { documents, queries } = JSON.parse(readFileSync(0, "utf8"));
const output = queries.map(({ id, text, candidates }) => {
  const markets = candidates.map((candidate) => documents[candidate]);
  const start = performance.now();
  const ranked = rankMarkets(markets, text, "");
  return {
    id,
    elapsed_ms: performance.now() - start,
    results: ranked.map(({ ticker, reason }) => ({
      doc_id: ticker,
      reason,
    })),
  };
});
console.log(JSON.stringify(output));
