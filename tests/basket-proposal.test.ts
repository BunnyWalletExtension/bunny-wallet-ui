import assert from "node:assert/strict";
import test from "node:test";
import { marketSignals, proposeBasket, shrinkCorrelations, type ProposalMarket } from "../lib/basket-proposal.ts";

const markets: ProposalMarket[] = ["A", "B", "C", "D", "E"].map((ticker, index) => ({
  ticker, title: ticker, event: ticker === "E" ? "A" : ticker, closeAt: "2027-01-01T00:00:00Z",
  sides: ticker === "A" ? ["YES"] : ["YES", "NO"], volatility: 0.02 + index * 0.01,
}));

test("the selector returns a complete draft with unique events and bounded weights", () => {
  const pairs = markets.flatMap((_, a) => markets.slice(a + 1).map((_, offset) => ({
    a, b: a + offset + 1, overlap: 32, correlation: a === 0 && offset === 0 ? 0.7 : 0.05,
  })));
  const draft = proposeBasket(markets, pairs, 3);
  assert.ok(draft);
  assert.equal(draft.legs.length, 3);
  assert.equal(new Set(draft.legs.map(({ event }) => event)).size, 3);
  assert.equal(draft.legs.reduce((sum, leg) => sum + leg.weightBps, 0), 10_000);
  assert.ok(draft.legs.every(({ weightBps }) => weightBps >= 1000 && weightBps <= 5000));
  assert.equal(draft.legs.find(({ ticker }) => ticker === "A")?.side, "YES");
  assert.equal(draft.legs.find(({ ticker }) => ticker === "B")?.side, "NO");
  assert.ok(draft.pairs.some(({ left, right, correlation }) => left === "A" && right === "B" && correlation === -0.7));
});

test("missing or thin edges cannot turn into independent legs", () => {
  const pairs = [
    { a: 0, b: 1, overlap: 23, correlation: 0 },
    { a: 0, b: 2, overlap: 48, correlation: 0 },
    { a: 1, b: 2, overlap: 48, correlation: 0 },
  ];
  assert.equal(proposeBasket(markets.slice(0, 3), pairs, 3), null);
  assert.equal(proposeBasket(markets.slice(0, 3), pairs.slice(1), 3), null);
});

test("signals preserve the sign and exclude moves across missing hours", () => {
  const prices = Array.from({ length: 73 }, (_, hour) => hour === 12 ? null : 0.5 + Math.sin(hour) / 10);
  const input = [
    { ...markets[0], prices },
    { ...markets[1], prices: prices.map((price) => price === null ? null : 1 - price) },
  ];
  const { pairs } = marketSignals(input);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].overlap, 70);
  assert.ok(Math.abs(pairs[0].correlation + 1) < 1e-12);
  assert.ok(shrinkCorrelations(pairs)[0].correlation > -1);
});
