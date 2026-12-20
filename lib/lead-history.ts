export type Observation = { at: string; total: string | null; realized: string };

export function leadHistory(rows: Observation[], metric: "total" | "realized", days: number, now: number) {
  const start = days ? now - days * 86400000 : -Infinity;
  let base = 0,
    peak = 0,
    drawdown = 0;
  const points: { at: number; value: number }[] = [];
  for (const row of rows) {
    if (row[metric] === null || +row.at > now) continue;
    if (+row.at < start) {
      base = Number(row[metric]);
      continue;
    }
    const value = Number(row[metric]) - base;
    peak = Math.max(peak, value);
    drawdown = Math.max(drawdown, peak - value);
    points.push({ at: +row.at, value });
  }
  return { points, drawdown };
}
