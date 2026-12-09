import { tierCapital, tiers, type Tier } from "./products.ts";
import { MINIMUM, productValue, strategies, type Ledger } from "./strategies.ts";

export const VAULT_APY = 0.05;
export const vaultHorizons = {
  short: { title: "Short", days: 30 },
  medium: { title: "Medium", days: 60 },
  long: { title: "Long", days: 90 },
} as const;
export type VaultHorizon = keyof typeof vaultHorizons;

export const vaultProfiles = {
  income: { title: "Income", description: "Prioritize lower exposure", risk: 15, maxExposure: 10,
    weights: { senior: 100, mezzanine: 0, junior: 0 } },
  balanced: { title: "Balanced", description: "Blend two payout priorities", risk: 50, maxExposure: 25,
    weights: { senior: 60, mezzanine: 40, junior: 0 } },
  speculation: { title: "Speculation", description: "Seek upside with first-loss exposure", risk: 85, maxExposure: 50,
    weights: { senior: 15, mezzanine: 30, junior: 55 } },
} satisfies Record<string, { title: string; description: string; risk: number; maxExposure: number; weights: Record<Tier, number> }>;
export type VaultProfile = keyof typeof vaultProfiles;

export type CycleScenario = "worst" | "mixed" | "best";
export const vaultScenarios: Record<CycleScenario, string> = {
  worst: "All modeled positions lose",
  mixed: "Combined mixed outcomes",
  best: "All modeled positions win",
};

export type VaultQuote = {
  objective: VaultProfile;
  horizon: VaultHorizon;
  budget: number;
  basketId?: string;
  lines: { tier: Tier; weight: number; amount: number }[];
  prediction: number;
  lending: number;
  interest: number;
  predictionProceeds: Record<CycleScenario, number>;
};

type Cycle = { id: string; quote: VaultQuote; startedAt: number };
type Settlement = {
  cycleId: string;
  scenario: CycleScenario;
  predictionProceeds: number;
  lendingPrincipal: number;
  interest: number;
  total: number;
  pnl: number;
};
type Movement = { id: string; action: "topup" | "deposit" | "withdraw"; amount: number };

export type Vault = {
  available: number;
  cycle?: Cycle;
  receipts: Settlement[];
  transfers: Movement[];
};

export function vaultFor(ledger: Ledger): Vault {
  return ledger.vault ?? { available: 0, receipts: [], transfers: [] };
}

export function paperTransfer(ledger: Ledger, action: Movement["action"], amount: number, id: string): Ledger {
  const vault = vaultFor(ledger);
  if (vault.transfers.some((movement) => movement.id === id)) return ledger;
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 9_999_999) throw new Error("Enter a valid paper USDC amount.");
  const direction = action === "deposit" ? -1 : 1;
  const cash = ledger.cash + direction * amount;
  const available = vault.available + (action === "topup" ? 0 : -direction * amount);
  if (cash < 0) throw new Error("There is not enough USDC in the paper wallet.");
  if (available < 0) throw new Error("This amount exceeds the liquid balance in the vault.");
  return { ...ledger, cash, vault: {
    ...vault, available, transfers: [{ id, action, amount }, ...vault.transfers],
  } };
}

export function quoteVault(ledger: Ledger, objective: VaultProfile, horizon: VaultHorizon): VaultQuote {
  const vault = vaultFor(ledger);
  if (vault.cycle) throw new Error("Settle the active cycle before allocating again.");
  const budget = vault.available;
  if (budget < MINIMUM) throw new Error("Transfer at least 25 paper USDC into the vault.");
  const profile = vaultProfiles[objective];
  const { days } = vaultHorizons[horizon];
  const basket = strategies.filter((strategy) => strategy.horizonDays <= days)
    .sort((first, second) => second.horizonDays - first.horizonDays)[0];
  const selectedTiers = tiers.filter((tier) => profile.weights[tier] > 0);
  // Whole USDC increments keep the target tranche weights exact to the cent.
  const capacity = Math.min(...selectedTiers.map((tier) => Math.floor(tierCapital(tier) / profile.weights[tier])));
  const lots = Math.min(capacity, Math.floor(budget * profile.maxExposure / 10_000));
  const lines = basket && lots * 100 >= MINIMUM ? selectedTiers.map((tier) => ({
    tier, weight: profile.weights[tier], amount: lots * profile.weights[tier],
  })) : [];
  const prediction = lines.reduce((total, { amount }) => total + amount, 0);
  const proceeds = (scenario: number) => basket ? lines.reduce((total, { tier, amount }) =>
    total + productValue(basket, tier, amount, scenario), 0) : 0;
  const lending = budget - prediction;
  return {
    objective, horizon, budget, basketId: prediction ? basket.id : undefined, lines, prediction, lending,
    interest: Math.floor(lending * ((1 + VAULT_APY) ** (days / 365) - 1)),
    predictionProceeds: { worst: proceeds(0), mixed: proceeds(1), best: proceeds(2) },
  };
}

export function deployVault(ledger: Ledger, quote: VaultQuote, id: string, startedAt: number): Ledger {
  const vault = vaultFor(ledger);
  if (vault.cycle?.id === id || vault.receipts.some((receipt) => receipt.cycleId === id)) return ledger;
  const current = quoteVault(ledger, quote.objective, quote.horizon);
  if (JSON.stringify(current) !== JSON.stringify(quote)) throw new Error("Vault balances changed. Review a new allocation.");
  return { ...ledger, vault: { ...vault, available: 0, cycle: { id, quote: current, startedAt } } };
}

export function settleVault(ledger: Ledger, cycleId: string, scenario: CycleScenario): Ledger {
  const vault = vaultFor(ledger);
  if (vault.receipts.some((receipt) => receipt.cycleId === cycleId)) return ledger;
  if (!vault.cycle || vault.cycle.id !== cycleId) throw new Error("The active vault cycle changed.");
  const { quote } = vault.cycle;
  const predictionProceeds = quote.predictionProceeds[scenario];
  const total = predictionProceeds + quote.lending + quote.interest;
  const receipt = {
    cycleId, scenario, predictionProceeds, lendingPrincipal: quote.lending,
    interest: quote.interest, total, pnl: total - quote.budget,
  };
  return { ...ledger, vault: { ...vault, available: vault.available + total, cycle: undefined,
    receipts: [receipt, ...vault.receipts] } };
}
