import { demoRoot } from "./kalshi-demo.ts";
import { marketTitle } from "./market-browser.ts";
import type { Topic } from "./news.ts";
import type { TopicQuote, TopicQuotes } from "./topic-quotes.ts";

const seriesByTopic: Record<Topic, string[]> = {
  Sports: ["KXNCAAFGAME", "KXNCAAF", "KXNBAGAME", "KXNFLGAME", "KXEPLGAME", "KXNHLGAME"],
  Esports: ["KXCS2GAME", "KXVALORANTGAME"],
  Politics: ["KXTRUMPAPPROVE", "KXPRESNOMD", "KXPRESNOMR", "KXLUTNICKOUT"],
  Geopolitics: ["KXTRUMPCOUNTRIES", "KXNEXTNATOSECGEN", "KXUKRAINEEU", "KXH200REVOKE", "KXUSCHINATRUCE"],
  Crypto: ["KXBTCD", "KXETHD", "KXBTCMAXY"],
  Finance: ["KXINX", "KXNASDAQ100", "KXWTI", "KXNVDACHARGE", "KXH200REVOKE", "KXFEDDECISION"],
  Economy: ["KXFEDDECISION", "KXCPI", "KXGDP", "KXCBDECISIONENGLAND"],
  Technology: ["KXTOPLLMGENERAL", "KXAGICO", "KXNVDACHARGE", "KXJENSENTESTIFY", "KXLUTNICKOUT", "KXH200REVOKE"],
  Entertainment: ["KXOSCARPIC", "KXOSCARACTO", "KXOSCARACTR", "KXGRAMAOTY"],
  Culture: ["KXTOPSONG", "KXGRAMAOTY", "KXOSCARPIC"],
  Science: ["KXMOON", "KXSPACEXSTARSHIP", "KXSTARSHIPMARS", "KXPNP"],
  Weather: ["KXHIGHNY", "KXHIGHCHI", "KXHIGHLAX"],
};

type EventRow = { series_ticker: string; event_ticker: string; title: string; markets?: {
  ticker: string; event_ticker: string; market_type: string; status: string; title: string;
  yes_sub_title?: string; close_time: string; yes_ask_dollars: string; no_ask_dollars: string; volume_24h_fp?: string;
}[] };

export function openQuotes(events: EventRow[], series: string, now: number): TopicQuote[] {
  return events.flatMap(event => {
    if (event.series_ticker !== series || !event.title || !event.event_ticker) return [];
    return (event.markets ?? []).flatMap(row => {
      const yes = Number(row.yes_ask_dollars), no = Number(row.no_ask_dollars);
      if (row.market_type !== "binary" || row.status !== "active" || !row.ticker || !row.title ||
          row.event_ticker !== event.event_ticker || !(Date.parse(row.close_time) > now) ||
          !(yes > 0 && yes < 1 && no > 0 && no < 1)) return [];
      return [{ ticker: row.ticker, eventTicker: event.event_ticker, series, eventTitle: event.title,
        title: marketTitle(row.title, row.yes_sub_title), closeAt: row.close_time,
        volume: Number(row.volume_24h_fp) || 0, yes, no }];
    }).sort((a,b) => b.volume - a.volume || Math.abs(a.yes - .5) - Math.abs(b.yes - .5)).slice(0, 12);
  });
}

// A feed can render many stories from the same series. Coalesce reads across topics.
const cache = new Map<string, { checked: number; rows: Promise<TopicQuote[]> }>();
let active = 0;
let nextRead = 0;
const queue: (() => void)[] = [];
async function loadSeries(series: string) {
  if (active >= 4) await new Promise<void>(resolve => queue.push(resolve));
  else active++;
  try {
    const start = Math.max(Date.now(), nextRead);
    nextRead = start + 220;
    if (start > Date.now()) await new Promise(resolve => setTimeout(resolve, start - Date.now()));
    const limit = ["KXNBAGAME", "KXNFLGAME"].includes(series) ? "40" : "12";
    const params = new URLSearchParams({ status: "open", limit, with_nested_markets: "true", series_ticker: series });
    const res = await fetch(demoRoot + "/events?" + params,
      { signal: AbortSignal.timeout(5500), cache: "no-store" });
    if (!res.ok) throw Error("Unavailable series");
    const { events } = await res.json();
    return openQuotes(events, series, Date.now());
  } finally {
    const next = queue.shift();
    if (next) next();
    else active--;
  }
}

export async function topicCatalog(topic: Topic): Promise<TopicQuotes> {
  const now = Date.now();
  const reads = seriesByTopic[topic].map(series => {
    const prior = cache.get(series);
    if (prior && now - prior.checked < 60_000) return prior;
    const entry = { checked: now, rows: loadSeries(series).catch(error => {
      cache.delete(series);
      throw error;
    }) };
    cache.set(series, entry);
    return entry;
  });
  const results = await Promise.allSettled(reads.map(r => r.rows));
  const rows = results.flatMap(r => r.status === "fulfilled" ? r.value : []);
  const markets = [...new Map(rows.filter(r => Date.parse(r.closeAt) > Date.now()).map(r => [r.ticker, r])).values()];
  return { markets, checked: Math.min(...reads.map(r => r.checked)), partial: results.some(r => r.status === "rejected") };
}
