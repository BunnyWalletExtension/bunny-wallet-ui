import test from "node:test";
import assert from "node:assert/strict";
import { vaultHealth, markStatus } from "../lib/vault-health.ts";

test("exact maintenance threshold for YES and complementary NO, without rounding collateral",()=>{
  for (const yes of [true,false]) {
    const at=(price:number)=>vaultHealth(500n,150n,yes,yes?price:10000-price)!;
    assert.equal(at(3450).hf,1);
    assert.equal(at(3450).liquidatable,true);
    assert.equal(at(3451).liquidatable,false);
    assert.equal(at(3449).liquidatable,true);
    assert.equal(at(3450).yesTrigger,yes?3450:6550);
    assert.equal(at(0).ltv,Infinity);
    assert.equal(at(6000).ltv,0.5);
    assert.equal(at(6000).buffer,0.425);
  }
});
test("handles no borrow, large amounts and fractional tick thresholds",()=>{
  assert.equal(vaultHealth(500n,0n,true,0),null);
  assert.throws(()=>vaultHealth(500n,150n,true,10001));
  const face=2n**64n-1n;
  const debt=face/3n;
  const h=vaultHealth(face,debt,true,6000)!;
  assert.equal(h.trigger,3833);
  assert.equal(vaultHealth(face,debt,true,3833)?.liquidatable,true);
  assert.equal(vaultHealth(face,debt,true,3834)?.liquidatable,false);
});
test("reject stale, future, pre-open and closed marks",()=>{
  const p={id:"1",market:"m",face:"500",debt:"150",yes:true,yesBps:4500,opened:10,observed:20,close:100,resolved:false};
  assert.equal(markStatus(p,50),null);
  assert.ok(markStatus(p,51));
  assert.ok(markStatus(p,19));
  assert.ok(markStatus({...p,observed:10},15));
  assert.ok(markStatus({...p,observed:95},100));
  assert.ok(markStatus({...p,resolved:true},25));
});
