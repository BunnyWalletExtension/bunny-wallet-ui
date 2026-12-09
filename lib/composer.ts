import { EARN_DAYS, isTier, type Product } from "./products.ts";
import {
  activeRound, allocate, availableForProduct, cohortKey, MINIMUM, productValue, strategies,
  type Ledger, type Strategy,
} from "./strategies.ts";

export const objectives = ["preserve", "balanced", "upside"] as const;
export type Objective = typeof objectives[number];
export type Profile = { budget: number; maxLoss: number; horizon: number; objective: Objective };
const products: Product[] = ["basket", "senior", "mezzanine", "junior", "earn-note"];
export const STRATEGY_CAP = 60;

type Line = {
  strategyId: string;
  product: Product;
  round: number;
  amount: number;
  days: number;
  worst: number;
  mixed: number;
  best: number;
};

export type Plan = {
  profile: Profile;
  lines: Line[];
  cash: number;
  worst: number;
  mixed: number;
  best: number;
};

function valuesForLine(strategy: Strategy, product: Product, round: number, amount: number, alreadyOwned: number) {
  const payout = (scenario: number) => isTier(product)
    ? productValue(strategy, product, alreadyOwned + amount, scenario) - productValue(strategy, product, alreadyOwned, scenario)
    : productValue(strategy, product, amount, scenario);
  return {
    strategyId: strategy.id, product, round, amount,
    days: strategy.horizonDays + (product === "earn-note" ? EARN_DAYS : 0),
    worst: payout(0), mixed: payout(1), best: payout(2),
  };
}

function rank(plan: Plan) {
  const { profile, cash, worst, mixed, best } = plan;
  const invested = profile.budget - cash;
  const loss = profile.budget - worst;
  const middleGain = mixed - profile.budget;
  const upside = best - profile.budget;
  if (profile.objective === "preserve") return invested;
  if (profile.objective === "upside") return upside * 100 - loss * 12 + invested * 2;
  // Balanced profiles penalize concentration in downside even below the chosen hard limit.
  return middleGain * 60 + upside * 9 - loss * 68 + invested * 6 - 80 * loss ** 2 / profile.budget;
}

export function compose(ledger: Ledger, profile: Profile): Plan {
  const { budget, maxLoss, horizon, objective } = profile;
  if (!Number.isSafeInteger(budget) || budget < MINIMUM || budget > ledger.cash) {
    throw new Error("Enter a budget within your available paper funds and the $25 minimum.");
  }
  if (!Number.isInteger(maxLoss) || maxLoss < 0 || maxLoss > 100 ||
      !Number.isInteger(horizon) || horizon < 1 || horizon > 365 || !objectives.includes(objective)) {
    throw new Error("Enter a supported horizon, loss limit and objective.");
  }

  const riskLimit = Math.floor(budget * maxLoss / 100);
  const strategyLimit = Math.floor(budget * STRATEGY_CAP / 100);
  const step = Math.max(1, Math.floor(budget / 20));
  const options = strategies.map((strategy) => {
    const round = activeRound(ledger, strategy.id);
    const result: (Line | null)[] = [null];
    if (ledger.outcomes[cohortKey(strategy.id, round)] !== undefined) return result;
    for (const product of products) {
      if (strategy.horizonDays + (product === "earn-note" ? EARN_DAYS : 0) > horizon) continue;
      const maximum = Math.min(strategyLimit, availableForProduct(ledger, strategy.id, product));
      if (maximum < MINIMUM) continue;
      const sizes = new Set([MINIMUM, maximum]);
      for (let amount = Math.ceil(MINIMUM / step) * step; amount < maximum; amount += step) sizes.add(amount);
      const current = isTier(product) ? ledger.allocations.reduce((sum, item) =>
        sum + (item.strategyId === strategy.id && (item.round ?? 1) === round && item.product === product ? item.reserved : 0), 0) : 0;
      for (const amount of sizes) {
        const line = valuesForLine(strategy, product, round, amount, current);
        if (amount - line.worst <= riskLimit) result.push(line);
      }
    }
    return result;
  });

  let best: Plan = { profile, lines: [], cash: budget, worst: budget, mixed: budget, best: budget };
  function compare(index: number, plan: Plan) {
    if (index === options.length) {
      if (objective === "preserve" && plan.worst !== best.worst) {
        if (plan.worst > best.worst) best = plan;
        return;
      }
      const difference = rank(plan) - rank(best);
      if (difference > 0 || (difference === 0 && plan.lines.length > best.lines.length)) best = plan;
      return;
    }
    for (const line of options[index]) {
      if (line === null) {
        compare(index + 1, plan);
        continue;
      }
      if (line.amount > plan.cash || budget - (plan.worst - line.amount + line.worst) > riskLimit) continue;
      compare(index + 1, {
        profile,
        lines: [...plan.lines, line],
        cash: plan.cash - line.amount,
        worst: plan.worst - line.amount + line.worst,
        mixed: plan.mixed - line.amount + line.mixed,
        best: plan.best - line.amount + line.best,
      });
    }
  }
  compare(0, best);
  return best;
}

export function applyPlan(ledger: Ledger, plan: Plan, requestId: string, createdAt: number) {
  if (!plan.lines.length) throw new Error("This plan holds all funds in cash.");
  const submitted = plan.lines.map((_, index) => `${requestId}:${index}`);
  if (submitted.every((id) => ledger.allocations.some((item) => item.id === id))) return ledger;
  const current = compose(ledger, plan.profile);
  if (JSON.stringify(current) !== JSON.stringify(plan)) {
    throw new Error("Available funds or cohort capacity changed. Generate a fresh plan.");
  }
  // The caller commits the returned ledger once. A failed leg leaves the original ledger untouched.
  return plan.lines.reduce((state, line, index) => allocate(state, {
    id: submitted[index], strategyId: line.strategyId, product: line.product, round: line.round,
    reserved: line.amount, createdAt,
  }), ledger);
}
