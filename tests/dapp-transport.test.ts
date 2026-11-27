import assert from "node:assert/strict";
import { DappTransport, BRIDGE_ERROR } from "../src/security/dappTransport";
let posted: any;
const t = new DappTransport((m) => {
  posted = m;
}, 15);
await assert.rejects(
  () => t.send("connect"),
  (e) => e instanceof Error && e.message === BRIDGE_ERROR
);
t.accept({ id: posted.id, ok: true, result: "late" });
const current = t.send("bridge.ping");
t.accept({ id: posted.id, ok: true, result: { protocolVersion: 2 } });
assert.deepEqual(await current, { protocolVersion: 2 });
const rejected = t.send("connect");
t.accept({ id: posted.id, ok: false, error: "Reload page" });
await assert.rejects(() => rejected, /Reload page/);
const broken = new DappTransport(() => {
  throw Error("Extension context invalidated");
}, 15);
await assert.rejects(() => broken.send("connect"), /context invalidated/);
console.log(
  "PASS dApp transport: quick timeout, ignored late response, correlated replies and immediate context errors"
);
