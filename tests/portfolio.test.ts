import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activeRound, allocate, availableForProduct, budgetCents, cohortKey, emptyLedger, groupProducts, positionValue,
  productValue, scenarioValue, settle, simulateAllocation, startNextRound, strategies,
} from "../lib/strategies.ts";

import { distributePool, modeledInterest, POOL_CAPITAL, tierProceeds } from "../lib/products.ts";

const strategy = strategies[0];
const allocation = { id: "first", strategyId: strategy.id, reserved: 10_000, createdAt: 1 };

test("allocations debit virtual cash once and enforce the available amount", () => {
  const ledger = allocate(emptyLedger(), allocation);
  assert.equal(ledger.cash, 90_000);
  assert.equal(allocate(ledger, allocation), ledger);
  assert.throws(() => allocate(ledger, { ...allocation, id: "second", reserved: 90_001 }), /exceeds/);
  assert.throws(() => allocate(ledger, { ...allocation, id: "third", reserved: 2499 }), /at least/);
  assert.equal(budgetCents("25.40"), 2540);
  assert.equal(budgetCents("25.401"), 0);
});

test("all scenarios preserve unspent cash and use the same integer positions", () => {
  const { cash, cost, fills } = simulateAllocation(strategy, allocation.reserved);
  assert.equal(cash + cost, allocation.reserved);
  assert.equal(scenarioValue(strategy, allocation.reserved, 0), cash);
  assert.equal(scenarioValue(strategy, allocation.reserved, 2),
    cash + fills.reduce((payout, { contracts }) => payout + contracts * 100, 0));
});

test("a demo cohort settles all allocations once and then stops accepting funds", () => {
  const initial = allocate(allocate(emptyLedger(), allocation), { ...allocation, id: "second" });
  const done = settle(initial, strategy, 1);
  assert.equal(done.cash, initial.cash + 2 * scenarioValue(strategy, allocation.reserved, 1));
  assert.equal(settle(done, strategy, 0), done);
  assert.throws(() => allocate(done, { ...allocation, id: "third" }), /settled/);
});


test("tranche waterfall pays principal in priority order and caps preferred profits", () => {
  assert.deepEqual(distributePool(0), { senior: 0, mezzanine: 0, junior: 0 });
  assert.deepEqual(distributePool(350_000), { senior: 300_000, mezzanine: 50_000, junior: 0 });
  assert.deepEqual(distributePool(POOL_CAPITAL), { senior: 300_000, mezzanine: 125_000, junior: 75_000 });
  const upside = distributePool(600_000);
  assert.deepEqual(upside, { senior: 309_000, mezzanine: 135_000, junior: 156_000 });
  assert.equal(Object.values(upside).reduce((total, amount) => total + amount, 0), 600_000);
  assert.equal(tierProceeds("mezzanine", 10_000, 350_000), 4_000);
});

test("tier capacity is enforced cumulatively and old direct allocations still settle", () => {
  const initial = allocate(allocate(emptyLedger(), allocation),
    { ...allocation, id: "junior", product: "junior", reserved: 70_000 });
  assert.throws(() => allocate(initial, { ...allocation, id: "extra", product: "junior", reserved: 5_001 }), /capacity/);
  const withTier = allocate(initial, { ...allocation, id: "second-junior", product: "junior", reserved: 5_000 });
  const holdings = groupProducts(withTier.allocations);
  const result = settle(withTier, strategy, 3);
  assert.equal(result.cash - withTier.cash, holdings.reduce((sum, item) => sum + positionValue(strategy, item, 3), 0));
  assert.equal(holdings.find(({ product }) => product === "basket")?.amount, allocation.reserved);
  assert.equal(holdings.find(({ product }) => product === "junior")?.amount, 75_000);
  assert.equal(productValue(strategy, "junior", 75_000, 3), 0);
});

test("the paper note buys positions from modeled interest and holds principal outside the basket", () => {
  const amount = 100_000;
  const interest = modeledInterest(amount);
  assert.ok(interest > 0 && interest < 500);
  assert.equal(productValue(strategy, "earn-note", amount), amount);
  assert.equal(productValue(strategy, "earn-note", amount, 0), amount + simulateAllocation(strategy, interest).cash);
  assert.equal(productValue(strategy, "earn-note", amount, 2), amount + scenarioValue(strategy, interest, 2));
});


test("the next cohort preserves settled history and starts with fresh tier capacity", () => {
  const first = allocate(emptyLedger(), { ...allocation, product: "junior", reserved: 75_000 });
  assert.throws(() => startNextRound(first, strategy.id, 1), /settled/);
  const closed = settle(first, strategy, 2, 1);
  const reopened = startNextRound(closed, strategy.id, 1);
  assert.equal(activeRound(reopened, strategy.id), 2);
  assert.equal(reopened.cash, closed.cash);
  assert.equal(reopened.outcomes[cohortKey(strategy.id, 1)], 2);
  assert.equal(availableForProduct(reopened, strategy.id, "junior"), 75_000);
  assert.throws(() => allocate(reopened, { ...allocation, id: "stale", round: 1 }), /changed/);
  const second = allocate(reopened, { ...allocation, id: "next", product: "junior", round: 2 });
  assert.equal(second.allocations[0].round, 2);
  assert.equal(settle(second, strategy, 0, 1), second);
  const final = settle(second, strategy, 3, 2);
  assert.equal(final.outcomes[cohortKey(strategy.id, 1)], 2);
  assert.equal(final.outcomes[cohortKey(strategy.id, 2)], 3);
});
