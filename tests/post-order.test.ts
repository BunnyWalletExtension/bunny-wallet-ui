import test from "node:test";
import assert from "node:assert/strict";
import { postBill } from "../lib/post-order.ts";
import { directCost } from "../lib/community-price.ts";
import { profitShare } from "../lib/studio-share.ts";
test("Devnet shared order splits 1% of notional, never 20% of principal", () => {
  assert.deepEqual(postBill(12, 48, false), {
    cost: 5760000,
    fee: 57600,
    reward: 11520,
    remaining: 46080,
    total: 5817600,
  });
});
test("Both sides at every cent price conserve tUSD at min and max size, including self trades", () => {
  for (let yes = 1; yes <= 99; yes++)
    for (const price of [yes, 100 - yes])
      for (const qty of [1, 12, 1000])
        for (const own of [true, false]) {
          const b = postBill(qty, price, own);
          assert.equal(b.cost, qty * price * 10000);
          assert.equal(b.fee * 100, b.cost);
          assert.equal(b.reward * 5, own ? 0 : b.fee);
          assert.equal(b.total, b.remaining + b.reward + b.cost);
          assert(Number.isSafeInteger(b.reward));
        }
});
test("Invalid size, precision and boundary prices rejected", () => {
  for (const n of [-1, 0, 0.4, NaN, Infinity, 1001, Number.MAX_VALUE]) {
    assert.throws(() => postBill(n, 45, false));
    assert.throws(() => postBill(10, n, true));
  }
  assert.throws(() => postBill(10, 100, false));
});
test("No performance fee on an independent post order", () => {
  assert.equal(profitShare([], { owner: "buyer", leader: null, pnl: 2000, closed: false, share: 0 }), 0);
});
test("Sandbox still rounds in cents while Devnet preserves subcent amounts", () => {
  assert.equal(directCost(1, 1, false).reward, 0);
  assert.equal(postBill(1, 1, false).reward, 20);
});
