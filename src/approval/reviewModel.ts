import type { TransactionReview } from "./types";
import type { SponsoredQuote } from "../security/paymaster";
import type { NetworkId } from "../networks/catalog";
const names: Record<string, string> = {
  send: "Send",
  bankDeposit: "Deposit to Bank",
  bankWithdraw: "Withdraw from Bank",
  deposit: "Deposit to Earn",
  withdraw: "Withdraw from Earn",
  setup: "Create smart wallet",
  delegate: "Delegate smart-wallet access",
  reclaim: "Restore owner control",
  fundAllManaged: "Add funds to Pro",
  fundManaged: "Add funds to Pro",
  swap: "Swap tokens",
  refresh: "Refresh Earn rate",
  fundedAction: "Fund action from Earn",
};
export function initialReview(
  walletName: string,
  owner: string,
  networkId: NetworkId,
  request: Record<string, unknown>
): TransactionReview {
  return {
    kind: "transaction",
    action: String(request.action),
    title: names[String(request.action)] || "Review transaction",
    walletName,
    owner,
    networkId,
    to: typeof request.to === "string" ? request.to : undefined,
    protocol: String(request.action).startsWith("bank")
      ? "bank"
      : ["deposit", "withdraw", "refresh", "fundManaged"].includes(
          String(request.action)
        ) && typeof request.protocol === "string"
      ? request.protocol
      : undefined,
    amounts: request.amount
      ? [
          {
            asset: String(request.asset || "USDC"),
            amount: String(request.amount),
          },
        ]
      : [],
    feeAsset: networkId === "surfpool" ? "USDC" : "SOL",
    feeChoices: networkId === "surfpool" ? ["USDC", "USDT", "WSOL"] : ["SOL"],
    programs: [],
  };
}
export function unitText(units: string, decimals: number) {
  const n = BigInt(units),
    scale = 10n ** BigInt(decimals),
    fraction = (n % scale)
      .toString()
      .padStart(decimals, "0")
      .replace(/0+$/, "");
  return `${n / scale}${fraction ? "." + fraction : ""}`;
}
export function sponsoredReview(
  base: TransactionReview,
  q: SponsoredQuote
): TransactionReview {
  const summary = q.summary;
  return {
    ...base,
    amounts: summary?.amount
      ? [{ asset: summary.asset || "USDC", amount: summary.amount }]
      : base.amounts,
    trade: summary?.trade || undefined,
    assets: summary?.assets?.map((a) => ({
      asset: a.asset,
      amount: unitText(a.units, a.decimals),
    })),
    funding: summary?.funding || undefined,
    programs: summary?.programs || [],
    feeAsset: q.feeAsset,
    feeUnits: q.feeUnits,
    networkFeeLamports: q.networkFeeLamports,
    rentLamports: q.rentLamports,
    feeFunding: q.feeFunding,
    pricing: q.pricing,
    expiresAt: q.expiresAt,
    quoteId: q.id,
  };
}
