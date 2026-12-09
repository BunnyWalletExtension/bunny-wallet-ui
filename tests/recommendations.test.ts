import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPlan, compose, STRATEGY_CAP, type Profile } from "../lib/composer.ts";
import { assessDependence } from "../lib/dependence.ts";
import { allocate, emptyLedger, settle, strategies } from "../lib/strategies.ts";
import { GET, POST } from "../app/api/explain-portfolio/route.ts";

const profile: Profile = { budget: 50_000, maxLoss: 40, horizon: 75, objective: "upside" };

test("shared dependence signals flag grouped positions and lower their review weights", () => {
  const pair = { group: "Rate release", weight: 40, drivers: ["US interest rate outlook"] };
  const result = assessDependence([
    { ...pair, question: "Will the Fed lower the federal funds rate?" },
    { ...pair, question: "Will the federal funds rate fall below 4%?" },
    { group: "Spaceflight", weight: 20, question: "Will the Moon mission launch?" },
  ]);
  assert.ok(result.pairs[0].score >= 70);
  assert.ok(result.pairs[0].reasons.some((reason) => reason.includes("Shared driver")));
  assert.equal(result.weights.reduce((sum, value) => sum + value, 0), 100);
  assert.ok(result.weights[2] > 20);
});

test("the composer enforces upfront constraints and distinguishes objectives", () => {
  const wallet = emptyLedger();
  const upside = compose(wallet, profile);
  const balanced = compose(wallet, { ...profile, objective: "balanced" });
  assert.ok(upside.best > balanced.best);
  assert.ok(upside.worst < balanced.worst);
  assert.ok(upside.lines.every((line) => line.amount <= profile.budget * STRATEGY_CAP / 100));
  assert.equal(upside.lines.reduce((sum, line) => sum + line.amount, upside.cash), profile.budget);
  assert.ok(profile.budget - upside.worst <= profile.budget * profile.maxLoss / 100);

  const short = compose(wallet, { ...profile, horizon: 30 });
  assert.ok(short.lines.length > 0);
  assert.ok(short.lines.every((line) => line.days <= 30 && line.product !== "earn-note"));
  const noBudgetForLoss = compose(wallet, { ...profile, horizon: 30, maxLoss: 0 });
  assert.equal(noBudgetForLoss.cash, profile.budget);
  assert.equal(noBudgetForLoss.lines.length, 0);
});

test("a saved plan is idempotent and rejects changes that invalidate its proposed cohorts", () => {
  const wallet = emptyLedger();
  const plan = compose(wallet, profile);
  assert.ok(plan.lines.length > 1);
  const applied = applyPlan(wallet, plan, "request", 123_456);
  assert.equal(applied.cash, wallet.cash - (plan.profile.budget - plan.cash));
  assert.equal(applyPlan(applied, plan, "request", 123_456), applied);
  const strategy = strategies.find(({ id }) => id === plan.lines[0].strategyId)!;
  const changed = settle(allocate(wallet, { id: "old", strategyId: strategy.id, reserved: 2500, createdAt: 100 }), strategy, 0);
  assert.throws(() => applyPlan(changed, plan, "request", 123_456), /Generate a fresh plan/);
  assert.equal(changed.allocations.length, 1);
});

test("optional explanation passes validated portfolio proportions to Claude", async (t) => {
  const oldKey = process.env.ANTHROPIC_API_KEY;
  const oldModel = process.env.ANTHROPIC_MODEL;
  t.after(() => {
    if (oldKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.ANTHROPIC_MODEL;
    else process.env.ANTHROPIC_MODEL = oldModel;
  });
  delete process.env.ANTHROPIC_API_KEY;
  assert.deepEqual(await GET().json(), { enabled: false });
  process.env.ANTHROPIC_API_KEY = "test-key";
  process.env.ANTHROPIC_MODEL = "test-model";
  const upstream = t.mock.method(globalThis, "fetch", async (url: RequestInfo | URL, options: RequestInit | undefined) => {
    assert.equal(url, "https://api.anthropic.com/v1/messages");
    assert.ok(typeof options?.body === "string");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "test-model");
    const payload = JSON.parse(body.messages[0].content);
    assert.equal(payload.allocations[0].strategy, "Macro Signals");
    assert.equal(payload.allocations[0].weightPercent, 55);
    assert.ok(!Object.hasOwn(payload, "balance"));
    return Response.json({ content: [{ type: "text", text: "A sample model explanation." }] });
  });
  const post = (data: object) => POST(new Request("http://localhost/api/explain-portfolio", {
    method: "POST",
    body: JSON.stringify(data),
  }));
  const payload = { objective: "balanced", horizon: 75, modeledLoss: 30, maxLoss: 40, cashWeight: 45,
    lines: [{ strategyId: "macro-signals", product: "senior", weight: 55 }], balance: 123_000 };
  assert.deepEqual(await (await post(payload)).json(), { explanation: "A sample model explanation." });
  const invalid = await post({ ...payload, lines: [{ strategyId: "external", product: "senior", weight: 55 }] });
  assert.equal(invalid.status, 400);
  assert.equal(upstream.mock.callCount(), 1);
});
