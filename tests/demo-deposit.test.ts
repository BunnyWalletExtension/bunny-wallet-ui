import {test} from "node:test";
import assert from "node:assert/strict";
import {fillState} from "../lib/demo-deposit.ts";
import {journal,claimSubmission} from "../lib/demo-holds.ts";

test("explicit no-fill returns funds, incomplete or ambiguous replies remain held",()=>{
  const fill={order_id:"abc",fill_count:"2.00",remaining_count:"0.00"};
  assert.equal(fillState(fill,2),"filled");
  assert.equal(fillState({...fill,fill_count:"0"},2),"refund");
  for(const change of [{order_id:""},{fill_count:"1.00"},{remaining_count:"1"},{remaining_count:""},{fill_count:"2e0"}])
    assert.equal(fillState({...fill,...change},2),"unknown");
});
test("reservations reject duplicate sends, reused signatures and cancelled orders",()=>{
  const db=journal(":memory:");
  try{
    db.exec("INSERT INTO holds(id,state) VALUES('a','prepared'),('b','prepared'),('c','refund')");
    assert(claimSubmission(db,"a","sig"));
    assert(!claimSubmission(db,"a","another"));
    assert.throws(()=>claimSubmission(db,"b","sig"),/UNIQUE/);
    assert(!claimSubmission(db,"c","another"));
  }finally{db.close()}
});
