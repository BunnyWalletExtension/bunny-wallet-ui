import type { NetworkId } from "../networks/catalog";
import type { FeeAsset } from "../security/paymaster";
export type ApprovalStatus =
  | "OPENING"
  | "PREPARING"
  | "REVIEW"
  | "SUBMITTING"
  | "COMPLETE"
  | "REJECTED"
  | "FAILED"
  | "UNKNOWN";
export type ReviewAmount = { asset: string; amount: string; label?: string };
export type TransactionReview = {
  kind: "transaction" | "permission";
  action: string;
  title: string;
  networkId: NetworkId;
  owner: string;
  origin?: string;
  walletName: string;
  to?: string;
  protocol?: string;
  amounts: ReviewAmount[];
  trade?: {
    inputAsset: string;
    outputAsset: string;
    inputAmount: string;
    outputAmount: string;
    minimumReceived: string;
    slippageBps: number;
    provider: string;
  };
  assets?: ReviewAmount[];
  funding?: {
    fromEarn?: string;
    fromSmartWallet?: string;
    estimatedEarnFee?: string;
    asset?: string;
    earnFeeBps?: number;
    protocol?: string | null;
  };
  feeAsset: FeeAsset | "SOL" | "NONE";
  feeChoices: (FeeAsset | "SOL")[];
  feeUnits?: string;
  networkFeeLamports?: string;
  rentLamports?: string;
  feeFunding?: { fromEarn?: string; maxAdditionalEarnFee?: string };
  pricing?: { source: string; solUsdMicros: string };
  expiresAt?: number;
  programs: string[];
  message?: string;
  agent?: string;
  scope?: string;
  quoteId?: string;
};
export type ApprovalView = {
  id: string;
  status: ApprovalStatus;
  revision: number;
  step: number;
  review: TransactionReview;
  error?: string;
  canConfirm: boolean;
  history: { title: string; signature?: string }[];
  result?: Record<string, unknown>;
  windowId?: number;
};
export type PreparedApproval = { review: TransactionReview; data: unknown };
