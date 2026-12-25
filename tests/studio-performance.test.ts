import test from "node:test";
import assert from "node:assert/strict";
import { performanceHistory, performanceTrades, netMicros } from "../lib/studio-performance.ts";

const direct = {
  owner: "me", copied: null, opened: 100, closed: true, closedAt: 150,
  market: "m", side: "YES", entry: 40, mark: 60, qty: 20, fee: 0, share: 0, pnl: 400,
};
const copied = { ...direct, copied: "signal", opened: 210, closedAt: 220, share: 400000 };
const lead = { ...direct, opened: 301, closed: false, closedAt: null, fee: 5000, pnl: -200 };
const trades = [direct, copied, lead, { ...lead, owner: "other" }];

test("registration starts a new lead series without removing earlier history", () => {
  assert.deepEqual(performanceTrades([direct, copied], "me", 300), []);
  assert.deepEqual(performanceTrades(trades, "me", 300), [lead]);
  assert.deepEqual(performanceTrades(trades, "me", null), [copied]);
  assert.deepEqual(performanceTrades(trades, "me", 400), []);
  assert.equal(performanceHistory([], [], 400).length, 0);
});

test("realized P&L uses the exit and profit share, without later price changes", () => {
  const marks = [{ at: null, yes: 99 }, { at: 215, yes: 55 }, { at: 230, yes: 1 }];
  const history = performanceHistory([copied], [{id: "m", yes: 1, marks}], 400);
  assert.deepEqual(history.slice(-2).map(({at,total,realized}) => ({at,total,realized})), [
    { at: "215", total: "300", realized: "0" },
    { at: "220", total: "360", realized: "360" },
  ]);
});

test("aggregate net matches the chart for both sides, including sub-cent fees", () => {
  const no = { ...lead, side: "NO", entry: 60, pnl: 200, fee: 0 };
  const history = performanceHistory([lead, no], [{id: "m", yes: 30, marks: [{at: 310,yes: 35}]}], 400);
  assert.equal(Number(history.at(-1)!.total), (netMicros(lead)! + netMicros(no)!) / 10000);
  assert.equal(history.at(-1)!.realized, "0");
  assert.equal(history.at(-1)!.total, "-0.5");
  assert.deepEqual(performanceHistory([{...lead,pnl:null}], [], 400), []);
});

test("flat P&L preserves actual fills and tracks outstanding entry cost without polling duplicates", () => {
  const trade = {...direct, mark: 40, pnl: 0};
  const rows = performanceHistory([trade, {...trade, opened: 120, closed: false, closedAt: null}], [], 400);
  assert.deepEqual(rows.map(r => r.cost), ["0", "800", "1600", "800"]);
  assert.deepEqual(rows.map(r => r.at), ["99", "100", "120", "150"]);
  assert.ok(rows.every(r => r.total === "0" && r.realized === "0"));
  assert.equal(rows.at(-1)?.fill, "Closed 20 YES · 40¢ → 40¢ · Break-even");
});

test("close labels show net results after fees even at an unchanged quote", () => {
  const trade = {...direct, side: "NO", qty: 3, entry: 59, mark: 59, pnl: 0, fee: 17700};
  const last = performanceHistory([trade], [], 400).at(-1)!;
  assert.equal(last.fill, "Closed 3 NO · 59¢ → 59¢ · -0.0177 tUSD");
  assert.equal(last.realized, "-1.77");
});
