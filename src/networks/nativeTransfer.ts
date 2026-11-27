import {
  Connection,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { Buffer } from "buffer";
import { requireNetwork, type NetworkId } from "./catalog";
export type NativeQuote = {
  id: string;
  networkId: NetworkId;
  owner: string;
  to: string;
  amount: string;
  units: string;
  feeUnits: string;
  expiresAt: number;
  blockhash: string;
  lastValidBlockHeight: number;
  transaction: string;
};
export function nativeUnits(amount: unknown) {
  if (typeof amount !== "string" || !/^\d{1,12}(\.\d{1,9})?$/.test(amount))
    throw Error("Enter a SOL amount with up to 9 decimals.");
  const [w, f = ""] = amount.split("."),
    n = BigInt(w) * 1000000000n + BigInt(f.padEnd(9, "0"));
  if (!n || n > 18446744073709551615n) throw Error("Invalid SOL amount");
  return n;
}
export function assertNativeRequest(
  networkId: unknown,
  owner: string,
  to: string,
  amount: unknown
) {
  const n = requireNetwork(networkId);
  if (n.id === "surfpool" || !n.capabilities.send)
    throw Error("Native transfers are not connected on this network");
  const from = new PublicKey(owner),
    destination = new PublicKey(to);
  if (
    !PublicKey.isOnCurve(from.toBytes()) ||
    !PublicKey.isOnCurve(destination.toBytes()) ||
    from.equals(destination)
  )
    throw Error("Choose a different Solana wallet recipient");
  return { network: n, from, destination, units: nativeUnits(amount) };
}
export function publicConnection(networkId: NetworkId, signal?: AbortSignal) {
  const n = requireNetwork(networkId);
  if (n.id === "surfpool") throw Error("Expected a public Solana network");
  return new Connection(n.rpc, {
    commitment: "confirmed",
    fetch: (url, init) =>
      fetch(url, {
        ...init,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
          : AbortSignal.timeout(15000),
      }),
  });
}
export async function prepareNativeQuote(
  networkId: NetworkId,
  owner: string,
  to: string,
  amount: string,
  c = publicConnection(networkId),
  now = Date.now
) {
  const r = assertNativeRequest(networkId, owner, to, amount);
  if (c.rpcEndpoint !== r.network.rpc)
    throw Error("RPC does not match selected network");
  const [latest, balance] = await Promise.all([
    c.getLatestBlockhash("confirmed"),
    c.getBalance(r.from, "confirmed"),
  ]);
  if (!Number.isSafeInteger(balance))
    throw Error("Cannot read exact native balance");
  const tx = new VersionedTransaction(
      new TransactionMessage({
        payerKey: r.from,
        recentBlockhash: latest.blockhash,
        instructions: [
          SystemProgram.transfer({
            fromPubkey: r.from,
            toPubkey: r.destination,
            lamports: r.units,
          }),
        ],
      }).compileToV0Message()
    ),
    fee = (await c.getFeeForMessage(tx.message, "confirmed")).value;
  if (fee === null || !Number.isSafeInteger(fee) || fee < 0)
    throw Error("Network fee is unavailable");
  if (r.units + BigInt(fee) > BigInt(balance))
    throw Error("Not enough SOL for the amount and network fee");
  return {
    id: crypto.randomUUID(),
    networkId,
    owner,
    to,
    amount,
    units: String(r.units),
    feeUnits: String(fee),
    expiresAt: now() + 45000,
    ...latest,
    transaction: Buffer.from(tx.serialize()).toString("base64"),
  } as NativeQuote;
}
export function validateNativeQuote(
  q: NativeQuote,
  networkId: NetworkId,
  owner: PublicKey,
  now = Date.now
) {
  assertNativeRequest(networkId, owner.toBase58(), q.to, q.amount);
  if (
    q.networkId !== networkId ||
    q.owner !== owner.toBase58() ||
    now() >= q.expiresAt ||
    q.units !== String(nativeUnits(q.amount))
  )
    throw Error("Native transfer review changed or expired");
  const tx = VersionedTransaction.deserialize(
      Buffer.from(q.transaction, "base64")
    ),
    expected = new TransactionMessage({
      payerKey: owner,
      recentBlockhash: q.blockhash,
      instructions: [
        SystemProgram.transfer({
          fromPubkey: owner,
          toPubkey: new PublicKey(q.to),
          lamports: BigInt(q.units),
        }),
      ],
    }).compileToV0Message();
  if (
    !Buffer.from(tx.message.serialize()).equals(
      Buffer.from(expected.serialize())
    ) ||
    tx.message.header.numRequiredSignatures !== 1
  )
    throw Error("Native transfer differs from the reviewed action");
  return tx;
}
