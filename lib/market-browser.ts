export type Market = {
  ticker: string;
  title: string;
  category: string;
  topics?: string[];
  topicModel?: "T0" | "T4";
  event: string | null;
  yes: number | null;
  no: number | null;
  closeAt: string;
  createdAt: string | null;
  volume24h: number | null;
};

export function marketTitle(title: string, subtitle?: string) {
  const outcome = subtitle?.trim();
  return outcome && !title.toLowerCase().includes(outcome.toLowerCase()) ? `${title} · ${outcome}` : title;
}

export function marketTopics(market: Market) {
  return market.topics?.length ? market.topics : [market.category];
}

export const marketSorts = ["24h volume", "Ending soon", "Newest", "Competitive"] as const;
export type MarketSort = typeof marketSorts[number];

export function filterMarkets(markets: Market[], query: string, category: string, order: MarketSort) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const distance = (m: Market) => m.yes === null ? Infinity : Math.abs(m.yes - 0.5);
  return markets.filter(m => {
    if (category && !marketTopics(m).includes(category)) return false;
    const text = [m.title, m.ticker, m.category, m.event, ...(m.topics ?? [])].join(" ").toLowerCase();
    return terms.every(term => text.includes(term));
  }).sort((a, b) => {
    switch (order) {
      case "24h volume": return (b.volume24h ?? -1) - (a.volume24h ?? -1);
      case "Ending soon": return Date.parse(a.closeAt) - Date.parse(b.closeAt);
      case "Newest": return (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0);
      case "Competitive": return distance(a) - distance(b);
    }
  });
}
