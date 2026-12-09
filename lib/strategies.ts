export type Side = "YES" | "NO";

export type Leg = {
  question: string;
  group: string;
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
    summary: "A basket of US inflation, monetary policy and labour market outcomes.",
    thesis: "The manager spreads the allocation over three economic releases. Each position has a defined side and target weight before the cohort opens.",
    legs: [
      { question: "Will US headline CPI stay below 3%?", group: "Inflation", side: "YES", weight: 40, entryCents: 58, bidCents: 55 },
      { question: "Will the Fed cut at its next decision?", group: "Monetary policy", side: "YES", weight: 35, entryCents: 54, bidCents: 51 },
      { question: "Will US unemployment rise above 5%?", group: "Labour market", side: "NO", weight: 25, entryCents: 65, bidCents: 63 },
    ],
    scenarios: [
      { title: "Every leg loses", wins: [false, false, false] },
      { title: "Soft landing", wins: [true, false, true] },
      { title: "Every leg wins", wins: [true, true, true] },
    ],
  },
  {
    id: "technology-calendar",
    name: "Technology Calendar",
    category: "Technology",
    horizon: "45-day model",
    summary: "An event basket spanning launches, chip exports and semiconductor revenue.",
    thesis: "The manager selects markets tied to separate announcements and limits the amount allocated to any one event group.",
    legs: [
      { question: "Will a commercial orbital flight take place this quarter?", group: "Launches", side: "YES", weight: 35, entryCents: 48, bidCents: 45 },
      { question: "Will US chip export rules tighten this quarter?", group: "Trade policy", side: "NO", weight: 35, entryCents: 62, bidCents: 59 },
      { question: "Will semiconductor sales grow year over year?", group: "Industry revenue", side: "YES", weight: 30, entryCents: 56, bidCents: 53 },
    ],
    scenarios: [
      { title: "Every leg loses", wins: [false, false, false] },
      { title: "Mixed announcements", wins: [false, true, true] },
      { title: "Every leg wins", wins: [true, true, true] },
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
  reserved: number;
  createdAt: number;
};

export type Ledger = {
  version: 1;
  cash: number;
  allocations: Allocation[];
  outcomes: Partial<Record<string, number>>;
};

export function emptyLedger(): Ledger {
  return { version: 1, cash: STARTING_BALANCE, allocations: [], outcomes: {} };
}

export function allocate(ledger: Ledger, allocation: Allocation): Ledger {
  if (ledger.allocations.some(({ id }) => id === allocation.id)) return ledger;
  if (!strategies.some(({ id }) => id === allocation.strategyId)) throw new Error("This strategy is unavailable.");
  if (ledger.outcomes[allocation.strategyId] !== undefined) throw new Error("This demo cohort has settled.");
  if (!Number.isSafeInteger(allocation.reserved) || allocation.reserved < MINIMUM) {
    throw new Error(`Enter an allocation of at least ${usd(MINIMUM)}.`);
  }
  if (allocation.reserved > ledger.cash) throw new Error("The allocation exceeds your available paper balance.");
  return {
    ...ledger,
    cash: ledger.cash - allocation.reserved,
    allocations: [allocation, ...ledger.allocations],
  };
}

export function scenarioValue(strategy: Strategy, amount: number, scenario: number) {
  const { fills, cash } = simulateAllocation(strategy, amount);
  const result = strategy.scenarios[scenario];
  if (!result) throw new Error("Choose a settlement scenario.");
  return cash + fills.reduce((payout, fill, index) =>
    payout + (result.wins[index] ? fill.contracts * 100 : 0), 0);
}

export function settle(ledger: Ledger, strategy: Strategy, scenario: number): Ledger {
  if (ledger.outcomes[strategy.id] !== undefined) return ledger;
  const positions = ledger.allocations.filter(({ strategyId }) => strategyId === strategy.id);
  if (!positions.length) throw new Error("Allocate funds to this cohort before settling.");
  const proceeds = positions.reduce((sum, { reserved }) => sum + scenarioValue(strategy, reserved, scenario), 0);
  return {
    ...ledger,
    cash: ledger.cash + proceeds,
    outcomes: { ...ledger.outcomes, [strategy.id]: scenario },
  };
}

export function markValue(strategy: Strategy, amount: number) {
  const { cash, fills } = simulateAllocation(strategy, amount);
  return cash + fills.reduce((proceeds, fill) => proceeds + fill.contracts * fill.bidCents, 0);
}
