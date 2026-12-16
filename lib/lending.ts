export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const KAMINO_VAULT = "HDsayqAsDWy3QvANGqh2yNraqcD8Fnjgh73Mhb3WRS5E";
export const lenders = {
  jupiter: { name: "Jupiter Lend", pool: "USDC Earn", url: "https://jup.ag/lend/earn", minimum: 1n, version: "legacy" },
  kamino: { name: "Kamino Earn", pool: "Steakhouse USDC", url: `https://kamino.com/earn/vault/${KAMINO_VAULT}`, minimum: 100_000n, version: 0 },
} as const;

export type Lender = keyof typeof lenders;
export type LendingAction = "deposit" | "withdraw";
export const providers: readonly Lender[] = ["jupiter", "kamino"];
export const depositLender = "kamino" as const;
export const MAX_RATE_AGE_MS = 120_000;
export type LendingRate = { baseRate: number; observedAt: number };
export type LendingPosition = { usdc: string; stakedShares?: string };
export type LiveLending = {
  rates: Record<Lender, LendingRate | null>;
  wallet?: string;
  available?: string | null;
  positions?: Record<Lender, LendingPosition | null>;
};

export function usdcUnits(input: string) {
  const match = /^(\d{1,10})(?:\.(\d{1,6}))?$/.exec(input.trim());
  if (!match) return null;
  const units = BigInt(match[1]) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"));
  return units > 0n ? units : null;
}

export function decimalUsdc(units: bigint) {
  const fraction = (units % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${units / 1_000_000n}${fraction && `.${fraction}`}`;
}

export function reserveUnits(input: string) {
  return /^0{1,10}(?:\.0{1,6})?$/.test(input.trim()) ? 0n : usdcUnits(input);
}

export type IdlePlan =
  | { state: "ready"; lender: Lender; amount: string; reserve: string; baseRate: number }
  | { state: "invalidReserve" | "balanceUnavailable" | "noIdle" | "noRoute" };

export function planIdleLending(snapshot: LiveLending | undefined, reserve: string,
  eligible: readonly Lender[] = providers, now = Date.now()): IdlePlan {
  const held = reserveUnits(reserve);
  if (held === null) return { state: "invalidReserve" };
  const balance = snapshot?.available == null ? null : reserveUnits(snapshot.available);
  if (!snapshot || balance === null) return { state: "balanceUnavailable" };
  const amount = balance - held;
  if (amount <= 0n) return { state: "noIdle" };

  let best: Extract<IdlePlan, { state: "ready" }> | undefined;
  for (const lender of providers) {
    const rate = snapshot.rates[lender];
    if (!eligible.includes(lender) || amount < lenders[lender].minimum ||
        !rate || now - rate.observedAt > MAX_RATE_AGE_MS || !Number.isFinite(rate.baseRate)) continue;
    if (!best || rate.baseRate > best.baseRate) {
      best = { state: "ready", lender, amount: decimalUsdc(amount), reserve: decimalUsdc(held), baseRate: rate.baseRate };
    }
  }
  return best ?? { state: "noRoute" };
}

// The lending endpoint rechecks the remaining balance against a fresh wallet snapshot.
export function vaultDeposit(snapshot: LiveLending | undefined, input: string, now = Date.now()) {
  const amount = usdcUnits(input);
  const balance = snapshot?.available == null ? null : reserveUnits(snapshot.available);
  if (amount === null) return { error: "Enter a positive USDC amount with up to 6 decimals." };
  if (amount < lenders[depositLender].minimum) {
    return { error: `Minimum deposit is ${decimalUsdc(lenders[depositLender].minimum)} USDC.` };
  }
  if (balance === null) return { error: "Wallet balance unavailable." };
  if (amount > balance) return { error: "Amount exceeds your available USDC." };
  const plan = planIdleLending(snapshot, decimalUsdc(balance - amount), [depositLender], now);
  if (plan.state !== "ready") return { error: "Refresh the vault rate to continue." };
  return { plan };
}
