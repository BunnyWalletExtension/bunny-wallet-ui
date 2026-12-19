import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyLedger } from "../lib/strategies.ts";
import { paperSizing, marginQuote, openPaperMarket, settlePaperMarket } from "../lib/paper-margin.ts";

const order = { id: "a", ticker: "A", title: "A", side: "YES" as const, quantity: 10,
  costCents: 601, leverage: 3, closeAt: "2030-01-01T00:00:00Z" };
const initial = { ...emptyLedger(), cash: 201 };

test("isolated margin rounds up and winning proceeds repay the loan once", () => {
  const open = openPaperMarket(initial, order, 0);
  assert.equal(open.cash, 0);
  assert.equal(openPaperMarket(open, order, 0), open);
  const settled = settlePaperMarket(open, "A", "YES");
  assert.equal(settled.cash, 600);
  assert.deepEqual(settlePaperMarket(settled, "A", "NO"), settled);
  assert.equal(settlePaperMarket(open, "A", "NO").cash, 0);
});

test("settles both sides together and preserves legacy cash orders", () => {
  const open = openPaperMarket({ ...initial, cash: 802 }, order, 0);
  const both = openPaperMarket(open, { ...order, id: "b", side: "NO", leverage: undefined }, 0);
  assert.equal(both.cash, 0);
  assert.equal(settlePaperMarket(both, "A", "NO").cash, 1000);
  assert.deepEqual(settlePaperMarket(both, "B", "NO"), both);
});

test("rejects excessive leverage, closed markets and insufficient margin", () => {
  assert.throws(() => marginQuote(100, 6));
  assert.throws(() => openPaperMarket(initial, order, Date.parse(order.closeAt)));
  assert.throws(() => openPaperMarket(initial, { ...order, leverage: 2 }, 0));
});

test("USD sizing buys the largest affordable whole order within the contract cap", () => {
  for (const price of [0.003, 0.03, 0.4321, 0.98]) {
    for (const leverage of [1, 2, 3, 4, 5]) {
      const { contractsFor, costFor, minimum, maxMargin } = paperSizing(price, leverage);
      assert.equal(contractsFor(minimum - 1), 0);
      assert.equal(contractsFor(maxMargin), 10000);
      assert.equal(contractsFor(maxMargin + 1), 10000);
      for (const budget of [minimum, 99, 1000, maxMargin - 1]) {
        const count = contractsFor(budget);
        assert.ok(marginQuote(costFor(count), leverage).margin <= budget);
        if (count < 10000) assert.ok(marginQuote(costFor(count + 1), leverage).margin > budget);
      }
    }
  }
});
