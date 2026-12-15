import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../app/api/markets/route.ts";
import { filterMarkets, type Market } from "../lib/market-browser.ts";

test("preserves Kalshi topics, deduplicates series, excludes closed contracts and survives partial outages", async t => {
  const row = { ticker: "ABC", market_type: "binary", status: "active", title: "Example", yes_sub_title: "$10 or above", yes_ask_dollars: "0.32",
    volume_24h_fp: "0.00", close_time: new Date(Date.now() + 60_000).toISOString() };
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("KXBTCD")) throw Error("timeout");
    return Response.json({ events: [{ category: "Economics", markets: [row,
      { ...row, ticker: "CLOSED", status: "settled" },
      { ...row, ticker: "PAST", close_time: "2001-01-01" },
      { ...row, ticker: "INVALID", close_time: "invalid" },
    ] }] });
  });
  const res = await GET(new Request("http://localhost/api/markets"));
  const { markets, partial } = await res.json();
  assert.equal(partial, true);
  assert.equal(markets.length, 1);
  assert.equal(markets[0].title, "Example · $10 or above");
  assert.equal(markets[0].category, "Economics");
  assert.equal(markets[0].volume24h, 0);
  assert.equal(markets[0].yes, 0.32);
  assert.equal(markets[0].no, null);
});

test("market sort and search combine across names, categories and tickers", () => {
  const a: Market = { category: "Economics", ticker: "KXFED", title: "Fed cut", volume24h: 0, yes: .46,
    no: .55, closeAt: "2030-01-01", event: null, createdAt: "2026-12-01" };
  const b = { ...a, ticker: "KXGDP", title: "GDP", volume24h: 10, yes: .7, closeAt: "2029-05-01", createdAt: null };
  const c = { ...a, category: "Weather", title: "Rain", ticker: "RAIN", volume24h: null, yes: null };
  assert.deepEqual(filterMarkets([a,b,c], "kx cut", "Economics", "24h volume"), [a]);
  assert.deepEqual(filterMarkets([a,b,c], "", "", "24h volume"), [b,a,c]);
  assert.deepEqual(filterMarkets([c,b,a], "", "Economics", "Newest"), [a,b]);
  assert.deepEqual(filterMarkets([c,b,a], "", "Economics", "Ending soon"), [b,a]);
  assert.deepEqual(filterMarkets([c,b,a], "", "", "Competitive"), [a,b,c]);
});
