import assert from "node:assert/strict";
import { test } from "node:test";
import {
  allocate, budgetCents, emptyLedger, scenarioValue, settle, simulateAllocation, strategies,
} from "../lib/strategies.ts";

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

test("a demo cohort settles every allocation once and then stops accepting funds", () => {
  const initial = allocate(allocate(emptyLedger(), allocation), { ...allocation, id: "second" });
  const done = settle(initial, strategy, 1);
  assert.equal(done.cash, initial.cash + 2 * scenarioValue(strategy, allocation.reserved, 1));
  assert.equal(settle(done, strategy, 0), done);
  assert.throws(() => allocate(done, { ...allocation, id: "third" }), /settled/);
});
