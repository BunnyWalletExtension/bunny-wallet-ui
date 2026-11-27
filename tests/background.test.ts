import assert from "node:assert/strict";
let listener: any;
const state: Record<string, unknown> = {
  password: "obsolete-plaintext",
  timeLogIn: "old",
};
let access: string | undefined;
(globalThis as any).chrome = {
  tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
  storage: {
    local: {
      async get(keys: string[]) {
        const out: Record<string, unknown> = {};
        for (const k of keys)
          if (k in state) out[k] = structuredClone(state[k]);
        return out;
      },
      async set(values: Record<string, unknown>) {
        Object.assign(state, structuredClone(values));
      },
      async remove(keys: string[]) {
        keys.forEach((k) => delete state[k]);
      },
      async clear() {
        Object.keys(state).forEach((k) => delete state[k]);
      },
      async setAccessLevel({ accessLevel }: { accessLevel: string }) {
        access = accessLevel;
      },
    },
  },
  windows: {
    onRemoved: { addListener() {} },
    create: async () => ({ id: 7, tabs: [{ id: 8 }] }),
    update: async () => {},
  },
  action: { openPopup: async () => {} },
  runtime: {
    id: "test-extension",
    sendMessage: async () => {},
    onMessage: {
      addListener(fn: any) {
        listener = fn;
      },
    },
  },
};
await import("../src/background-script/index");
const popup = {
  id: "test-extension",
  url: "chrome-extension://test-extension/index.html",
};
function request(
  method: string,
  params: Record<string, unknown> = {},
  sender: any = popup
) {
  return new Promise<any>((resolve) =>
    listener({ channel: "bunny-vault", method, params }, sender, resolve)
  );
}
assert.equal((await request("status")).ok, true);
assert.deepEqual((await request("transaction.capabilities")).result, {
  version: 1,
  confirmationWindow: true,
});
assert.equal(access, "TRUSTED_CONTEXTS");
assert(!("password" in state));
assert(!("timeLogIn" in state));
const unauthorized = await request(
  "status",
  {},
  { id: "test-extension", url: "https://example.test", tab: { id: 1 } }
);
assert.equal(unauthorized.ok, false);
assert.match(unauthorized.error, /Unauthorized/);
assert.equal(
  (
    await request("create", {
      password: "background-test-2026",
      confirmation: "background-test-2026",
    })
  ).ok,
  true
);
assert.equal((await request("unlock", { password: "wrong" })).ok, false);
const opened = await request("unlock", { password: "background-test-2026" });
assert.equal(opened.result.unlocked, true);
assert.equal((await request("exportSeed")).ok, false);
assert.equal(
  (await request("signTransaction", { transaction: "arbitrary" })).ok,
  false
);
assert.equal(
  (await request("surfpool.execute", { walletId: "none", action: "drain" })).ok,
  false
);

const added = await request("addWallet", {
  name: "Network fixture",
  mnemonic:
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
});
assert.equal(added.ok, true);
const nativeWallet = added.result.wallets[0];
const realFetch = globalThis.fetch;
let broadcasts = 0;
const testBlockhash = "11111111111111111111111111111111";
globalThis.fetch = async (input: any, init: any) => {
  assert.equal(String(input), "https://api.devnet.solana.com");
  const body = JSON.parse(init.body);
  let result;
  if (body.method === "getBalance")
    result = { context: { slot: 1 }, value: 1000000000 };
  else if (body.method === "getLatestBlockhash")
    result = {
      context: { slot: 1 },
      value: { blockhash: testBlockhash, lastValidBlockHeight: 10 },
    };
  else if (body.method === "getFeeForMessage")
    result = { context: { slot: 1 }, value: 5000 };
  else {
    if (body.method === "sendTransaction") broadcasts++;
    throw Error("Unexpected RPC method " + body.method);
  }
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }), {
    headers: { "content-type": "application/json" },
  });
};
assert.equal(
  (await request("network.select", { networkId: "solana-devnet" })).ok,
  true
);
const native = await request("native.prepare", {
  walletId: nativeWallet.id,
  networkId: "solana-devnet",
  to: "3N44YE56Bc8CPVSgzvXwvc51eveJMdsX51TWV1hoxb7N",
  amount: "0.1",
});
assert.equal(native.ok, true, native.error);
assert.equal(native.result.networkId, "solana-devnet");
assert.equal(
  (await request("network.select", { networkId: "surfpool" })).ok,
  true
);
const stale = await request("native.submit", {
  walletId: nativeWallet.id,
  networkId: "solana-devnet",
  quoteId: native.result.id,
  confirmed: true,
});
assert.equal(stale.ok, false);
assert.match(stale.error, /confirmation window/);
assert.equal(broadcasts, 0);
assert.equal(
  (await request("network.select", { networkId: "https://evil.invalid" })).ok,
  false
);
globalThis.fetch = realFetch;
console.log(
  "PASS background network switch invalidates native review before signing/broadcast"
);

assert.equal((await request("lock")).result.unlocked, false);
assert.equal((await request("status")).result.unlocked, false);
assert(!JSON.stringify(state).includes("background-test-2026"));
// A web page/content script cannot invoke Pro operations or raw signing.
assert.equal(
  (
    await request(
      "managed.execute",
      { action: "register", walletId: "missing", confirmed: true },
      { id: "test-extension", url: "http://127.0.0.1:18788/", tab: { id: 42 } }
    )
  ).ok,
  false
);
assert.equal(
  (
    await request("managed.execute", {
      action: "register",
      walletId: "missing",
      confirmed: true,
    })
  ).ok,
  false
);
assert.match(
  (
    await request("managed.execute", {
      action: "register",
      walletId: "missing",
    })
  ).error,
  /confirm/
);
assert.equal(
  (
    await request("managed.execute", {
      action: "register",
      walletId: "missing",
      confirmed: true,
      policy: { maxAmount: "10" },
    })
  ).ok,
  false
);
assert.equal((await request("registration.approve")).ok, false);
assert.equal(
  (
    await request("surfpool.execute", {
      walletId: "none",
      action: "swap",
      quoteId: "bad",
    })
  ).ok,
  false
);
assert.equal(
  (
    await request("surfpool.execute", {
      walletId: "none",
      action: "swap",
      quoteId: "310ac023-ae41-47a0-92be-7a9546a7f764",
      transaction: "raw",
    })
  ).ok,
  false
);
assert.equal(
  listener(
    { channel: "bunny-portal", method: "request", params: {} },
    { id: "test-extension", url: "http://127.0.0.1:18788/", tab: { id: 42 } },
    () => {
      throw Error("Removed portal should not respond");
    }
  ),
  false
);
console.log(
  "PASS wallet-only Pro: popup approval, full-balance scope, locked-wallet rejection and removed web portal"
);
console.log(
  "PASS background integration: trusted storage, cleanup, sender rejection, create/unlock/lock, unsupported export/raw signing, no persisted password"
);
delete (globalThis as any).chrome;
