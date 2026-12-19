import type { Vault } from "./vault.ts";
import { isTier, modeledInterest, POOL_CAPITAL, tierCapital, tierProceeds, type Product } from "./products.ts";

export type Side = "YES" | "NO";

export type Leg = {
  question: string;
  group: string;
  drivers?: string[];
  side: Side;
  weight: number;
  entryCents: number;
  bidCents: number;
};

export type Strategy = {
  id: string;
  name: string;
  category: "Macro" | "Technology";
  horizon: string;
  horizonDays: number;
  summary: string;
  thesis: string;
  legs: Leg[];
  scenarios: { title: string; wins: boolean[] }[];
};

export const strategies: Strategy[] = [
  {
    id: "macro-signals",
    name: "Macro Signals",
    category: "Macro",
    horizon: "30-day model",
    horizonDays: 30,
    summary: "A basket of US inflation, monetary policy and labour market outcomes.",
    thesis: "The manager spreads the allocation over three economic releases. Each position has a defined side and target weight before the cohort opens.",
    legs: [
      { question: "Will US headline CPI stay below 3%?", group: "Inflation", drivers: ["US interest rate outlook"], side: "YES", weight: 40, entryCents: 58, bidCents: 55 },
      { question: "Will the Fed cut at its next decision?", group: "Monetary policy", drivers: ["US interest rate outlook"], side: "YES", weight: 35, entryCents: 54, bidCents: 51 },
      { question: "Will US unemployment rise above 5%?", group: "Labour market", side: "NO", weight: 25, entryCents: 65, bidCents: 63 },
    ],
    scenarios: [
      { title: "Every leg loses", wins: [false, false, false] },
      { title: "Soft landing", wins: [true, false, true] },
      { title: "Every leg wins", wins: [true, true, true] },
      { title: "Only the lead position wins", wins: [true, false, false] },
    ],
  },
  {
    id: "technology-calendar",
    name: "Technology Calendar",
    category: "Technology",
    horizon: "45-day model",
    horizonDays: 45,
    summary: "An event basket spanning launches, chip exports and semiconductor revenue.",
    thesis: "The manager selects markets tied to separate announcements and limits the amount allocated to any one event group.",
    legs: [
      { question: "Will a commercial orbital flight take place this quarter?", group: "Launches", side: "YES", weight: 35, entryCents: 48, bidCents: 45 },
      { question: "Will US chip export rules tighten this quarter?", group: "Trade policy", drivers: ["semiconductor demand"], side: "NO", weight: 35, entryCents: 62, bidCents: 59 },
      { question: "Will semiconductor sales grow year over year?", group: "Industry revenue", drivers: ["semiconductor demand"], side: "YES", weight: 30, entryCents: 56, bidCents: 53 },
    ],
    scenarios: [
      { title: "Every leg loses", wins: [false, false, false] },
      { title: "Mixed announcements", wins: [false, true, true] },
      { title: "Every leg wins", wins: [true, true, true] },
      { title: "Only the lead position wins", wins: [true, false, false] },
    ],
  },
];

export const usd = (cents: number) => new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
}).format(cents / 100);

export function budgetCents(value: string) {
  const match = /^(\d{1,5})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : 0;
}

export const MINIMUM = 2_500;
export const STARTING_BALANCE = 100_000;

export function simulateAllocation(strategy: Strategy, amount: number) {
  const fills = strategy.legs.map((leg) => {
    const contracts = Math.floor(amount * leg.weight / 100 / leg.entryCents);
    return { ...leg, contracts, cost: contracts * leg.entryCents };
  });
  const cost = fills.reduce((sum, fill) => sum + fill.cost, 0);
  return { fills, cost, cash: amount - cost };
}

export type Allocation = {
  id: string;
  strategyId: string;
  product?: Product;
  round?: number;
  reserved: number;
  createdAt: number;
};

export type RealizedSettlement = { settledAt: number; pnl: number };

export type PaperMarketPosition = {
  id: string;
  ticker: string;
  title: string;
  side: "YES" | "NO";
  quantity: number;
  costCents: number;
  leverage?: number;
  result?: "YES" | "NO" | "Liquidated" | "Closed";
  fee?: number;
  tradingFee?:number;
  slippageBps?:number;
  levelsFilled?:number;
  executionPrice?:number;
  openedAt?: number;
  conditionId?: string;
  exit?: number;
  payout?: number;
  settledAt?: number;
  closeAt: string;
};

export type Ledger = {
  version: 1;
  cash: number;
  vault?: Vault;
  allocations: Allocation[];
  outcomes: Partial<Record<string, number>>;
  settlements?: Partial<Record<string, RealizedSettlement>>;
  rounds?: Partial<Record<string, number>>;
  marketPositions?: PaperMarketPosition[];
};

export function emptyLedger(): Ledger {
  return { version: 1, cash: STARTING_BALANCE, allocations: [], outcomes: {} };
}

export function activeRound(ledger: Ledger, strategyId: string) {
  return ledger.rounds?.[strategyId] ?? 1;
}

export function cohortKey(strategyId: string, round: number) {
  return round === 1 ? strategyId : `${strategyId}:${round}`;
}

