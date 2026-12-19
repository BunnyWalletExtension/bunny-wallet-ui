import test from "node:test";
import assert from "node:assert/strict";
import {poolBalances} from "../lib/pool-balances.ts";
import {reserveOracleCost,DURATION,LIMIT,TEST_POOL} from "../lib/oracle-limit.ts";
import {depthSizing} from "../lib/poly-fill.ts";

test("pool shares receive interest and idle PDA funds can only be withdrawn",()=>{
  // 1000 lender + 102 trader. Trader's 3x open burns 102 shares including 2 interest.
  const lender=poolBalances(1002000000n,200000000n,1000000000n,1000000000n,0n);
  assert.equal(lender.supplied,"1002");
  assert.equal(lender.shareValue,1.002);
  assert.equal(lender.withdrawable,"802");
  const trader=poolBalances(1002000000n,200000000n,1000000000n,0n,5000000n);
  assert.equal(trader.withdrawable,"5");
  assert.equal(trader.supplied,"0");
  assert.throws(()=>poolBalances(10n,11n,10n,5n,0n));
});
test("full size is capped at both cost plus interest and the individual margin budget",()=>{
  const sizing=depthSizing([[500000,1000000000]],3,true,0,302000000);
  assert.equal(sizing.contractsFor(102000000),600);
  assert.equal(sizing.contractsFor(101999999),599);
  assert.equal(sizing.contractsFor(500000000),600);
  assert.equal(depthSizing([[500000,1000000000]],3,true,0,301999999).contractsFor(500000000),599);
});
test("one-hour oracle cap includes account rent and fails closed for unknown fees or other pools",()=>{
  const cost=reserveOracleCost(TEST_POOL,100,100,0,5000,1524240);
  assert.equal(cost,1529240);
  assert.equal(reserveOracleCost(TEST_POOL,0,DURATION-1,LIMIT-5000,5000,0),LIMIT);
  assert.throws(()=>reserveOracleCost(TEST_POOL,0,DURATION,0,5000,0));
  assert.throws(()=>reserveOracleCost(TEST_POOL,0,2,LIMIT-5000,5000,1));
  assert.throws(()=>reserveOracleCost(TEST_POOL,0,2,0,null,0));
  assert.throws(()=>reserveOracleCost("USDC",0,2,0,5000,0));
});
