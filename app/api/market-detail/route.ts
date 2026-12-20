import { polyDetail } from "../../../lib/polymarket";
import { demoRoot } from "../../../lib/kalshi-demo.ts";
const base = demoRoot;
type Bar = { end_period_ts: number; yes_ask?: {close_dollars?: string}; yes_bid?: {close_dollars?: string} };

async function load(path: string) {
  const r = await fetch(base + path, { cache: "no-store", signal: AbortSignal.timeout(6500) });
  if (!r.ok) throw Error();
  return r.json();
}

function price(value?: string) {
  const n = Number(value);
  return n > 0 && n < 1 ? n : null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const ticker = params.get("ticker") ?? "";
  const range = params.get("range");
  if (!/^[A-Z0-9][A-Z0-9_.-]{1,180}$/i.test(ticker) || (range && !["1","7","30"].includes(range) && !(range==="all" && /^PM-/i.test(ticker)))) {
    return Response.json({error:"Invalid market."}, {status:400});
  }
  if (/^PM-/i.test(ticker)) {
    try { return await polyDetail(ticker.slice(3), range); }
    catch { return Response.json({error:"Polymarket prices unavailable."},{status:503}); }
  }
  const end = Math.floor(Date.now()/1000);
  const start = end - Number(range)*86400;
  const history = range ? load(`/series/${ticker.split("-")[0]}/markets/${ticker}/candlesticks?start_ts=${start}&end_ts=${end}&period_interval=${range === "1" ? 1 : 60}`)
    .then(({candlesticks}) => (candlesticks as Bar[]).filter(b => b.end_period_ts >= start && b.end_period_ts <= end).map(b => {
      const bid = price(b.yes_bid?.close_dollars);
      return { time: b.end_period_ts, yes: price(b.yes_ask?.close_dollars), no: bid === null ? null : 1-bid };
    })).catch(() => null) : null;
  try {
    const [{market:m}, bars] = await Promise.all([load("/markets/"+ticker), history]);
    if (m.ticker !== ticker || m.market_type !== "binary" || m.status !== "active" || !(Date.parse(m.close_time)>Date.now())) {
      return Response.json({error:"This market is no longer open."},{status:409});
    }
    return Response.json({yes:price(m.yes_ask_dollars),no:price(m.no_ask_dollars),
      yesBid:price(m.yes_bid_dollars),noBid:price(m.no_bid_dollars),closeAt:m.close_time,bars,start,end},
      {headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({error:"Unable to verify the market. Try again."},{status:503});
  }
}
