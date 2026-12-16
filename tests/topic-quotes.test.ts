import test from "node:test";
import assert from "node:assert/strict";
import { openQuotes, topicCatalog } from "../lib/topic-catalog.ts";
import { browseTopic } from "../lib/topic-quotes.ts";
import type { Article } from "../lib/news.ts";

const now = Date.UTC(2026, 11, 16);
const row = {
  ticker: "A-TEX", title: "Texas Tech wins", event_ticker: "A", status: "active", market_type: "binary",
  yes_ask_dollars: "0.43", no_ask_dollars: "0.60", volume_24h_fp: "100", close_time: "2099-12-16T00:00:00Z",
};
const event = { series_ticker: "KXNCAAFGAME", title: "Miami vs Texas Tech", event_ticker: "A", markets: [row] };
const article: Article = { title: "Texas Tech QB cleared", summary: "", publisher: "ESPN", url: "", id: "a",
  published: now, topics: ["Sports"] };
const [quote] = openQuotes([event], event.series_ticker, now);

test("Topic board only includes active, still-open binary rows with two actual asks from the requested event and series", () => {
  const invalid = [{ close_time: new Date(now).toISOString() }, { close_time: "bad" }, { event_ticker: "B" },
    { market_type: "scalar" }, { status: "inactive" }, { no_ask_dollars: "" },
    { yes_ask_dollars: "1" }, { yes_ask_dollars: "NaN" }, { yes_ask_dollars: "0" }];
  const markets = [row, ...invalid.map(patch => ({ ...row, ...patch }))];
  assert.deepEqual(openQuotes([{ ...event, markets }], event.series_ticker, now), [quote]);
  assert.deepEqual(openQuotes([event], "KXBTCD", now), []);
  assert.equal(quote.yes, .43);
  assert.equal(quote.no, .60);
});

test("Subject overlap beats volume, different events precede duplicate outcomes and expired quotes disappear", () => {
  const other = { ...quote, ticker: "B-1", eventTicker: "B", eventTitle: "Boston vs Orlando", title: "Orlando wins", volume: 9000 };
  const alternate = { ...quote, ticker: "A-M", title: "Miami wins", volume: 50 };
  const rows = [other, alternate, quote];
  assert.deepEqual(browseTopic(article, rows, 1, now), [quote, other, alternate]);
  assert.deepEqual(browseTopic(article, rows, 0, Date.parse(row.close_time)), []);
  const generic = { ...article, title: "Season preview" };
  assert.equal(browseTopic(generic, rows, 0, now)[0], other);
  assert.equal(browseTopic(generic, rows, 1, now)[0], quote);
});

test("Shared topic requests are coalesced. Unavailable series do not hide healthy quotes", async t => {
  const request = t.mock.method(globalThis, "fetch", async (url: string) => {
    const series = new URL(url).searchParams.get("series_ticker");
    if (series !== "KXCS2GAME") return new Response(null, { status: 503 });
    return Response.json({ events: [{ ...event, series_ticker: series, markets: [row, row] }] });
  });
  const [a,b] = await Promise.all([topicCatalog("Esports"), topicCatalog("Esports")]);
  assert.equal(request.mock.callCount(), 2);
  assert.deepEqual(a,b);
  assert.equal(a.markets.length, 1);
  assert.equal(a.partial, true);
});
