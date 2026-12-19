import test from "node:test";
import assert from "node:assert/strict";
import {supplyFlow} from "../lib/vault-income.ts";
import {portfolioBalance} from "../lib/portfolio-balance.ts";

const instruction=Buffer.alloc(42);
instruction.writeBigUInt64LE(1505000n,17);
instruction[33]=3;
test("lending income excludes deposit, withdrawal, trading capital and trader payout",()=>{
  const principal=supplyFlow("deposit",[10000000n],instruction)
    +supplyFlow("open",[-1505000n],instruction)
    +supplyFlow("exit_position",[1003333n,456667n],instruction)
    +supplyFlow("withdraw",[-1000000n],instruction);
  assert.equal(principal,8944966n);
  assert.equal(8955000n-principal,10034n);
});
test("direct margin, idle withdrawals and zero payout do not change supplied principal",()=>{
  assert.equal(supplyFlow("open",[10034n,-1003333n],instruction),0n);
  assert.equal(supplyFlow("withdraw",[],instruction),0n);
  assert.equal(supplyFlow("liquidate",[1003333n],instruction),0n);
  assert.equal(supplyFlow("settle",[1003333n,1500000n],instruction),1500000n);
});
test("unsupported cash movements cannot produce a yield",()=>{
  assert.throws(()=>supplyFlow("open",[-1600000n],instruction));
  assert.throws(()=>supplyFlow("deposit",[],instruction));
  assert.throws(()=>supplyFlow("liquidate",[],instruction));
});
test("account equity includes current open value once and no closed P&L",()=>{
  assert.deepEqual(portfolioBalance("5008.138",[
    {capital:45.45,pnl:-2.95,closed:false},
    {capital:51.1701,pnl:-5.5034,closed:true}
  ]),{equity:425000n,total:5008563000n});
  assert.deepEqual(portfolioBalance("0",[]),{equity:0n,total:0n});
  assert.equal(portfolioBalance("100",[{capital:2,pnl:null,closed:false}]).total,undefined);
  assert.equal(portfolioBalance("100",undefined).total,undefined);
});

test("cash-funded positions and 5× loans reconcile supplied principal",()=>{
  const order=Buffer.from(instruction);
  order[33]=1;
  assert.equal(supplyFlow("open",[-1505000n],order),-1505000n);
  assert.equal(supplyFlow("open",[],order),0n);
  assert.equal(supplyFlow("exit_position",[1400000n],order,0n),1400000n);
  assert.equal(supplyFlow("settle",[],order,0n),0n);
  order[33]=5;
  assert.equal(supplyFlow("open",[-1505000n],order),-313040n);
  assert.equal(supplyFlow("exit_position",[1204000n,196000n],order,1204000n),196000n);
});
