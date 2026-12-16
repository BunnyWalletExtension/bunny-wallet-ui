import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../app/api/markets/route.ts";
import { classifyMarket, baselineTopics } from "../lib/market-topics.ts";
import { filterMarkets, marketTopics, type Market } from "../lib/market-browser.ts";

const event = { event_ticker: "KXEXAMPLE-26", title: "Fed decision and the Nasdaq", category: "Economics" };

test("only use an exact T4 event match and fall back to T0 for stale or invalid entries", () => {
  const index = { [event.event_ticker]: [event.title, event.category, ["Economy"]] };
  assert.deepEqual(classifyMarket(event, index), { topics: ["Economy"], topicModel: "T4" });
  for (const changed of [{ title: "Fed" }, { category: "Politics" }, { event_ticker: "NEW" }]) {
    assert.equal(classifyMarket({ ...event, ...changed }, index).topicModel, "T0");
  }
  for (const labels of [[], ["Unknown"], null]) {
    const bad = { [event.event_ticker]: [event.title, event.category, labels] };
    assert.deepEqual(classifyMarket(event, bad), { topics: ["Economy", "Finance"], topicModel: "T0" });
  }
  assert.deepEqual(classifyMarket({ title: "Unclear" }), {});
});

test("T0 preserves broad category and series corrections", () => {
  assert.deepEqual(baselineTopics({ ...event, title: "NATO Secretary", category: "Elections" }),
    ["Geopolitics", "Politics"]);
  assert.deepEqual(baselineTopics({ event_ticker: "KXCS2GAME-11", title: "A vs B", category: "Sports" }),
    ["Esports", "Sports"]);
  assert.deepEqual(baselineTopics({ title: "AI model", category: "Science and Technology" }), ["Technology"]);
});

test("market API shares event labels and retains original category with opt-in only", async t => {
  const old = process.env.MARKET_TOPIC_MODE;
  t.after(() => {
    if (old === undefined) delete process.env.MARKET_TOPIC_MODE;
    else process.env.MARKET_TOPIC_MODE = old;
  });
  const markets = ["A", "B"].map(ticker => ({ ticker, market_type: "binary", status: "active",
    close_time: new Date(Date.now() + 3600000).toISOString(), title: "Price " + ticker }));
  t.mock.method(globalThis, "fetch", async () => Response.json({ events: [{ ...event, markets }] }));
  async function load(): Promise<Market[]> {
    const result = await GET(new Request("http://localhost/api/markets"));
    return (await result.json()).markets;
  }
  delete process.env.MARKET_TOPIC_MODE;
  assert.deepEqual(marketTopics((await load())[0]), ["Economics"]);
  process.env.MARKET_TOPIC_MODE = "t0";
  const rows = await load();
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.equal(row.category, "Economics");
    assert.deepEqual(marketTopics(row), ["Economy", "Finance"]);
  }
  assert.deepEqual(filterMarkets(rows, "price b", "Finance", "Newest"), [rows[1]]);
  assert.deepEqual(filterMarkets(rows, "finance", "Economy", "Newest"), rows);
  assert.deepEqual(filterMarkets(rows, "", "Crypto", "Newest"), []);
  assert.deepEqual(filterMarkets(rows, "", "", "Newest"), rows);
});
