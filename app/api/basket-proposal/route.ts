import { demoRoot } from "../../../lib/kalshi-demo.ts";
import {
  HOUR, LOOKBACK_HOURS, PROPOSAL_HORIZON, historicalSignals, releaseId, proposeBasket, shrinkCorrelations,
  type BasketSide, type MarketHistory,
} from "../../../lib/basket-proposal.ts";
import { scoreMarket, scorePair, signalVersion } from "../../../lib/kalshi-signals.ts";

const KALSHI = demoRoot;
const BATCH_SIZE = 100;
type Market = {
  ticker: string; title: string; event_ticker: string; market_type: string; status: string;
  close_time: string; open_time: string; yes_ask_dollars?: string; no_ask_dollars?: string;
};
type Candle = { end_period_ts: number; volume_fp?: string; price?: { close_dollars?: string | null };
  yes_bid?: { close_dollars?: string | null }; yes_ask?: { close_dollars?: string | null } };
type CandleResponse = { markets: { market_ticker: string; candlesticks: Candle[] }[] };

async function kalshi<T>(endpoint: string, params: URLSearchParams): Promise<T> {
  const url = `${KALSHI}${endpoint}?${params}`;
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000), next: { revalidate: 60 } });
    if (response.ok) return response.json();
    if (attempt >= 2 || ![429, 502, 503, 504].includes(response.status)) {
      throw new Error(`Kalshi HTTP ${response.status}`);
    }
    const retry = Number(response.headers.get("retry-after")) || 2 ** attempt;
    await new Promise(resolve => setTimeout(resolve, Math.min(15, retry) * 1000));
  }
}

