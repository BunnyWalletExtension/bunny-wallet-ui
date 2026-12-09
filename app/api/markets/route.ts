type KalshiRow = {
  ticker?: string;
  title?: string;
  yes_ask_dollars?: string;
  no_ask_dollars?: string;
  close_time?: string;
  market_type?: string;
  event_ticker?: string;
};

export async function GET() {
  try {
    const result = await fetch("https://external-api.kalshi.com/trade-api/v2/markets?status=open&limit=24&mve_filter=exclude", {
      signal: AbortSignal.timeout(7000),
      next: { revalidate: 30 },
    });
    if (!result.ok) throw new Error(`Kalshi HTTP ${result.status}`);
    const data: { markets?: KalshiRow[] } = await result.json();
    if (!Array.isArray(data.markets)) throw new Error("Invalid Kalshi response.");
    const markets = data.markets.flatMap((row) => {
      if (!row?.ticker || !row.title || row.market_type !== "binary") return [];
      const ask = (value?: string) => {
        const price = Number(value);
        return typeof value === "string" && price > 0 && price <= 1 ? price : null;
      };
      const closeAt = row.close_time && Number.isFinite(Date.parse(row.close_time)) ? row.close_time : null;
      return [{
        ticker: row.ticker,
        title: row.title,
        event: typeof row.event_ticker === "string" ? row.event_ticker : null,
        yes: ask(row.yes_ask_dollars),
        no: ask(row.no_ask_dollars),
        closeAt,
      }];
    });
    return Response.json({ markets });
  } catch {
    return Response.json({ error: "Kalshi data is temporarily unavailable." }, { status: 502 });
  }
}
