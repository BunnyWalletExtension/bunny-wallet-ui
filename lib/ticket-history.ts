export type Mark = { at: number | null; yes: number };
export type TicketMarket = { id: string; yes: number; marks?: Mark[]; observed_ms?: number };

export function recordedHistory(market: TicketMarket, days: number, now: number) {
  const end = (market.observed_ms ?? now) / 1000;
  const marks = market.marks ?? [];
  // Older quote sequences have no clock. Show only their order, never a synthetic date.
  if (days === 0 && marks.some((mark) => mark.at === null)) {
    const series = marks.map((m) => m.yes);
    if (series.at(-1) === market.yes) series.pop();
    return {
      ordinal: true,
      start: 0,
      end: Math.max(1, series.length),
      bars: series.map((yes, time) => ({ time, yes: yes / 100, no: (100 - yes) / 100 })),
      yes: market.yes / 100,
      no: (100 - market.yes) / 100,
    };
  }
  const cutoff = days ? end - days * 86400 : 0;
  const bars = marks
    .filter((m): m is Mark & { at: number } => m.at !== null)
    .filter((m) => m.at / 1000 >= cutoff && m.at / 1000 < end && m.yes >= 0 && m.yes <= 100)
    .map((m) => ({ time: m.at / 1000, yes: m.yes / 100, no: (100 - m.yes) / 100 }))
    .sort((a, b) => a.time - b.time);
  return {
    start: days === 0 ? (bars[0]?.time ?? end - 1) : cutoff,
    end,
    bars,
    yes: market.yes / 100,
    no: (100 - market.yes) / 100,
  };
}
