export type RelatedMarket = {
  ticker: string;
  title: string;
  closeAt: string;
  yes: number | null;
  no: number | null;
  reason: string;
};

export type RelatedMarketResults =
  | { method: "llm" | "keywords"; markets: RelatedMarket[] }
  | { method: "preview" | "similarity"; mode: "direct" | "event" | "abstain"; events: string[]; titles?: (string | null)[]; markets: RelatedMarket[] };

const stop = new Set("about after again and are before being could calendar event first follow for from have just like next only over prediction should social still than that the their them then there these they thing this those through today under very want was were what when where which while will with would yet your".split(" "));

function words(text: string) {
  return new Set((text.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? []).filter((word) => !stop.has(word)));
}

export function rankMarkets(markets: Omit<RelatedMarket, "reason">[], body: string, context: string) {
  const direct = words(body);
  const background = words(context);
  return markets.flatMap((market) => {
    const title = words(market.title);
    const evidence = [...title].filter((word) => direct.has(word));
    const contextual = [...title].filter((word) => background.has(word) && !direct.has(word));
    if (!evidence.length && contextual.length < 2) return [];
    const score = 3 * evidence.length + contextual.length;
    const reason = (evidence.length ? evidence : contextual).slice(0, 4).join(", ");
    return [{ market: { ...market, reason: `Shared terms: ${reason}.` }, score }];
  }).sort((left, right) => right.score - left.score ||
    left.market.closeAt.localeCompare(right.market.closeAt)).slice(0, 36).map(({ market }) => market);
}
