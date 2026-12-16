import assert from "node:assert/strict";
import { test } from "node:test";
import { compareShadow, previewRanking, publicRanking, shadowEndpoint } from "../lib/discover-shadow.ts";

const market = { ticker: "BTC", title: "Bitcoin", closeAt: "2099-01-01T00:00:00Z", yes: 0.1, no: 0.9 };
const current = { method: "keywords" as const, markets: [{ ...market, reason: "shared" }] };
const record = { mode: "direct", events: [], rawTickers: ["BTC"], method: "weighted_only", revision: "a".repeat(40), tickers: ["BTC"], eligible: 1, warnings: [[]] };

test("shadow opt-in accepts only local ports", async () => {
  for (const port of [undefined, "", "0", "0000", "99", "65536", "1234/hi", "https://other"]) {
    assert.equal(shadowEndpoint(port), null);
  }
  assert.equal(shadowEndpoint("8765"), "http://127.0.0.1:8765/rank");
  assert.equal((await compareShadow("", "text", [market], current)).status, "disabled");
});

test("shadow only receives current market text, drops closed quotes, never mutates response", async () => {
  const before = JSON.stringify(current);
  const comparison = await compareShadow("8765", "private post", [market, { ...market, closeAt: "2000-01-01" }], current,
    async (url, init) => {
      assert.equal(url, shadowEndpoint("8765"));
      assert.equal(init?.redirect, "error");
      const payload = JSON.parse(String(init?.body));
      assert.deepEqual(payload.markets, [{ ticker: "BTC", title: "Bitcoin", closeAt: market.closeAt }]);
      return Response.json(record);
    });
  assert.equal(comparison.status, "ok");
  assert.equal(comparison.overlap, 1);
  assert.equal(comparison.sameOrder, true);
  assert.ok(!JSON.stringify(comparison).includes("private post"));
  assert.equal(JSON.stringify(current), before);
});

test("shadow rejects missing, invented, and duplicate tickers and handles unavailable service", async () => {
  for (const invalid of [{}, { ...record, tickers: ["missing"] }, { ...record, tickers: ["BTC","BTC"], warnings: [[],[]] }]) {
    const result = await compareShadow("8765", "post", [market], current, async () => Response.json(invalid));
    assert.equal(result.status, "invalid");
  }
  const unavailable = await compareShadow("8765", "post", [market], current, async () => { throw Error("offline"); });
  assert.equal(unavailable.status, "unavailable");
  assert.equal((await compareShadow("8765", "post", [], current)).status, "skipped");
});

test("event and abstain modes expose neither raw candidates nor quotes", async () => {
  const catalog = [{ ...market, eventTicker: "KXBTC" }];
  for (const mode of ["event", "abstain"]) {
    const events = mode === "event" ? ["KXBTC"] : [];
    const result = await previewRanking("8765", "BTC", catalog, async () =>
      Response.json({ ...record, mode, tickers: [], events }));
    assert.deepEqual(result, { method: "preview", mode, markets: [], events });
  }
});

test("preview accepts only consistent decisions and uses quotes from the open catalog", async () => {
  const preview = (data: unknown) => previewRanking("8765", "BTC", [market], async () => Response.json(data));
  for (const bad of [
    { ...record, mode: "event", events: ["fake"], tickers: [] },
    { ...record, mode: "abstain" }, { ...record, mode: "direct", tickers: [] },
    { ...record, rawTickers: ["expired"] }, { ...record, mode: "anything" },
  ]) assert.equal(await preview(bad), null);
  const direct = await preview({ ...record, yes: 1 });
  assert.equal(direct?.markets[0]?.yes, market.yes);
  assert.equal(await previewRanking("8765", "BTC", [market], async () => { throw Error(); }), null);
});


const post = { id: "desk-btc", text: "Bitcoin price" };
const publicResult = { ...record, article: post.id, revision: "47ea694b257b703fee9253d75c2b1f2985180498" };

test("editorial ranking requires a matching article, Granite revision and refreshed quotes", async () => {
  const rank = (data: unknown, rows = [market]) => publicRanking("8765", post, [market],
    async ids => { assert.deepEqual(ids, ["BTC"]); return rows; },
    async (_, init) => {
      assert.equal(JSON.parse(String(init?.body)).article, post.id);
      return Response.json(data);
    });
  for (const invalid of [{ ...publicResult, article: "other" }, { ...publicResult, revision: "a".repeat(40) },
    { ...publicResult, tickers: ["other"] }]) assert.equal(await rank(invalid), null);
  for (const invalid of [[], [{ ...market, title: "Edited" }], [{ ...market, closeAt: "2001-01-01" }]]) {
    assert.equal(await rank(publicResult, invalid), null);
  }
  const fresh = await rank(publicResult, [{ ...market, yes: .72 }]);
  assert.equal(fresh?.method, "similarity");
  assert.equal(fresh?.markets[0]?.yes, .72);
});

test("event-only editorial results require an open event and expose no paper orders", async () => {
  const row = { ...market, eventTicker: "KXBTC" };
  const data = { ...publicResult, mode: "event", events: ["KXBTC"], tickers: [] };
  const rank = (rows: typeof row[]) => publicRanking("8765", post, [row], async () => rows,
    async () => Response.json(data));
  assert.equal(await rank([]), null);
  assert.deepEqual(await rank([row]), { method: "similarity", mode: "event", events: ["KXBTC"], markets: [] });
});
