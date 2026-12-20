// All amounts are integer paper cents. Round once per order, then split the fee.
export function directCost(qty: number, price: number, own: boolean) {
  const cost = qty * price;
  const fee = Math.round(cost / 100);
  const reward = own ? 0 : Math.round(fee / 5);
  return { cost, fee, reward, total: cost + fee };
}
export function contractsFor(budget: number, price: number) {
  let qty = Math.floor(budget / price);
  while (qty > 0 && directCost(qty, price, false).total > budget) qty--;
  return qty;
}

// Percentage applies to the lead's original order cost, before fees.
// A null ratio targets a fixed spend. Only whole contracts can be filled.
export function copyContracts(
  leadCost: number,
  price: number,
  ratio: number | null,
  cap: number,
  available: number,
) {
  const target = ratio === null ? cap : Math.floor((leadCost * ratio) / 100);
  return Math.max(0, Math.floor(Math.min(target, cap, available) / price));
}

export type StudioLimits = {
  cap_cents: number;
  ratio_pct: number | null;
  budget_cents: number | null;
  max_open: number | null;
  gap_cents: number | null;
  copy_side: "YES" | "NO" | null;
};
type Holding = { qty: number; entry: number; closed: boolean; owner: string; leader: string | null };
export function openCopyCost(positions: Holding[], wallet: string, lead: string) {
  const live = positions.filter((p) => p.owner === wallet && p.leader === lead && !p.closed);
  return { count: live.length, cost: live.reduce((n, p) => n + Math.round(p.qty * p.entry), 0) };
}

export function studioLimit(
  plan: StudioLimits,
  signal: { qty: number; entry: number; side: string; mark: number | null; owner: string },
  positions: Holding[],
  wallet: string,
) {
  const blocked = (reason: string) => ({ qty: 0, reason });
  if (!signal.mark || signal.mark < 1) return blocked("Price unavailable");
  if (plan.copy_side && plan.copy_side !== signal.side) return blocked("Side excluded by copy settings");
  if (plan.gap_cents != null && signal.mark > signal.entry + plan.gap_cents + 1e-8)
    return blocked("Above your entry price limit");
  const { count, cost } = openCopyCost(positions, wallet, signal.owner);
  if (plan.max_open != null && count >= plan.max_open) return blocked("Open position limit reached");
  const remaining = plan.budget_cents == null ? plan.cap_cents : plan.budget_cents - cost;
  if (remaining < signal.mark && plan.budget_cents != null) return blocked("Open budget reached");
  const qty = copyContracts(
    Math.round(signal.qty * signal.entry),
    signal.mark,
    plan.ratio_pct,
    plan.cap_cents,
    remaining,
  );
  return qty ? { qty: Math.min(1000, qty), reason: "" } : blocked("Below one contract");
}
