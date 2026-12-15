import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../app/api/basket-proposal/route.ts";
import { scoreMarket, scorePair } from "../lib/kalshi-signals.ts";

test("market and pair scores reproduce the native Python LightGBM checkpoints", () => {
  const prices = (k: number) => Array.from({length:49},(_,h) => h === 10 ? null : .1 + (h*h*k % 73)/100);
  const volume = Array.from({length:48},(_,h) => h%7);
  const a = scoreMarket(prices(3),volume), b = scoreMarket(prices(5),volume);
  assert.ok(Math.abs(a.signal.priceForecast! - 0.08722636204626537) < 1e-12);
  assert.ok(Math.abs(b.signal.priceForecast! - 0.07658097954952925) < 1e-12);
  assert.ok(Math.abs(a.signal.volume! - 0.01906837896868352) < 1e-12);
  assert.ok(Math.abs(scorePair(0,1,a.moves,b.moves,false)!.correlation + 0.0083725326055526) < 1e-12);
  assert.equal(scoreMarket(prices(3),Array(48).fill(null)).signal.volumeWeight,0);
});

test("full paginated catalog, bounded candle batches and hourly reuse across requests", async t => {
  const now = Date.now(), cutoff = Math.floor(now/3600000)*3600;
  const rows = Array.from({length:135}, (_,i) => ({
    ticker:"T"+i,title:"Market "+i,event_ticker:"E"+(i%40),market_type:"binary",status:"active",
    open_time:new Date(now-7*86400000).toISOString(),close_time:new Date(now+4*86400000).toISOString(),
    yes_ask_dollars:"0.55",no_ask_dollars:"0.5",
  }));
  const batches: number[] = [];
  const seen = new Set<string>();
  t.mock.method(globalThis,"fetch",async (input: string) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/candlesticks")) {
      const tickers = url.searchParams.get("market_tickers")!.split(",");
      batches.push(tickers.length);
      for (const ticker of tickers) {
        assert.ok(!seen.has(ticker));
        seen.add(ticker);
      }
      return Response.json({markets:tickers.map(ticker=>({
        market_ticker:ticker,candlesticks:Array.from({length:73},(_,h)=>{
          const mid = .3+.08*Math.sin(h*1.3+Number(ticker.slice(1)));
          return {end_period_ts:cutoff-(72-h)*3600,volume_fp:"5",price:{close_dollars:String(mid)},
            yes_ask:{close_dollars:String(mid+.01)},yes_bid:{close_dollars:String(mid-.01)}};
        }),
      }))});
    }
    return Response.json(url.searchParams.has("cursor") ? {markets:rows.slice(99),cursor:""} :
      {markets:rows.slice(0,100),cursor:"page2"});
  });
  const request = (days: number) => GET(new Request("http://localhost/api/basket-proposal?method=kalshi_split&days="+days));
  const results = await Promise.all([request(7),request(30)]);
  const pairCounts: number[] = [];
  for (const res of results) {
    assert.equal(res.status,200);
    const body = await res.json();
    assert.equal(body.candidateCount,135);
    assert.equal(body.eligibleCount,135);
    pairCounts.push(body.pairEvaluations);
    assert.ok(body.pairEvaluations < 135*134/2);
    assert.equal(body.proposal.legs.length,3);
  }
  assert.ok(Math.max(...pairCounts) > 0);
  assert.equal(Math.min(...pairCounts), 0);
  assert.deepEqual(batches,[100,35]);
});
