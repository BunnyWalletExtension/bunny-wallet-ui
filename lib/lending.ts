export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const KAMINO_VAULT = "HDsayqAsDWy3QvANGqh2yNraqcD8Fnjgh73Mhb3WRS5E";
export const lenders = {
  jupiter: { name: "Jupiter Lend", pool: "USDC Earn", url: "https://jup.ag/lend/earn" },
  kamino: { name: "Kamino Earn", pool: "Steakhouse USDC", url: `https://kamino.com/earn/vault/${KAMINO_VAULT}` },
} as const;

export type Lender = keyof typeof lenders;
export type LendingAction = "deposit" | "withdraw";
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
