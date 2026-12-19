import { emptyLedger, type PaperMarketPosition, type Side } from "../lib/strategies.ts";
import type { Bid } from "../lib/portfolio.ts";

// Daily realized P&L in half dollars. Zero denotes a day without settlements.
const results = [
  12, 8,-16, 0, 24, 13,-10, 9, 6,-22, 5, 0, 15, 8,-12, 20, 9,-18,-11, 6, 0, 17, 12, 4,-16, 8, 14,-12, 6, 11,
  -8, 0, 16, 7, 12,-14, 9,-18, 0, 8, 22, 6,-12, 9, 14,-19, 0,-10, 7, 16, 11, 8,-15, 0, 9, 24,-12, 5, 14,-8,
  10, 6,-12, 9, 20, 0,-16,-9, 5, 12, 22,-11, 14, 7, 0,-19, 9, 17, 11,-8, 14, 23, 0,-18,-9, 7, 16, 6, 21, 12,
];

const positions: [string, string, Side, number, number, number, number][] = [
  ["BTC", "Bitcoin above $100,000 in 30 days?", "YES", 240, 42, 58, 30],
  ["FED", "Fed rate cut at the next meeting?", "NO", 180, 55, 63, 28],
  ["SPX", "S&P 500 closes higher in seven days?", "YES", 150, 61, 54, 7],
  ["ETH", "Ethereum above $4,000 in 90 days?", "YES", 125, 36, 45, 90],
  ["CPI", "US inflation below 2.5% next month?", "NO", 100, 48, 44, 30],
];

const dailyMarkets = [
  ["ETH", "Ethereum above $3,500 at noon?"],
  ["GOLD", "Gold closes higher today?"],
  ["SPX", "S&P 500 gains more than 0.5%?"],
  ["BTC", "Bitcoin above $95,000 at 4 PM?"],
  ["OIL", "Crude oil settles above $70?"],
  ["NDX", "Nasdaq 100 closes in the green?"],
  ["EUR", "Euro above $1.10 at the close?"],
  ["TSLA", "Tesla gains more than 2% today?"],
  ["SOL", "Solana above $150 at noon?"],
  ["NVDA", "Nvidia closes above yesterday’s high?"],
];

export function demoPortfolio(now: number) {
  const ledger = emptyLedger();
  const bids = new Map<string, Bid>();
  const orders: PaperMarketPosition[] = [];
  const day = 86_400_000;
  results.forEach((gain, index) => {
    if (!gain) return;
    const settledAt = now - (results.length - 1 - index) * day;
    const [symbol, title] = dailyMarkets[index % dailyMarkets.length];
    const ticker = symbol + "-" + new Date(settledAt + 7 * 3600000).toISOString().slice(0, 10);
    const side = index % 3 === 0 ? "NO" : "YES";
    const quantity = [25, 40, 50, 60][index % 4];
    const costCents = (gain > 0 ? quantity * 100 : 0) - gain * 50;
    orders.push({
      id: ticker, ticker, title, side, quantity, costCents,
      result: gain > 0 ? side : side === "YES" ? "NO" : "YES",
      settledAt, closeAt: new Date(settledAt).toISOString(),
    });
    ledger.cash += gain * 50;
  });
  for (const [ticker, title, side, quantity, entry, bid, daysToClose] of positions) {
    const costCents = quantity * entry;
    orders.push({ id: ticker, ticker, title, side, quantity, costCents, closeAt: new Date(now + daysToClose * day).toISOString() });
    ledger.cash -= costCents;
    bids.set(ticker, { yesBid: side === "YES" ? bid / 100 : null, noBid: side === "NO" ? bid / 100 : null });
  }
  ledger.marketPositions = orders;
  return { ledger, bids };
}
