import { test } from "node:test";
import assert from "node:assert/strict";
import { runTrader } from "../lib/pm-trader-server.ts";
import { depthSizing, sweep,takerCents,type Depth } from "../lib/poly-fill.ts";

const book:Depth={asks:[[400000,1500000],[600000,2000000]],bids:[[390000,4000000]]};
test("upstream FOK consumes fractional levels and returns actual VWAP, taker fee and slippage",async()=>{
  const fill=await runTrader(book,3,.05);
  assert.ok(fill.filled);
  assert.equal(fill.costCents,150);
  assert.equal(fill.price,.5);
  assert.equal(fill.levels,2);
  assert.ok(Math.abs(fill.slippageBps-2500)<1e-8);
  assert.equal(fill.fee,.036);
  assert.equal(fill.feeCents,takerCents(book.asks,3,.05));
  assert.equal(fill.feeCents,4);
  assert.equal(depthSizing(book.asks,2,false,.05).contractsFor(79),2);
  assert.equal(depthSizing(book.asks,2,false,.05).contractsFor(80),3);
  assert.ok(Math.abs(fill.exitPrice!-.39)<1e-8);
});
test("upstream rejects partial buys, unfillable exit has no price and zero rate is free",async()=>{
  assert.deepEqual(await runTrader(book,4,.05),{filled:false});
  const fill=await runTrader({...book,bids:[]},2,0);
  assert.ok(fill.filled);
  assert.equal(fill.exitPrice,null);
  assert.equal(fill.feeCents,0);
  assert.equal(fill.costCents,sweep(book.asks,2)?.cost);
  await assert.rejects(runTrader(book,0,0));
});

import {verifyDepth} from "../lib/hosted-fill.ts";
test("hosted Devnet checks full buy and exit depth against the simulator",async()=>{
  for(const quantity of [2,3,4]){
    const reference=await runTrader(book,quantity,0);
    const hosted=verifyDepth(book,quantity);
    assert.equal(hosted.filled,reference.filled);
    if(hosted.filled && reference.filled){
      assert.ok(Math.abs(hosted.price-reference.price)<1e-8);
      assert.ok(Math.abs(hosted.exitPrice!-reference.exitPrice!)<1e-8);
    }
  }
  assert.deepEqual(verifyDepth({...book,bids:[]},2),{filled:true,price:.45,exitPrice:null});
  assert.throws(()=>verifyDepth(book,-1));
});
