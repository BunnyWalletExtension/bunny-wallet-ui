import assert from "node:assert/strict";
import { test } from "node:test";
import { settlePaperMarket } from "../lib/paper-margin.ts";
import { pnlHistory } from "../lib/pnl-history.ts";
import { allocate, emptyLedger, settle, strategies } from "../lib/strategies.ts";
import { deployVault, paperTransfer, quoteVault, settleVault, vaultFor } from "../lib/vault.ts";

const today = Date.parse("2026-12-11T04:00:00Z");
const beforeMidnight = Date.parse("2026-12-10T16:58:00Z");
const afterMidnight = Date.parse("2026-12-10T17:01:00Z");

test("undated settlements leave the chart flat across ranges", () => {
  const old = { ...emptyLedger(), outcomes: { [strategies[0].id]: 1 } };
  const short = pnlHistory(old, 7, today);
  const long = pnlHistory(old, 30, today);
  assert.ok(long.days.every(d => d.pnl === 0 && d.cumulative === 0 && d.settlements === 0));
  assert.equal(short.undated, 1);
  assert.deepEqual(short.days.map(({ day, pnl }) => [day, pnl]),
    long.days.slice(-7).map(({ day, pnl }) => [day, pnl]));
});

test("realized history uses GMT+7 settlement days, combines direct and vault results, and ignores retries", () => {
  const [macro, technology] = strategies;
  let ledger = allocate(emptyLedger(), { id: "direct", strategyId: macro.id, reserved: 10_000, createdAt: 1 });
  ledger = settle(ledger, macro, 0, 1, beforeMidnight);
  assert.equal(settle(ledger, macro, 2, 1, afterMidnight), ledger);
  const macroPnl = ledger.settlements?.[macro.id]?.pnl;

  ledger = allocate(ledger, { id: "technology", strategyId: technology.id, reserved: 10_000, createdAt: 1 });
  ledger = settle(ledger, technology, 2, 1, afterMidnight);
  const techPnl = ledger.settlements?.[technology.id]?.pnl ?? 0;
  ledger = paperTransfer(ledger, "deposit", 40_000, "vault funding");
  ledger = deployVault(ledger, quoteVault(ledger, "balanced", "medium"), "cycle", beforeMidnight);
  ledger = settleVault(ledger, "cycle", "best", afterMidnight);
  assert.equal(settleVault(ledger, "cycle", "worst", afterMidnight), ledger);

  const history = pnlHistory(ledger, 7, today);
  const vaultPnl = vaultFor(ledger).receipts[0].pnl;
  assert.equal(history.undated, 0);
  assert.ok(history.days.slice(0, -2).every(({ pnl, settlements }) => pnl === 0 && settlements === 0));
  assert.deepEqual(history.days.at(-2), { day: "2026-12-10", pnl: macroPnl, cumulative: macroPnl, settlements: 1 });
  assert.deepEqual(history.days.at(-1), { day: "2026-12-11", pnl: techPnl + vaultPnl,
    cumulative: (macroPnl ?? 0) + techPnl + vaultPnl, settlements: 2 });
});

test("market settlements use the recorded day and margin, excluding open orders", () => {
  const order = { id: "m", ticker: "M", title: "Market", side: "YES" as const,
    costCents: 501, quantity: 10, leverage: 2, closeAt: "2030-01-01" };
  const ledger = { ...emptyLedger(), marketPositions: [order] };
  assert.equal(pnlHistory(ledger, 7, today).days.at(-1)?.cumulative, 0);
  const closed = settlePaperMarket(ledger, "M", "NO", beforeMidnight);
  const history = pnlHistory(settlePaperMarket(closed, "M", "YES", today), 7, today);
  assert.equal(history.days.at(-2)?.pnl, -251);
  assert.equal(history.days.at(-1)?.cumulative, -251);
});
