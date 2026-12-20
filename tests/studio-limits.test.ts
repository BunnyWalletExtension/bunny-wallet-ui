import test from "node:test";
import assert from "node:assert/strict";
import { studioLimit, openCopyCost, type StudioLimits } from "../lib/community-price.ts";
const plan: StudioLimits = {
  cap_cents: 1000,
  ratio_pct: 50,
  budget_cents: null,
  max_open: null,
  gap_cents: null,
  copy_side: null,
};
const signal = { qty: 40, entry: 40, mark: 50, owner: "lead", side: "NO" };
const pos = { qty: 10, entry: 40, closed: false, owner: "viewer", leader: "lead" };
const positions = [
  pos,
  { ...pos, closed: true },
  { ...pos, owner: "other" },
  { ...pos, leader: "other" },
  { ...pos, leader: null },
];
function size(limits: Partial<StudioLimits>, mark: number | null = 50) {
  return studioLimit({ ...plan, ...limits }, { ...signal, mark }, positions, "viewer").qty;
}
test("copy ratio uses initial order cost, fixed spend and caps round down", () => {
  assert.equal(size({}), 16);
  assert.equal(size({ ratio_pct: null }), 20);
  assert.equal(size({ cap_cents: 499 }), 9);
  assert.equal(size({ ratio_pct: null, cap_cents: 100000 }, 1), 1000);
  assert.equal(size({}, null), 0);
});
test("only open copies by viewer for this lead consume budget and slots", () => {
  assert.deepEqual(openCopyCost(positions, "viewer", "lead"), { cost: 400, count: 1 });
  assert.equal(size({ budget_cents: 1049 }), 12);
  assert.equal(size({ max_open: 1 }), 0);
  assert.equal(size({ max_open: 2 }), 16);
  assert.equal(size({ budget_cents: 449, cap_cents: 400 }), 0);
  assert.equal(studioLimit({ ...plan, max_open: 1 }, signal, positions.slice(1), "viewer").qty, 16);
});
test("price rise is relative to the selected outcome at entry, including zero tolerance", () => {
  assert.equal(size({ gap_cents: 10, copy_side: "NO" }), 16);
  assert.equal(size({ gap_cents: 9 }), 0);
  assert.equal(size({ gap_cents: 0 }, 41), 0);
  assert.equal(size({ gap_cents: 0 }, 40), 20);
  assert.equal(size({ gap_cents: 0 }, 39), 20);
  assert.equal(size({ copy_side: "YES" }), 0);
});
