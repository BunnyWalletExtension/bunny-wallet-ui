import type { RelatedMarket, RelatedMarketResults } from "./related-markets.ts";

type Row = Omit<RelatedMarket, "reason"> & { eventTicker?: string };
type Candidate = {
  method: "weighted_only" | "weighted_bm25" | "empty";
  mode: "direct" | "event" | "abstain";
  tickers: string[];
  events: string[];
  rawTickers: string[];
  eligible: number;
  warnings: string[][];
  revision?: string;
  article?: string;
};

export function shadowEndpoint(port?: string) {
  if (!port || !/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) return null;
  return `http://127.0.0.1:${Number(port)}/rank`;
}

function validIds(value: unknown, allowed: Set<string>): value is string[] {
  return Array.isArray(value) && value.length <= 3 && new Set(value).size === value.length &&
    value.every(id => typeof id === "string" && allowed.has(id));
}

function validate(result: Candidate, open: Row[]) {
  const tickers = new Set(open.map(m => m.ticker));
  const events = new Set(open.flatMap(m => m.eventTicker ? [m.eventTicker] : []));
  const warnings = new Set(["no_shared_entity", "different_entity", "unverified_date", "unverified_amount"]);
  if (!result || !["weighted_only", "weighted_bm25", "empty"].includes(result.method) ||
      !validIds(result.tickers, tickers) || !validIds(result.rawTickers, tickers) || !validIds(result.events, events) ||
      !Array.isArray(result.warnings) || result.warnings.length !== result.rawTickers.length ||
      !result.warnings.every(flags => Array.isArray(flags) && flags.every(flag => warnings.has(flag))) ||
      result.eligible !== tickers.size || (result.method === "empty") !== !tickers.size ||
      (result.method === "weighted_only" && !/^[0-9a-f]{40}$/.test(result.revision ?? ""))) return false;
  if (result.tickers.length) return result.mode === "direct" && !result.events.length;
  if (result.events.length) return result.mode === "event";
  return result.mode === "abstain";
}

async function requestRanking(port: string, text: string, catalog: Row[], send: typeof fetch, article?: string) {
  const endpoint = shadowEndpoint(port);
  if (!endpoint) return { status: "disabled" } as const;
  const sentAt = Date.now();
  const markets = catalog.filter(row => Date.parse(row.closeAt) > sentAt)
    .map(({ ticker, title, closeAt, eventTicker, yes, no }) =>
      ({ ticker, title, closeAt, eventTicker, ...(article ? { yes, no } : {}) }));
  if (!markets.length || markets.length > 2500) return { status: "skipped", count: markets.length } as const;
  try {
    const response = await send(endpoint, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ article, text, sentAt, markets }), cache: "no-store",
      signal: AbortSignal.timeout(15000), redirect: "error",
    });
    if (!response.ok) return { status: "unavailable" } as const;
    const result = await response.json() as Candidate;
    const now = Date.now();
    const open = catalog.filter(row => Date.parse(row.closeAt) > now);
    if (!validate(result, open) || (article && (result.article !== article ||
      result.method !== "weighted_only" || result.revision !== "47ea694b257b703fee9253d75c2b1f2985180498"))) return { status: "invalid" } as const;
    return { status: "ok", elapsedMs: now - sentAt, open, result } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}

export async function compareShadow(
  port: string, text: string, catalog: Row[], served: RelatedMarketResults, send = fetch,
) {
  const run = await requestRanking(port, text, catalog, send);
  if (run.status !== "ok") return run;
  const { result, elapsedMs } = run;
  const current = served.markets.slice(0, 3).map(row => row.ticker);
  const proposed = result.tickers;
  return {
    status: "ok", elapsedMs, count: result.eligible, served: served.method, candidate: result.method,
    revision: result.method === "weighted_only" ? result.revision : undefined, mode: result.mode,
    rawTickers: result.rawTickers, warnings: result.warnings, events: result.events,
    current, proposed, overlap: proposed.filter(id => current.includes(id)).length,
    sameOrder: current.length === proposed.length && current.every((id, i) => id === proposed[i]),
  };
}

// Explicit local preview. Construct a fresh response to keep raw candidates and quotes out of event-only results.
export async function previewRanking(
  port: string, text: string, catalog: Row[], send = fetch,
): Promise<RelatedMarketResults | null> {
  const run = await requestRanking(port, text, catalog, send);
  if (run.status !== "ok" || run.result.method === "empty") return null;
  const { result, open } = run;
  const rows = new Map(open.map(m => [m.ticker, m]));
  return {
    method: "preview", mode: result.mode, events: result.events,
    markets: result.tickers.map(ticker => ({
      ...rows.get(ticker)!, reason: "The post and market share a subject and event. Check the settlement terms.",
    })),
  };
}

// Resolve IDs against the website's own quotes. Never use a price supplied by the matcher.
export async function publicRanking(
  port: string, post: { id: string; text: string }, catalog: Row[],
  refresh: (tickers: string[]) => Promise<Row[]>, send = fetch,
): Promise<RelatedMarketResults | null> {
  const run = await requestRanking(port, post.text, catalog, send, post.id);
  if (run.status !== "ok") return null;
  const { result, open } = run;
  const base = { method: "similarity" as const, mode: result.mode, events: result.events };
  if (result.mode === "abstain") return { ...base, markets: [] };
  const original = new Map(open.map(row => [row.ticker, row]));
  const ids = result.mode === "direct" ? result.tickers :
    result.events.map(id => open.find(row => row.eventTicker === id)!.ticker);
  try {
    const fresh = new Map((await refresh(ids)).map(row => [row.ticker, row]));
    const markets = [];
    for (const id of ids) {
      const row = fresh.get(id);
      const prior = original.get(id)!;
      if (!row || row.title !== prior.title || row.eventTicker !== prior.eventTicker ||
          row.closeAt !== prior.closeAt || !(Date.parse(row.closeAt) > Date.now())) return null;
      if (result.mode === "direct") {
        if (row.yes === null && row.no === null) return null;
        markets.push({ ...row, reason: "The post and market share a subject and event. Check the settlement terms." });
      }
    }
    return { ...base, markets };
  } catch {
    return null;
  }
}
