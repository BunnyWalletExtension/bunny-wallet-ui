import test from "node:test";
import assert from "node:assert/strict";
import { profitShare } from "../lib/studio-share.ts";
const trade = { owner: "copy", leader: "lead", closed: false, share: 0, pnl: 640 };
test("Devnet shares only new net profit on withdrawal and isolates lead wallets", () => {
  assert.equal(profitShare([], trade), 640000);
  const win = { ...trade, closed: true, share: 640000 };
  const loss = { ...win, pnl: -600, share: 0 };
  assert.equal(profitShare([win, loss], trade), 40000);
  assert.equal(profitShare([win, loss], { ...trade, pnl: 150 }), 0);
  assert.equal(profitShare([loss], { ...trade, leader: "different" }), 640000);
  assert.equal(profitShare([loss], { ...trade, owner: "different" }), 640000);
  assert.equal(profitShare([], { ...trade, leader: null }), 0);
  assert.equal(profitShare([], { ...trade, pnl: -200 }), 0);
});

import { closePlan } from "../lib/studio-share.ts";
test("close all isolates the wallet and settles losses before sharing net profit", () => {
  const win = { ...trade, position: "w", qty: 20, mark: 60, pnl: 640 };
  const loss = { ...win, position: "l", pnl: -600 };
  const batch = closePlan([win, { ...win, owner: "other" }, loss, { ...win, closed: true, pnl: 0 }], "copy");
  assert.deepEqual(
    batch.map((b) => b.trade.position),
    ["l", "w"],
  );
  assert.equal(batch[1].share, 40000);
  assert.equal(batch[1].net, 11960000);
  assert.equal(win.closed, false);
  assert.equal(closePlan([win], "other").length, 0);
  assert.throws(() => closePlan([{ ...win, mark: null }], "copy"), /price/);
});
