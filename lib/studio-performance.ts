import type { Observation } from "./lead-history.ts";
import type { TicketMarket } from "./ticket-history.ts";

type Trade = {
  owner: string;
  copied: string | null;
  opened: number;
  closed: boolean;
  closedAt: number | null;
  market: string;
  side: string;
  entry: number;
  mark: number | null;
  qty: number;
  fee: number;
  share: number;
  pnl: number | null;
};

export function performanceTrades<T extends Trade>(positions: T[], owner: string, leadSince: number | null) {
  return positions.filter(p => p.owner === owner && (leadSince === null
    ? !!p.copied
    : !p.copied && p.opened >= leadSince));
}

export function netMicros(p: Pick<Trade, "pnl" | "fee" | "share">) {
  return p.pnl === null ? null : p.pnl * 10000 - p.fee - p.share;
}

// Wallet-wide studio_history totals cannot be split retrospectively. Replay only
// dated marks and confirmed exits of the positions in this performance series.
export function performanceHistory(trades: Trade[], markets: TicketMarket[], now: number): Observation[] {
  if (!trades.length || trades.some(p => p.pnl === null)) return [];
  const events = new Map<number, { total: number; realized: number; cost: number; fills: string[] }>();
  function add(at: number, total: number, realized = 0, cost = 0, fill?: string) {
    const delta = events.get(at) ?? { total: 0, realized: 0, cost: 0, fills: [] };
    delta.total += total;
    delta.realized += realized;
    delta.cost += cost;
    if (fill) delta.fills.push(fill);
    events.set(at, delta);
  }
  for (const trade of trades) {
    let value = -trade.fee;
    const cost = Math.round(trade.entry * trade.qty * 10000);
    const order = trade.qty + " " + trade.side;
    add(trade.opened, value, 0, cost, "Opened " + order);
    const end = trade.closed ? trade.closedAt : now;
    if (end !== null) {
      for (const { at, yes } of markets.find(m => m.id === trade.market)?.marks ?? []) {
        if (at === null || at <= trade.opened || at >= end) continue;
        const price = trade.side === "YES" ? yes : 100 - yes;
        const next = Math.round((price - trade.entry) * trade.qty) * 10000 - trade.fee;
        add(at, next - value);
        value = next;
      }
    }
    // A legacy settlement without a timestamp is only known at observation time.
    const final = netMicros(trade)!;
    if (trade.closed) {
      const dated = end !== null && end >= trade.opened;
      const prices = trade.mark === null ? "" : ` · ${Number(trade.entry.toFixed(4))}¢ → ${trade.mark}¢`;
      const result = final === 0 ? "Break-even" : (final > 0 ? "+" : "") + final / 1e6 + " tUSD";
      const label = (dated ? "Closed " : "Settlement observed · ") + order + prices + " · " + result;
      add(dated ? end : now, final - value, final, -cost, label);
    } else if (final !== value) add(now, final - value);
  }
  const first = Math.min(...trades.map(p => p.opened));
  const history: Observation[] = [{ at: String(first - 1), total: "0", realized: "0", cost: "0" }];
  let total = 0, realized = 0, cost = 0;
  for (const [at, delta] of [...events].sort(([a], [b]) => a - b)) {
    total += delta.total;
    realized += delta.realized;
    cost += delta.cost;
    const point = {
      at: String(at), total: String(total / 10000), realized: String(realized / 10000),
      cost: String(cost / 10000), fill: delta.fills.join(" · ") || undefined,
    };
    const previous = history.at(-1)!;
    if (point.fill || previous.total !== point.total || previous.realized !== point.realized)
      history.push(point);
  }
  return history;
}