function numeric(value?: string | null) {
  if (!value?.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function price(value?: string | null) {
  const p = numeric(value);
  return p !== null && p <= 1 ? p : null;
}

async function candidates(series: string, now: number, cutoff: number, days: number, trained: boolean) {
  const lookback = trained ? 48 : LOOKBACK_HOURS;
  const minClose = now + (trained ? 24 : PROPOSAL_HORIZON) * HOUR;
  const maxClose = now + days * 24 * HOUR;
  const params = new URLSearchParams({ mve_filter: "exclude", limit: "1000",
    status: "open", max_created_ts: String(cutoff - lookback * HOUR) });
  if (series) params.set("series_ticker", series);
  const seen = new Set<string>();
  const markets = new Map<string, Omit<MarketHistory, "prices">>();
  while (true) {
    const page = await kalshi<{ markets: Market[]; cursor?: string }>("/markets", params);
    if (!Array.isArray(page.markets)) throw new Error("Malformed catalog");
    for (const m of page.markets) {
      const close = Date.parse(m.close_time) / 1000, open = Date.parse(m.open_time) / 1000;
      if (m.status !== "active" || m.market_type !== "binary" || !m.ticker || !m.event_ticker ||
          !(open <= cutoff - lookback * HOUR && close > minClose && close <= maxClose)) continue;
      const sides: BasketSide[] = [];
      if ((price(m.yes_ask_dollars) ?? 0) > 0) sides.push("YES");
      if ((price(m.no_ask_dollars) ?? 0) > 0) sides.push("NO");
      if (sides.length) markets.set(m.ticker, { ticker: m.ticker, title: m.title, closeAt: m.close_time, event: releaseId(m.event_ticker), sides });
    }
    if (!page.cursor) break;
    if (seen.has(page.cursor)) throw new Error("Repeated catalog cursor");
    seen.add(page.cursor);
    params.set("cursor", page.cursor);
  }
  return [...markets.values()].sort((a,b) => a.ticker.localeCompare(b.ticker));
}

function hourlySignal(candles: Candle[], cutoff: number) {
  const trade: (number | null)[] = Array(LOOKBACK_HOURS+1).fill(null);
  const mids: (number | null)[] = Array(49).fill(null);
  const volume: (number | null)[] = Array(48).fill(null);
  for (const bar of candles) {
    const age = (cutoff-bar.end_period_ts)/HOUR;
    if (!Number.isInteger(age) || age < 0 || age > LOOKBACK_HOURS) continue;
    const v = numeric(bar.volume_fp);
    if (v !== null && v > 0) trade[LOOKBACK_HOURS-age] = price(bar.price?.close_dollars);
    if (age <= 48) {
      const bid = price(bar.yes_bid?.close_dollars), ask = price(bar.yes_ask?.close_dollars);
      if (bid !== null && ask !== null && bid > 0 && ask < 1 && bid <= ask) mids[48-age] = (bid+ask)/2;
      if (age < 48) volume[47-age] = v;
    }
  }
  return { trade, scored: scoreMarket(mids, volume), cutoffQuote: mids[48] !== null };
}

type ScoredHour = ReturnType<typeof hourlySignal>;
// Row objects are tied to a ticker, model version and hour; obsolete entries can be collected.
const trainedPairs = new WeakMap<ScoredHour, WeakMap<ScoredHour, ReturnType<typeof scorePair>>>();

// Immutable completed-hour features shared by overlapping user requests in this process.
let cache = { cutoff: -1, version: signalVersion, values: new Map<string, Promise<ReturnType<typeof hourlySignal>>>() };
async function loadSignals(tickers: string[], cutoff: number) {
  if (cache.cutoff !== cutoff || cache.version !== signalVersion) {
    cache = { cutoff, version: signalVersion, values: new Map() };
  }
  const values = cache.values;
  const requested = new Map(tickers.flatMap(ticker => {
    const pending = values.get(ticker);
    return pending ? [[ticker, pending] as const] : [];
  }));
  const missing = tickers.filter(ticker => !requested.has(ticker));
  // Run batches sequentially per request and share in-flight work across callers.
  let previous: Promise<unknown> = Promise.resolve();
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batch = missing.slice(i, i + BATCH_SIZE);
    const fetchBatch = previous.then(() => kalshi<CandleResponse>("/markets/candlesticks", new URLSearchParams({
      market_tickers: batch.join(","), start_ts: String(cutoff - (LOOKBACK_HOURS + 1) * HOUR + 1),
      end_ts: String(cutoff), period_interval: "60", include_latest_before_start: "false",
    }))).then(data => new Map(data.markets.map(row => [row.market_ticker, row.candlesticks])));
    previous = fetchBatch;
    for (const ticker of batch) {
      const pending = fetchBatch.then(rows => hourlySignal(rows.get(ticker) ?? [], cutoff)).catch(error => {
        values.delete(ticker);
        throw error;
      });
      values.set(ticker, pending);
      requested.set(ticker, pending);
    }
  }
  return Promise.all(tickers.map(ticker => requested.get(ticker)!));
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const size = Number(params.get("size") ?? 3), days = Number(params.get("days") ?? 30);
  const series = (params.get("series") ?? "").trim().toUpperCase();
  const method = params.get("method") ?? "historical-shrinkage";
  if (![3,4,5].includes(size) || ![7,30,45].includes(days) || !/^[A-Z0-9-]{0,32}$/.test(series) ||
      !["historical-shrinkage","kalshi_split"].includes(method)) {
    return Response.json({error:"Invalid basket settings."},{status:400});
  }
  const trained = method === "kalshi_split";
  const now = Math.floor(Date.now()/1000), cutoff = Math.floor(now/HOUR)*HOUR;
  try {
    const pool = await candidates(series,now,cutoff,days,trained);
    const signals = await loadSignals(pool.map(m => m.ticker), cutoff);
    if (params.get("mode") === "warm") {
      return Response.json({cutoff, signalVersion, candidateCount: pool.length,
        scoredCount: signals.filter(row => row.cutoffQuote && row.scored.signal.volatility !== undefined).length});
    }
    let pairEvaluations = 0;
    const options = { diverseSeeds: trained };
    function select() {
      if (trained) {
        const rows = pool.flatMap((market,i) => {
          const { scored, cutoffQuote } = signals[i];
          return cutoffQuote && scored.signal.volatility !== undefined ?
            [{market:{...market,volatility:scored.signal.volatility},hour:signals[i]}] : [];
        });
        const markets = rows.map(r=>r.market);
        const proposal = proposeBasket(markets,(a,b) => {
          const left = rows[a].hour, right = rows[b].hour;
          let cache = trainedPairs.get(left);
          if (!cache) {
            cache = new WeakMap();
            trainedPairs.set(left, cache);
          }
          if (!cache.has(right)) {
            pairEvaluations++;
            cache.set(right, scorePair(a, b, left.scored.moves, right.scored.moves, markets[a].event === markets[b].event));
          }
          const pair = cache.get(right);
          // Indices are local to the current user's filtered list.
          return pair && { ...pair, a, b };
        },size,options);
        return {proposal,eligibleCount:markets.length};
      }
      const { markets, pairFor } = historicalSignals(pool.map((m,i)=>({...m,prices:signals[i].trade})));
      const proposal = proposeBasket(markets,(a,b) => {
        pairEvaluations++;
        const pair = pairFor(a,b);
        return pair && shrinkCorrelations([pair])[0];
      },size,options);
      return {proposal,eligibleCount:markets.length};
    }
    const {proposal,eligibleCount} = select();
    const diagnostics = {candidateCount:pool.length,eligibleCount,pairEvaluations};
    if (!proposal) return Response.json({...diagnostics,error:"Too few compatible markets with shared price history."},{status:422});
    return Response.json({...diagnostics,method,signalVersion:trained?signalVersion:null,
      cutoff:new Date(cutoff*1000).toISOString(),lookbackHours:trained?48:LOOKBACK_HOURS,
      horizonHours:trained?24:PROPOSAL_HORIZON,proposal});
  } catch {
    return Response.json({error:"Could not load the complete Kalshi catalog or candle history. Try again shortly."},{status:502});
  }
}
