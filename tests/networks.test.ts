import assert from "node:assert/strict";
import {
  Keypair,
  VersionedTransaction,
  SystemProgram,
  TransactionMessage,
} from "@solana/web3.js";
import { Buffer } from "buffer";
import reducer, {
  selectNetwork,
  changeCurrentChain,
  changeRpc,
  lockNetwork,
  unlockNetwork,
} from "../src/redux/slices/chainSlice";
import {
  NETWORKS,
  requireNetwork,
  explorerTransaction,
} from "../src/networks/catalog";
import { NetworkSession } from "../src/security/networkSession";
import {
  nativeUnits,
  prepareNativeQuote,
  validateNativeQuote,
  assertNativeRequest,
} from "../src/networks/nativeTransfer";
import {
  readPublicBalance,
  readPublicActivity,
} from "../src/networks/publicReader";
let state = reducer(undefined, { type: "init" });
state = reducer(state, selectNetwork("surfpool"));
assert.equal(state.rpc, requireNetwork("surfpool").rpc);
state = reducer(state, lockNetwork("transfer"));
state = reducer(state, lockNetwork("pro"));
state = reducer(state, selectNetwork("solana-devnet"));
assert.equal(state.curr, "Solana Surfpool");
state = reducer(state, unlockNetwork("transfer"));
state = reducer(state, changeCurrentChain("Solana Devnet"));
assert.equal(state.curr, "Solana Surfpool");
state = reducer(state, unlockNetwork("pro"));
state = reducer(state, selectNetwork("solana-devnet"));
assert.equal(state.curr, "Solana Devnet");
assert.equal(state.rpc, requireNetwork("solana-devnet").rpc);
state = reducer(state, changeRpc(requireNetwork("surfpool").rpc));
assert.equal(state.rpc, requireNetwork("solana-devnet").rpc);
state = reducer(state, selectNetwork("base"));
assert.equal(state.curr, "Solana Devnet");
assert.equal(
  NETWORKS.find((n) => n.id === "solana-devnet")?.capabilities.earn,
  false
);
const context = new NetworkSession("solana-devnet"),
  guard = context.guard("solana-devnet");
assert.equal(context.select("solana-devnet"), false);
guard();
context.select("surfpool");
assert.throws(guard, /Network changed/);
context.select("solana-devnet");
assert.throws(guard, /Network changed/);
assert.throws(() => context.guard("surfpool"), /Selected network/);
assert.throws(() => context.select("https://evil.invalid"));
const owner = Keypair.generate().publicKey,
  to = Keypair.generate().publicKey,
  blockhash = Keypair.generate().publicKey.toBase58(),
  rpc = {
    rpcEndpoint: requireNetwork("solana-devnet").rpc,
    getBalance: async () => 1000000000,
    getLatestBlockhash: async () => ({ blockhash, lastValidBlockHeight: 123 }),
    getFeeForMessage: async () => ({ value: 5000 }),
  } as any;
const q = await prepareNativeQuote(
  "solana-devnet",
  String(owner),
  String(to),
  "0.123456789",
  rpc,
  () => 1000
);
assert.equal(q.units, "123456789");
assert.equal(q.feeUnits, "5000");
validateNativeQuote(q, "solana-devnet", owner, () => 2000);
assert.equal(nativeUnits("0.000000001"), 1n);
for (const n of ["0", "-1", "1e3", "0.1234567891"])
  assert.throws(() => nativeUnits(n));
await assert.rejects(
  () =>
    prepareNativeQuote("solana-devnet", String(owner), String(to), "1", rpc),
  /network fee/
);
await assert.rejects(
  () =>
    prepareNativeQuote("solana-devnet", String(owner), String(to), "0.1", {
      ...rpc,
      rpcEndpoint: requireNetwork("surfpool").rpc,
    }),
  /RPC/
);
assert.throws(
  () => validateNativeQuote(q, "solana-testnet", owner, () => 2000),
  /changed/
);
assert.throws(
  () => validateNativeQuote(q, "solana-devnet", owner, () => q.expiresAt),
  /expired/
);
assert.throws(
  () =>
    validateNativeQuote(
      { ...q, to: String(Keypair.generate().publicKey) },
      "solana-devnet",
      owner,
      () => 2000
    ),
  /differs/
);
assert.throws(
  () => assertNativeRequest("solana-mainnet", String(owner), String(to), "1"),
  /not connected/
);
assert.throws(
  () => assertNativeRequest("surfpool", String(owner), String(to), "1"),
  /not connected/
);
const modified = VersionedTransaction.deserialize(
  Buffer.from(q.transaction, "base64")
);
modified.message.compiledInstructions[0].data[4] ^= 1;
assert.throws(
  () =>
    validateNativeQuote(
      {
        ...q,
        transaction: Buffer.from(modified.serialize()).toString("base64"),
      },
      "solana-devnet",
      owner,
      () => 2000
    ),
  /differs/
);
const snapshot = await readPublicBalance(rpc, owner);
assert.equal(snapshot.sol, 1);
assert.equal(snapshot.solLamports, 1000000000);
assert.equal(snapshot.smartWalletReady, false);
const message = new TransactionMessage({
  payerKey: owner,
  recentBlockhash: blockhash,
  instructions: [
    SystemProgram.transfer({ fromPubkey: owner, toPubkey: to, lamports: 1000 }),
  ],
}).compileToV0Message();
const rows = await readPublicActivity(
  {
    getSignaturesForAddress: async () => [
      {
        signature: "genuine-test-signature",
        slot: 77,
        confirmationStatus: "confirmed",
        err: null,
      },
    ],
    getTransaction: async () => ({
      transaction: { message },
      meta: {
        err: null,
        preBalances: [100000, 0],
        postBalances: [94000, 1000],
        fee: 5000,
      },
    }),
  } as any,
  owner
);
assert.equal(rows[0].amount, -0.000001);
assert.equal(rows[0].label, "Sent SOL");
assert.equal(rows[0].signature, "genuine-test-signature");
assert(
  explorerTransaction(requireNetwork("solana-devnet"), "sig")?.endsWith(
    "?cluster=devnet"
  )
);
assert.equal(explorerTransaction(requireNetwork("surfpool"), "sig"), null);
console.log(
  "PASS network selection: atomic RPC binding, nested transaction locks and unsupported Base"
);
console.log(
  "PASS network epochs: switching away and back invalidates old signing requests"
);
console.log(
  "PASS native review: exact SOL units, fee reserve, network/RPC/recipient/message/expiry binding"
);
console.log(
  "PASS public reader: RPC balances and genuine activity without demo data or local Earn"
);
