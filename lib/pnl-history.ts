import type { Ledger } from "./strategies.ts";

const DAY = 86_400_000;
const calendar = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "numeric", day: "numeric",
});

export const pnlRanges = [7, 30, 90] as const;
export type PnlRange = typeof pnlRanges[number];
export type DailyPnl = { day: string; pnl: number; cumulative: number; settlements: number };

const samplePnl = [
  1280, 0, -460, 940, 1630, -2320, 0, 2280, 0, -1030,
  2360, 520, -1350, 0, 2860, -920, 560, 0, 1375, 260,
  0, -1980, 1120, 1810, 0, -770, 2850, 920, -1510, 2730,
];

function calendarDay(timestamp: number) {
  const parts = calendar.formatToParts(timestamp);
  const number = (name: "year" | "month" | "day") => Number(parts.find(({ type }) => type === name)?.value);
  return Date.UTC(number("year"), number("month") - 1, number("day"));
}

export function pnlHistory(ledger: Ledger, range: PnlRange, now: number) {
  const today = calendarDay(now);
  const dated = new Map<number, { pnl: number; settlements: number }>();
  let undated = 0;

  function add(pnl: number | undefined, time: number | undefined) {
    if (time === undefined || !Number.isFinite(time) || Math.abs(time) > 8.64e15 ||
      typeof pnl !== "number" || !Number.isSafeInteger(pnl)) {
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

  const sample = dated.size === 0;
  let cumulative = 0;
  const days = Array.from({ length: range }, (_, index): DailyPnl => {
    const date = today - (range - 1 - index) * DAY;
    const sampleIndex = ((date / DAY) % samplePnl.length + samplePnl.length) % samplePnl.length;
    const pnl = sample ? samplePnl[sampleIndex] : dated.get(date)?.pnl ?? 0;
    cumulative += pnl;
    return { day: new Date(date).toISOString().slice(0, 10), pnl, cumulative,
      settlements: sample ? Number(pnl !== 0) : dated.get(date)?.settlements ?? 0 };
  });
  return { days, sample, undated };
}
