import { demoRoot } from "../../../lib/kalshi-demo.ts";
import { marketClassifier } from "../../../lib/market-topics.ts";
import { events } from "../../../lib/events.ts";
import { marketTitle, type Market } from "../../../lib/market-browser.ts";

type KalshiRow = {
  ticker?: string;
  title?: string;
  yes_sub_title?: string;
  yes_ask_dollars?: string;
  no_ask_dollars?: string;
  close_time?: string;
  created_time?: string;
  market_type?: string;
  event_ticker?: string;
  volume_24h_fp?: string;
  status?: string;
};
type KalshiEvent = { event_ticker?: string; title?: string; category?: string; markets?: KalshiRow[] };

function ask(value?: string) {
  const price = Number(value);
  return price > 0 && price < 1 ? price : null;
}

async function loadEvents(classify: Awaited<ReturnType<typeof marketClassifier>>, series?: string): Promise<Market[]> {
  const params = new URLSearchParams({ status: "open", limit: series ? "3" : "75", with_nested_markets: "true" });
  if (series) params.set("series_ticker", series);
  const result = await fetch(`${demoRoot}/events?${params}`, {
    signal: AbortSignal.timeout(7000), next: { revalidate: 30 },
  });
  if (!result.ok) throw new Error(`Kalshi HTTP ${result.status}`);
  const data: { events?: KalshiEvent[] } = await result.json();
  if (!Array.isArray(data.events)) throw new Error("Invalid Kalshi response.");
  const now = Date.now();
  return data.events.flatMap(event => {
    const topics = classify?.(event);
    return (event.markets ?? []).flatMap(row => {
      if (!row?.ticker || !row.title || row.market_type !== "binary" || row.status !== "active" ||
          !row.close_time || !(Date.parse(row.close_time) > now)) return [];
      const volume = Number(row.volume_24h_fp);
      return [{
        ticker: row.ticker, title: marketTitle(row.title, row.yes_sub_title), event: row.event_ticker ?? event.event_ticker ?? null, category: event.category?.trim() || "Other",
        ...topics,
        yes: ask(row.yes_ask_dollars), no: ask(row.no_ask_dollars), closeAt: row.close_time,
        createdAt: row.created_time && Number.isFinite(Date.parse(row.created_time)) ? row.created_time : null,
        volume24h: row.volume_24h_fp?.trim() && Number.isFinite(volume) && volume >= 0 ? volume : null,
      }];
    });
  });
}

export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("event");
  // The general event page skews toward long horizons. Include shorter series too.
  const series = events.find(event => event.slug === slug)?.series ?? ["KXBTCD", "KXFEDDECISION", "KXNBAGAME"];
  const classify = await marketClassifier();
  const results = await Promise.allSettled([loadEvents(classify), ...series.map(s => loadEvents(classify, s))]);
  const markets = new Map<string, Market>();
  for (const result of results) {
    if (result.status === "fulfilled") for (const market of result.value) markets.set(market.ticker, market);
  }
  const partial = results.some(r => r.status === "rejected");
  if (!markets.size && partial) {
    return Response.json({ error: "Kalshi data is temporarily unavailable." }, { status: 502 });
  }
  return Response.json({ markets: [...markets.values()], partial });
}
