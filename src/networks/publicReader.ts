import { PublicKey, type Connection } from "@solana/web3.js";
import type { ChainState, Activity } from "../component/useSurfpoolWallet";
export async function readPublicBalance(
  c: Connection,
  owner: PublicKey
): Promise<ChainState> {
  const solLamports = await c.getBalance(owner, "confirmed");
  if (!Number.isSafeInteger(solLamports))
    throw Error("Cannot read exact SOL balance");
  return {
    owner: owner.toBase58(),
    sol: solLamports / 1e9,
    solLamports,
    usdc: 0,
    assets: 0,
    principal: 0,
    feesPaid: 0,
    bankUsdc: 0,
    shares: "0",
    exchangePrice: "0",
    time: 0,
    smartWalletReady: false,
  };
}
export async function readPublicActivity(
  c: Connection,
  owner: PublicKey
): Promise<Activity[]> {
  const signatures = await c.getSignaturesForAddress(
    owner,
    { limit: 12 },
    "confirmed"
  );
  const rows: Activity[] = [];
  for (const s of signatures) {
    let raw;
    try {
      raw = await c.getTransaction(s.signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
    } catch {
      /* Keep genuine signature/status even if transaction body was pruned. */
    }
    let amount: number | undefined, fee: number | undefined;
    if (raw?.meta) {
      const keys = raw.transaction.message.getAccountKeys({
        accountKeysFromLookups: raw.meta.loadedAddresses,
      });
      let index = -1;
      for (let i = 0; i < keys.length; i++)
        if (keys.get(i)?.equals(owner)) index = i;
      if (index >= 0)
        amount =
          (raw.meta.postBalances[index] -
            raw.meta.preBalances[index] +
            (index === 0 ? raw.meta.fee : 0)) /
          1e9;
      fee = raw.meta.fee / 1e9;
    }
    rows.push({
      signature: s.signature,
      label:
        amount === undefined || amount === 0
          ? "Transaction"
          : amount > 0
          ? "Received SOL"
          : "Sent SOL",
      status: s.err
        ? "Failed"
        : s.confirmationStatus === "processed"
        ? "Pending"
        : "Confirmed",
      slot: s.slot,
      amount,
      asset: "SOL",
      fee,
    });
  }
  return rows;
}
