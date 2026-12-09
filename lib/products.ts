export const POOL_CAPITAL = 500_000;
export const EARN_APY = 0.05;
export const EARN_DAYS = 30;

export const tiers = ["senior", "mezzanine", "junior"] as const;
export type Tier = typeof tiers[number];
export type Product = "basket" | Tier | "earn-note";

export const products = {
  basket: { title: "Basket", description: "Direct exposure to the whole basket." },
  senior: { title: "Senior", description: "First in line for capital repayment." },
  mezzanine: { title: "Mezzanine", description: "Absorbs losses after Junior." },
  junior: { title: "Junior", description: "Absorbs losses first and receives residual profit." },
  "earn-note": { title: "Earn Note", description: "Uses modeled interest to buy positions and keeps principal aside." },
} satisfies Record<Product, { title: string; description: string }>;

const capitalWeight: Record<Tier, number> = { senior: 60, mezzanine: 25, junior: 15 };
export const profitCap = { senior: 3, mezzanine: 8 } as const;

export function tierCapital(tier: Tier) {
  return POOL_CAPITAL * capitalWeight[tier] / 100;
}

export function isTier(product: Product | undefined): product is Tier {
  return product === "senior" || product === "mezzanine" || product === "junior";
}

export function distributePool(proceeds: number): Record<Tier, number> {
  // Settle all principal in priority order, then allocate any remaining profit.
  const senior = Math.min(proceeds, tierCapital("senior"));
  const mezzanine = Math.min(proceeds - senior, tierCapital("mezzanine"));
  const junior = Math.min(proceeds - senior - mezzanine, tierCapital("junior"));
  const profit = proceeds - senior - mezzanine - junior;
  const seniorProfit = Math.min(profit, tierCapital("senior") * profitCap.senior / 100);
  const mezzanineProfit = Math.min(profit - seniorProfit, tierCapital("mezzanine") * profitCap.mezzanine / 100);
  return { senior: senior + seniorProfit, mezzanine: mezzanine + mezzanineProfit,
    junior: junior + profit - seniorProfit - mezzanineProfit };
}

export function tierProceeds(tier: Tier, amount: number, poolProceeds: number) {
  return Math.floor(distributePool(poolProceeds)[tier] * amount / tierCapital(tier));
}

export function modeledInterest(principal: number) {
  return Math.floor(principal * ((1 + EARN_APY) ** (EARN_DAYS / 365) - 1));
}
