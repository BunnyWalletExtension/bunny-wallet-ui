import assert from "node:assert/strict";
import { dappIdentity } from "../src/security/dappSession";
const sender = {
  id: "bunny-test",
  frameId: 0,
  url: "http://127.0.0.1:5174/",
  tab: { id: 8, url: "http://127.0.0.1:5174/" },
};
assert.deepEqual(dappIdentity(sender, "bunny-test"), {
  tabId: 8,
  origin: "http://127.0.0.1:5174",
});
for (const bad of [
  { ...sender, id: "other" },
  { ...sender, frameId: 2 },
  { ...sender, tab: undefined },
  { ...sender, url: "https://evil.test/" },
  { ...sender, tab: { id: 8, url: "https://evil.test/" } },
  { ...sender, url: "http://127.0.0.1:5175/" },
])
  assert.throws(() => dappIdentity(bad, "bunny-test"));
console.log(
  "PASS bank dApp identity: extension ID, exact local origin, top frame and tab URL binding"
);
