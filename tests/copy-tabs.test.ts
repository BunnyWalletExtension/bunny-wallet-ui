import test from "node:test";
import assert from "node:assert/strict";
import { copyTabs } from "../lib/copy-tabs.ts";

const lead = { owner: "lead", leader: null, copied: null, closed: false };
const direct = { ...lead, owner: "user" };
const copy = { ...direct, leader: "lead", copied: "signal" };
const past = { ...copy, closed: true };
const rows = [lead, direct, copy, past, { ...lead, owner: "other" }];

test("lead sees own positions then only open copies of their orders", () => {
  const { tabs, copies } = copyTabs(rows, "lead", true);
  assert.deepEqual(tabs, { Positions: [lead], "Copier positions": [copy], History: [] });
  assert.deepEqual(copies, [copy, past]);
});

test("followers see their own open copies first, separate from direct orders and history", () => {
  const { tabs } = copyTabs(rows, "user", false);
  assert.deepEqual(Object.keys(tabs), ["Copied positions", "Direct orders", "History"]);
  assert.deepEqual(tabs["Copied positions"], [copy]);
  assert.deepEqual(tabs["Direct orders"], [direct]);
  assert.deepEqual(tabs.History, [past]);
});

test("leaving lead retains access to open orders without a Positions tab", () => {
  assert.deepEqual(copyTabs(rows, "lead", false).tabs, {
    "Copied positions": [], "Direct orders": [lead], History: [],
  });
  assert.deepEqual(copyTabs(rows, "new", false).tabs, { "Copied positions": [], History: [] });
});
