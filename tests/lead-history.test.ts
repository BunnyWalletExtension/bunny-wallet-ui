import assert from "node:assert/strict";
import test from "node:test";
import { leadHistory } from "../lib/lead-history.ts";

const day = 86400000;
const points = [
  { at: "0", total: "500", realized: "0" },
  { at: String(day), total: "800", realized: "300" },
  { at: String(2 * day), total: null, realized: "100" },
  { at: String(3 * day), total: "-100", realized: "100" },
];
test("Range P&L uses the last mark before the window and skips unknown totals", () => {
  const series = leadHistory(points, "total", 7, 8 * day);
  assert.deepEqual(
    series.points.map((p) => p.value),
    [300, -600],
  );
  assert.equal(series.drawdown, 900);
});
test("Closed P&L includes overlapping exits even when an open holding lacks a quote", () => {
  const series = leadHistory(points, "realized", 0, 2 * day);
  assert.deepEqual(
    series.points.map((p) => p.value),
    [0, 300, 100],
  );
  assert.equal(series.drawdown, 200);
  assert.deepEqual(leadHistory(points, "total", 7, 11 * day).points, []);
});
