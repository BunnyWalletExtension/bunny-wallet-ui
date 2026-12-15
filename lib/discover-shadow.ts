import type { RelatedMarket, RelatedMarketResults } from "./related-markets.ts";

type Row = Omit<RelatedMarket, "reason">;
type ShadowResult = { method: string; tickers: string[]; eligible: number; warnings: string[][]; revision?: string };

// Only a server-side port is configurable. Never forward post contents to a remote host.
export function shadowEndpoint(port?: string) {
  if (!port || !/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) return null;
  return `http://127.0.0.1:${Number(port)}/rank`;
}

export async function compareShadow(
  port: string, text: string, catalog: Row[], served: RelatedMarketResults, send = fetch,
) {
  const endpoint = shadowEndpoint(port);
  if (!endpoint) return { status: "disabled" };
  const sentAt = Date.now();
  const markets = catalog.filter(row => Date.parse(row.closeAt) > sentAt)
    .map(({ ticker, title, closeAt }) => ({ ticker, title, closeAt }));
  if (!markets.length || markets.length > 2500) return { status: "skipped", count: markets.length };
  try {
    const response = await send(endpoint, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, sentAt, markets }), cache: "no-store",
      signal: AbortSignal.timeout(15000), redirect: "error",
    });
    if (!response.ok) return { status: "unavailable" };
    const result = await response.json() as ShadowResult;
    const now = Date.now();
    const valid = new Set(markets.filter(row => Date.parse(row.closeAt) > now).map(row => row.ticker));
    const allowed = new Set(["no_shared_entity", "different_entity", "unverified_date", "unverified_amount"]);
    if (!["weighted_only", "weighted_bm25", "empty"].includes(result.method) ||
        !Array.isArray(result.tickers) || result.tickers.length > 3 ||
        !Array.isArray(result.warnings) || result.warnings.length !== result.tickers.length ||
        !result.warnings.every(flags => Array.isArray(flags) && flags.every(flag => allowed.has(flag))) ||
        result.tickers.length !== new Set(result.tickers).size ||
        !result.tickers.every(id => valid.has(id)) || result.eligible !== valid.size ||
        (result.method === "weighted_only" && !/^[0-9a-f]{40}$/.test(result.revision ?? ""))) {
      return { status: "invalid" };
    }
    const current = served.markets.slice(0, 3).map(row => row.ticker);
    const proposed = result.tickers;
    return {
      status: "ok", elapsedMs: now - sentAt, count: valid.size,
      served: served.method, candidate: result.method, revision: result.revision,
      current, proposed, warnings: result.warnings, overlap: proposed.filter(id => current.includes(id)).length,
      sameOrder: current.length === proposed.length && current.every((id, i) => id === proposed[i]),
    };
  } catch {
    return { status: "unavailable" };
  }
}
