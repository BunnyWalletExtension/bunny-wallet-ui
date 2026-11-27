import assert from "node:assert/strict";
import { requestTransaction } from "../src/security/client";
const previousChrome = (globalThis as any).chrome;
let mode = "old";
const calls: string[] = [];
(globalThis as any).chrome = {
  runtime: {
    sendMessage(request: any, callback: any) {
      calls.push(request.method);
      if (mode === "old")
        return callback({ ok: false, error: "Unsupported vault method" });
      if (request.method === "transaction.capabilities")
        return callback({
          ok: true,
          result: {
            version: mode === "incompatible" ? 2 : 1,
            confirmationWindow: true,
          },
        });
      if (request.method === "transaction.request")
        return callback({ ok: true, result: { id: "review-id" } });
      if (request.method === "transaction.status")
        return callback({
          ok: true,
          result: {
            status: "COMPLETE",
            result: { signature: "confirmed-signature" },
          },
        });
      throw Error("Unexpected signing method");
    },
  },
};
try {
  await assert.rejects(
    () => requestTransaction({}),
    /chrome:\/\/extensions.*Reload/
  );
  assert.deepEqual(calls, ["transaction.capabilities"]);
  calls.length = 0;
  mode = "incompatible";
  await assert.rejects(() => requestTransaction({}), /Reload/);
  assert.deepEqual(calls, ["transaction.capabilities"]);
  calls.length = 0;
  mode = "current";
  assert.deepEqual(await requestTransaction({ walletId: "test" }), {
    signature: "confirmed-signature",
  });
  assert.deepEqual(calls, [
    "transaction.capabilities",
    "transaction.request",
    "transaction.status",
  ]);
  console.log(
    "PASS signing compatibility: old or incompatible background fails before creating a signing request; current background uses confirmation-window flow"
  );
} finally {
  if (previousChrome === undefined) delete (globalThis as any).chrome;
  else (globalThis as any).chrome = previousChrome;
}