export function startNextRound(ledger: Ledger, strategyId: string, round: number): Ledger {
  if (activeRound(ledger, strategyId) !== round || ledger.outcomes[cohortKey(strategyId, round)] === undefined) {
    throw new Error("Only the latest settled cohort can open a new round.");
  }
  return { ...ledger, rounds: { ...ledger.rounds, [strategyId]: round + 1 } };
}

export function availableForProduct(ledger: Ledger, strategyId: string, product: Product) {
  if (!isTier(product)) return ledger.cash;
  const sold = ledger.allocations.reduce((total, entry) =>
    total + (entry.strategyId === strategyId && (entry.round ?? 1) === activeRound(ledger, strategyId) && entry.product === product ? entry.reserved : 0), 0);
  return Math.min(ledger.cash, tierCapital(product) - sold);
}

export function allocate(ledger: Ledger, allocation: Allocation): Ledger {
  if (ledger.allocations.some(({ id }) => id === allocation.id)) return ledger;
  if (!strategies.some(({ id }) => id === allocation.strategyId)) throw new Error("This strategy is unavailable.");
  const round = activeRound(ledger, allocation.strategyId);
  if (allocation.round !== undefined && allocation.round !== round) throw new Error("The active cohort changed. Review the allocation again.");
  if (ledger.outcomes[cohortKey(allocation.strategyId, round)] !== undefined) throw new Error("This demo cohort has settled.");
  if (!Number.isSafeInteger(allocation.reserved) || allocation.reserved < MINIMUM) {
    throw new Error(`Enter an allocation of at least ${usd(MINIMUM)}.`);
  }
  if (allocation.reserved > ledger.cash) throw new Error("The allocation exceeds your available paper balance.");
  if (allocation.reserved > availableForProduct(ledger, allocation.strategyId, allocation.product ?? "basket")) {
    throw new Error("The allocation exceeds the remaining paper capacity of this tier.");
  }
  return {
    ...ledger,
    cash: ledger.cash - allocation.reserved,
    allocations: [{ ...allocation, round }, ...ledger.allocations],
  };
}

export function scenarioValue(strategy: Strategy, amount: number, scenario: number) {
  const { fills, cash } = simulateAllocation(strategy, amount);
  const result = strategy.scenarios[scenario];
  if (!result) throw new Error("Choose a settlement scenario.");
  return cash + fills.reduce((payout, fill, index) =>
    payout + (result.wins[index] ? fill.contracts * 100 : 0), 0);
}

export function settle(ledger: Ledger, strategy: Strategy, scenario: number,
  round = activeRound(ledger, strategy.id), settledAt = Date.now()): Ledger {
  const key = cohortKey(strategy.id, round);
  if (ledger.outcomes[key] !== undefined) return ledger;
  if (round !== activeRound(ledger, strategy.id)) throw new Error("The active cohort changed.");
  const positions = ledger.allocations.filter((entry) => entry.strategyId === strategy.id && (entry.round ?? 1) === round);
  if (!positions.length) throw new Error("Allocate funds to this cohort before settling.");
  const proceeds = groupProducts(positions).reduce((sum, position) =>
    sum + positionValue(strategy, position, scenario), 0);
  const capital = positions.reduce((sum, position) => sum + position.reserved, 0);
  return {
    ...ledger,
    cash: ledger.cash + proceeds,
    outcomes: { ...ledger.outcomes, [key]: scenario },
    settlements: { ...ledger.settlements, [key]: { settledAt, pnl: proceeds - capital } },
  };
}

export function markValue(strategy: Strategy, amount: number) {
  const { cash, fills } = simulateAllocation(strategy, amount);
  return cash + fills.reduce((proceeds, fill) => proceeds + fill.contracts * fill.bidCents, 0);
}

type ProductPosition = { product: Product; amount: number; entries: Allocation[] };

export function groupProducts(entries: Allocation[]): ProductPosition[] {
  const groups = new Map<Product, ProductPosition>();
  for (const entry of entries) {
    const product = entry.product ?? "basket";
    const position = groups.get(product) ?? { product, amount: 0, entries: [] };
    position.amount += entry.reserved;
    position.entries.push(entry);
    groups.set(product, position);
  }
  return Array.from(groups.values());
}

export function positionValue(strategy: Strategy, position: ProductPosition, scenario?: number) {
  // Tier shares are fungible. Basket and note subscriptions each retain their own whole-contract fills.
  const { product, amount, entries } = position;
  return isTier(product) ? productValue(strategy, product, amount, scenario) : entries.reduce(
    (sum, entry) => sum + productValue(strategy, product, entry.reserved, scenario), 0);
}

export function productValue(strategy: Strategy, product: Product, amount: number, scenario?: number) {
  const value = (capital: number) => scenario === undefined
    ? markValue(strategy, capital)
    : scenarioValue(strategy, capital, scenario);
  if (isTier(product)) return tierProceeds(product, amount, value(POOL_CAPITAL));
  if (product === "earn-note") {
    // The paper note accrues no marked interest before its modeled settlement.
    return scenario === undefined ? amount : amount + value(modeledInterest(amount));
  }
  return value(amount);
}
