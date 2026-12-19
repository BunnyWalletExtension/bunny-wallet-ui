export type YieldPoint = { time: number; apy: number; tvl: number };
export const DAY = 86_400_000;

export function lendingHistory(data: unknown, now = Date.now()): YieldPoint[] {
  if (!Array.isArray(data)) throw Error("Invalid history");
  const days = new Map<number,YieldPoint>();
  for (const row of data) {
    const time = Date.parse(row?.timestamp);
    if (!Number.isFinite(time) || time > now || time <= now - 91 * DAY ||
        typeof row.apyActual !== "string" || !row.apyActual.trim() ||
        typeof row.tvl !== "string" || !row.tvl.trim()) continue;
    const apy = Number(row.apyActual), tvl = Number(row.tvl);
    if (!Number.isFinite(apy) || !Number.isFinite(tvl) || tvl < 0) continue;
    const day = Math.floor(time / DAY);
    if ((days.get(day)?.time ?? 0) < time) days.set(day,{time,apy,tvl});
  }
  if (days.size < 2) throw Error("Insufficient history");
  return [...days.values()].sort((a,b)=>a.time-b.time).slice(-90);
}
