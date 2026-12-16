import { test } from "node:test";
import assert from "node:assert/strict";
import { demoPortfolio } from "../lib/portfolio-demo.ts";
import { pnlHistory } from "../lib/pnl-history.ts";
import { portfolioSummary } from "../lib/portfolio.ts";
import { allocate, emptyLedger, settle, strategies, type PaperMarketPosition } from "../lib/strategies.ts";
import { deployVault, paperTransfer, quoteVault, settleVault } from "../lib/vault.ts";
import { settlePaperMarket } from "../lib/paper-margin.ts";

const order: PaperMarketPosition = {
  id: "1", ticker: "TEST", title: "Test", quantity: 10, side: "YES", costCents: 500, closeAt: "2030-01-01",
};
const bids = new Map([["TEST", { yesBid: 0.63, noBid: 0.35 }]]);

test("empty ledger has no sample gains", () => {
  assert.deepEqual(portfolioSummary(emptyLedger(), bids), { total: 0, realized: 0, rows: [], closed: [] });
});

test("marks each side at its own bid and keeps settlements only in the total", () => {
  const ledger = { ...emptyLedger(), marketPositions: [order, { ...order, id: "2", side: "NO" as const, leverage: 2 }] };
  const summary = portfolioSummary(ledger, bids);
  assert.deepEqual(summary.rows.map(r => r.pnl), [130, -150]);
  assert.equal(summary.total, -20);
  const closed = settlePaperMarket(ledger, "TEST", "YES");
  const result = portfolioSummary(closed, bids);
  assert.deepEqual(result.rows, []);
  assert.equal(result.realized, closed.cash - ledger.cash - 750);
  assert.equal(result.total, 250);
  assert.deepEqual(result.closed.map(r => [r.order?.side, r.outcome, r.pnl]), [["YES", "YES", 500], ["NO", "YES", -250]]);
});

test("limits leveraged loss to margin and leaves missing prices unknown", () => {
  const ledger = { ...emptyLedger(), marketPositions: [{ ...order, costCents: 999, leverage: 3 }] };
  assert.equal(portfolioSummary(ledger, bids).total, -333);
  const missing = portfolioSummary(ledger, new Map());
  assert.equal(missing.rows[0].pnl, null);
  assert.equal(missing.total, null);
});

test("demo gains reconcile with history, cash and open orders", () => {
  const now = Date.parse("2026-12-16T10:00:00Z");
  const demo = demoPortfolio(now);
  const { rows, total, realized } = portfolioSummary(demo.ledger, demo.bids);
  assert.equal(pnlHistory(demo.ledger, 90, now).days.at(-1)?.cumulative, realized);
  assert.equal(rows.length, 5);
  assert.equal(total, 20455);
  const equity = rows.reduce((sum, row) => sum + row.capital + (row.pnl ?? 0), demo.ledger.cash);
  assert.equal(equity - emptyLedger().cash, total);
});

test("history includes vault and strategy payouts and sorts legacy undated orders last", () => {
  const strategy = strategies[0];
  let ledger = allocate(emptyLedger(), { id: "a", strategyId: strategy.id, reserved: 10_000, createdAt: 1 });
  ledger = settle(ledger, strategy, 1, 1, 100);
  ledger = paperTransfer(ledger, "deposit", 40_000, "d");
  ledger = deployVault(ledger, quoteVault(ledger, "balanced", "medium"), "v", 150);
  ledger = settleVault(ledger, "v", "best", 200);
  const result = portfolioSummary({ ...ledger, marketPositions: [{ ...order, result: "NO" }] }, bids);
  assert.deepEqual(result.closed.map(r => r.settledAt), [200, 100, undefined]);
  assert.equal(result.closed[1].outcome, strategy.scenarios[1].title);
  assert.equal(result.realized, pnlHistory(ledger, 7, 200).days.at(-1)!.cumulative - 500);
  assert.equal(result.rows.length, 0);
});
