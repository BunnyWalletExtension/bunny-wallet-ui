type Trade = { owner: string; leader: string | null; pnl: number | null; closed: boolean; share: number };
// P&L is in cents, transfers are in tUSD base units. Only new net realized profit is charged.
export function profitShare(rows: Trade[], target: Trade) {
  if (!target.leader || target.closed || !target.pnl || target.pnl <= 0) return 0;
  const previous = rows.filter((r) => r.owner === target.owner && r.leader === target.leader && r.closed);
  if (previous.some((r) => r.pnl === null)) throw Error("Unknown settlement");
  const due = previous.reduce((n, r) => n + (r.pnl ?? 0) * 1000 - r.share, target.pnl * 1000);
  return Math.max(0, Math.min(target.pnl * 1000, due));
}

type Closeable = Trade & { position: string; mark: number | null; qty: number };
// Settle losses before profits so the withdrawal share reflects losses in this batch too.
export function closePlan<T extends Closeable>(rows: T[], owner: string) {
  const settled: Trade[] = rows.filter((p) => p.owner === owner && p.closed);
  const open = rows.filter((p) => p.owner === owner && !p.closed).sort((a, b) => (a.pnl ?? 0) - (b.pnl ?? 0));
  return open.map((p) => {
    if (p.mark === null || p.pnl === null) throw Error("A current price is missing. Refresh before closing.");
    const share = profitShare(settled, p);
    settled.push({ ...p, closed: true, share });
    return { trade: p, share, net: Math.round(p.mark * p.qty * 10000) - share };
  });
}
