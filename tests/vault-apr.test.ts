import assert from "node:assert/strict";
import { test } from "node:test";
import { poolApr, DAY_MS } from "../lib/vault-apr.ts";

test("Bunny Vault daily fee income annualizes only days since creation", () => {
  const data = Buffer.alloc(833);
  data.writeBigInt64LE(180n, 97);
  data.writeBigInt64LE(181n, 105);
  data.writeBigUInt64LE(100000000n, 121);
  const history = poolApr(data, 182 * DAY_MS);
  assert.equal(history.length, 3);
  assert.equal(history[0].apr, 0);
  assert.ok(Math.abs(history[1].apr - 0.0365) < 1e-10);
  assert.equal(history[2].apr, 0);
  const later = poolApr(data, 271 * DAY_MS);
  assert.equal(later.length, 90);
  assert.ok(later.every(p => p.apr === 0));
});
