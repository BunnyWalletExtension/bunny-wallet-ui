import { marketPnl } from "./paper-margin.ts";
import type { Ledger } from "./strategies.ts";

const DAY = 86_400_000;
const calendar = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "numeric", day: "numeric",
});

export const pnlRanges = [7, 30, 90] as const;
export type PnlRange = typeof pnlRanges[number];
export type DailyPnl = { day: string; pnl: number; cumulative: number; settlements: number };

function calendarDay(timestamp: number) {
  const parts = calendar.formatToParts(timestamp);
  const number = (name: "year" | "month" | "day") => Number(parts.find(({ type }) => type === name)?.value);
  return Date.UTC(number("year"), number("month") - 1, number("day"));
}

export function pnlHistory(ledger: Ledger, range: PnlRange, now: number, chain:readonly {pnl:number;settledAt?:number}[]=[]) {
  const today = calendarDay(now);
  const dated = new Map<number, { pnl: number; settlements: number }>();
  let undated = 0;

  function add(pnl: number | undefined, time: number | undefined, micro=false) {
    if (time === undefined || !Number.isFinite(time) || Math.abs(time) > 8.64e15 ||
      typeof pnl !== "number" || !(micro?Number.isFinite(pnl):Number.isSafeInteger(pnl))) {
      undated++;
      return;
    }
    const day = calendarDay(time);
    if (day > today) return;
    const entry = dated.get(day) ?? { pnl: 0, settlements: 0 };
    entry.pnl += pnl;
    entry.settlements++;
    dated.set(day, entry);
  }

  for (const key of Object.keys(ledger.outcomes)) {
    const event = ledger.settlements?.[key];
    add(event?.pnl, event?.settledAt);
  }
  for (const receipt of ledger.vault?.receipts ?? []) add(receipt.pnl, receipt.settledAt);

  for (const order of ledger.marketPositions ?? []) {
    if (order.result) add(marketPnl(order, order.result), order.settledAt);
  }

  for(const row of chain)add(row.pnl,row.settledAt,true);

  let cumulative = 0;
  const days = Array.from({ length: range }, (_, index): DailyPnl => {
    const date = today - (range - 1 - index) * DAY;
    const { pnl = 0, settlements = 0 } = dated.get(date) ?? {};
    cumulative += pnl;
    return { day: new Date(date).toISOString().slice(0, 10), pnl, cumulative, settlements };
  });
  return { days, undated };
}
