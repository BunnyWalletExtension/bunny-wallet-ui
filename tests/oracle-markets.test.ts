import test from "node:test";
import assert from "node:assert/strict";
import {PublicKey} from "@solana/web3.js";
import {groupOpenMarkets,eachMarket,nextMark,canLiquidate} from "../lib/oracle-markets.ts";
import {discriminator} from "../lib/smart-wallet-server.ts";
const key=(n:number)=>new PublicKey(Buffer.alloc(32,n));
function market(id:number,pool=1){
  const data=Buffer.alloc(91);
  discriminator("account:Market").copy(data);
  key(pool).toBuffer().copy(data,8);
  key(id).toBuffer().copy(data,40);
  return {pubkey:key(id),account:{data}};
}
function position(id:number,m:number,closed=0){
  const data=Buffer.alloc(159);
  discriminator("account:Position").copy(data);
  key(id).toBuffer().copy(data,8);
  key(m).toBuffer().copy(data,40);
  data[145]=closed;
  return {pubkey:key(id),account:{data}};
}
test("all owners, multiple borrows per market, no settled, invalid, idle or foreign markets",()=>{
  const invalid=position(11,2);
  invalid.account.data[0]^=1;
  const groups=groupOpenMarkets(key(1),[market(2),market(3),market(4),market(5,6),market(7)],
    [position(8,2),position(9,2),position(10,3),invalid,position(12,4,1),position(13,5),position(14,7)]);
  assert.deepEqual(groups.map(([k,g])=>[k,g.positions.length]),[[key(2).toBase58(),2],[key(3).toBase58(),1],[key(7).toBase58(),1]]);
});
test("one unavailable feed cannot block remaining markets",async()=>{
  const done:number[]=[],errors:number[]=[];
  await eachMarket([1,2,3,4,5,6],async n=>{if(n===2)throw Error();done.push(n)},n=>errors.push(n));
  assert.deepEqual(done.sort(),[1,3,4,5,6]);
  assert.deepEqual(errors,[2]);
});

test("a mark must be new, two-sided and fresh on both clocks",()=>{
  const q={yesBid:0.29,yes:0.31,observed:99000};
  assert.deepEqual(nextMark(q,100,98,100000),{ts:99,bps:3000});
  for(const bad of [{observed:69000},{observed:101000},{yes:1},{yes:0.2},{yesBid:NaN}]){
    assert.equal(nextMark({...q,...bad},100,0,100000),null);
  }
  assert.equal(nextMark(q,100,99,100000),null);
  assert.equal(nextMark(q,98,90,100000),null);
});
test("same mark checks each side individually and cannot liquidate stale or pre-open loans",()=>{
  const p=position(7,2).account.data;
  p.writeBigUInt64LE(5000000n,113);
  p.writeBigUInt64LE(1000000n,129);
  p.writeBigInt64LE(60n,147);
  assert.equal(canLiquidate(p,2300,99,100),false);
  p[112]=1;
  assert.equal(canLiquidate(p,2300,99,100),true);
  for(const time of [60,69,101])assert.equal(canLiquidate(p,2300,time,100),false);
});
