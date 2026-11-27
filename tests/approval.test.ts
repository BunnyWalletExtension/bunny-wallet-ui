import assert from "node:assert/strict";
import { ApprovalBroker } from "../src/approval/broker";
import { initialReview } from "../src/approval/reviewModel";
const tick = () => new Promise((r) => setTimeout(r, 0));
const base = initialReview("Test", "owner", "surfpool", {
  action: "send",
  asset: "USDC",
  amount: "2",
  to: "recipient",
});
let focuses = 0;
let submits = 0,
  cancels = 0,
  now = 100,
  valid = true;
const broker = new ApprovalBroker({
  open: async () => ({ windowId: 11, tabId: 12 }),
  now: () => now,
  focus: async (id) => {
    assert.equal(id, 11);
    focuses++;
  },
});
function start() {
  return broker.start(
    base,
    () => {
      if (!valid) throw Error("Context changed");
    },
    async (flow) =>
      flow.review({
        initial: base,
        prepare: async (asset) => {
          if (asset === "WSOL") throw Error("Insufficient wSOL");
          return {
            review: {
              ...base,
              feeAsset: asset as "USDC" | "USDT",
              feeUnits: "1000",
              expiresAt: 1000,
            },
            data: asset,
          };
        },
        submit: async (p) => {
          submits++;
          return { signature: "sig-" + p.data, status: "CONFIRMED" };
        },
        cancel: async () => {
          cancels++;
        },
      })
  );
}
let { id } = start();
await tick();
let v = broker.status(id);
assert.equal(v.status, "REVIEW");
await broker.focus(id);
assert.equal(focuses, 1);
assert.equal(submits, 0);
assert.equal(submits, 0);
const old = v.revision;
await broker.setFee(id, old, "USDT");
assert.equal(broker.status(id).review.feeAsset, "USDT");
await assert.rejects(() => broker.confirm(id, old), /current transaction/);
assert.equal(submits, 0);
await broker.setFee(id, broker.status(id).revision, "WSOL");
v = broker.status(id);
assert.equal(v.canConfirm, false);
assert.match(v.error!, /Insufficient/);
await assert.rejects(() => broker.confirm(id, v.revision));
await broker.setFee(id, v.revision, "USDC");
v = broker.status(id);
await Promise.all([
  broker.confirm(id, v.revision),
  broker.confirm(id, v.revision).catch(() => {}),
]);
await tick();
assert.equal(submits, 1);
assert.equal(broker.status(id).status, "COMPLETE");
({ id } = start());
await tick();
broker.windowClosed(11);
assert.equal(broker.status(id).status, "REJECTED");
assert.equal(submits, 1);
assert(cancels > 0);
({ id } = start());
await tick();
broker.invalidate("Network changed");
assert.equal(broker.status(id).status, "REJECTED");
await broker.confirm(id, broker.status(id).revision);
assert.equal(submits, 1);
({ id } = start());
await tick();
v = broker.status(id);
now = 1100;
await assert.rejects(() => broker.confirm(id, v.revision), /expired/);
broker.reject(id);
now = 100;
({ id } = start());
await tick();
v = broker.status(id);
valid = false;
await assert.rejects(() => broker.confirm(id, v.revision), /Context changed/);
assert.equal(submits, 1);
broker.reject(id);
valid = true;
// Closing during submit cannot undo the first signature; the second step must never sign.
let finish!: (x: Record<string, unknown>) => void;
let second = 0;
({ id } = broker.start(
  base,
  () => {},
  async (flow) => {
    await flow.review({
      initial: base,
      prepare: async () => ({ review: base, data: null }),
      submit: () =>
        new Promise((r) => {
          finish = r;
        }),
      cancel: async () => {},
    });
    second++;
    return flow.review({
      initial: base,
      prepare: async () => ({ review: base, data: null }),
      submit: async () => ({}),
      cancel: async () => {},
    });
  }
));
await tick();
const pending = broker.confirm(id, broker.status(id).revision);
await tick();
broker.windowClosed(11);
finish({ signature: "first", status: "CONFIRMED" });
await pending;
await tick();
assert.equal(second, 1);
assert.equal(broker.status(id).status, "FAILED");
assert.equal(broker.status(id).history.length, 1);
console.log(
  "PASS approval lifecycle: explicit consent, fee revisions, failure recovery, close/reject, expiry, context invalidation, double submit and multi-step partial completion"
);
