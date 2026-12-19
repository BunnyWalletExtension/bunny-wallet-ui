import assert from "node:assert/strict";
import { test } from "node:test";
import { demoOrder } from "../lib/kalshi-demo.ts";

const order = {ticker:"TEST-01",side:"NO" as const,price:0.325,quantity:5,id:crypto.randomUUID()};
test("V2 limit orders use the YES book with no leverage",()=>{
  assert.equal(demoOrder(order).price,"0.6750");
  assert.equal(demoOrder(order).side,"ask");
  assert.equal(demoOrder({...order,side:"YES"}).price,"0.3250");
  assert.equal(demoOrder({...order,side:"YES"}).side,"bid");
  assert.equal(demoOrder(order).time_in_force,"fill_or_kill");
  for(const price of [0,1,0.00123,NaN])assert.throws(()=>demoOrder({...order,price}));
  assert.throws(()=>demoOrder({...order,quantity:-1}));
});
