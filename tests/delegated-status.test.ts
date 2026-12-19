import test from "node:test";
import assert from "node:assert/strict";
import {delegatedSession} from "../lib/oracle-status.ts";
import {discriminator} from "../lib/smart-wallet-server.ts";

test("only a live, non-revoked mark permission signals readiness",()=>{
  const data=Buffer.alloc(48);
  discriminator("account:MarkPermission").copy(data);
  data.writeBigInt64LE(500n,40);
  assert.equal(delegatedSession(data,500000),null);
  data.fill(1,8,40);
  assert.equal(delegatedSession(data,501000)?.running,true);
  assert.equal(delegatedSession(data,575000),null);
  assert.equal(delegatedSession(data,490000),null);
  data[2]^=1;
  assert.equal(delegatedSession(data,502000),null);
});
