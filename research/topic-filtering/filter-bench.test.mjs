import test from "node:test";
import assert from "node:assert/strict";
import { filterTopics } from "./filter-bench.mjs";

test("match either label, preserve order and restore unknown items when cleared", () => {
  const rows = [
    {primary:"Finance", secondary:["Economy"]},
    {primary:null, secondary:[]},
    {primary:"Economy", secondary:[]},
  ];
  assert.deepEqual(filterTopics(rows, "Economy"), [rows[0], rows[2]]);
  assert.deepEqual(filterTopics(rows, "Sports"), []);
  assert.deepEqual(filterTopics(rows, ""), rows);
});
