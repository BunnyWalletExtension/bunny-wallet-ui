import assert from "node:assert/strict";
import test from "node:test";
import { recordedHistory } from "../lib/ticket-history.ts";

const day = 86400000;
const market = {
  id: "nova",
  yes: 62,
  observed_ms: 10 * day,
  marks: [
    { at: 9 * day, yes: 56 },
    { at: 4 * day, yes: 51 },
    { at: 11 * day, yes: 69 },
  ],
};
test("ticket uses the observed time, sorts fills and includes the cutoff", () => {
  const one = recordedHistory(market, 1, 20 * day);
  assert.deepEqual(one.bars, [{ time: 9 * 86400, yes: 0.56, no: 0.44 }]);
  assert.equal(one.end - one.start, 86400);
  assert.equal(recordedHistory(market, 30, 20 * day).start, one.end - 30 * 86400);
  assert.equal(one.no, 0.38);
  assert.deepEqual(
    recordedHistory(market, 7, 20 * day).bars.map((b) => b.yes),
    [0.51, 0.56],
  );
});
test("current quote without prior fills has no invented history", () => {
  const data = recordedHistory({ id: "new", yes: 30 }, 30, 40 * day);
  assert.deepEqual(data.bars, []);
  assert.equal(data.end - data.start, 30 * 86400);
  assert.equal(data.yes, 0.3);
});

test("All fits the recorded window and preserves the original prices", () => {
  const auto = recordedHistory(market, 0, 20 * day);
  assert.equal(auto.start, 4 * 86400);
  assert.equal(auto.end, 10 * 86400);
  assert.deepEqual(auto.bars, recordedHistory(market, 30, 20 * day).bars);
});

test("All includes opening quotes older than 30 days", () => {
  const m = { ...market, observed_ms: 50 * day };
  assert.equal(recordedHistory(m, 0, 0).start, 4 * 86400);
  assert.equal(recordedHistory(m, 30, 0).bars.length, 0);
});
test("undated original market quotes use their own order and never leak into time filters", () => {
  const nova = { ...market, marks: [49, 56, 62].map((yes) => ({ yes, at: null })) };
  const history = recordedHistory(nova, 0, 0);
  assert.equal(history.ordinal, true);
  assert.deepEqual(
    history.bars.map((p) => p.yes),
    [0.49, 0.56],
  );
  assert.equal(history.yes, 0.62);
  assert.equal(recordedHistory(nova, 1, 0).bars.length, 0);
});
