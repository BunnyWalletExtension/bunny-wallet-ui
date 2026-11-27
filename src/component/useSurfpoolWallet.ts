import { previewApproval } from "../approval/preview";
import { initialReview, sponsoredReview } from "../approval/reviewModel";
import { requestTransaction } from "../security/client";
import { acquireNetworkLock } from "../networks/operationLock";
import {
  feeCap,
  validateSponsoredQuote,
  type FeeAsset,
  type SponsoredQuote,
} from "../security/paymaster";
import { localTestKey } from "../surfpoolTestSession";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import { vaultRequest } from "../security/client";

export type EarnState = {
  mode: "simple" | "pro" | "external";
  agent: string;
  pendingSwitch: boolean;
  protocol: "jupiter" | "save" | "wasabi" | "unknown" | null;
  valuationAvailable: boolean;
  botConnected: boolean;
  fees: Record<
    "jupiter" | "save" | "wasabi",
    { simpleBps: number; proBps: number } | null
  >;
};
export type EarnAsset = "USDC" | "USDT" | "WSOL";
export type TokenPosition = {
  protocol: "jupiter" | "save" | "wasabi" | null;
  assets: number;
  principal: number;
  feesPaid: number;
  shares: string;
};
export type AssetHolding = {
  spendable?: number;
  estimatedExitFee?: number;
  earnFeeBps?: number;
  available: number;
  smartWallet: number;
  earn: number;
  total: number;
  principal: number;
  unrealizedProfit: number;
};
export type ChainState = {
  holdings?: Record<EarnAsset, AssetHolding>;
  bankBalances?: Record<EarnAsset, number>;
  balances?: Record<EarnAsset, number>;
  positions?: Record<EarnAsset, TokenPosition>;
  markets?: Record<string, { available: boolean; reason: string | null }>;
  earn?: EarnState;
  owner: string;
  sol: number;
  solLamports?: number;
  usdc: number;
  assets: number;
  principal: number;
  feesPaid: number;
  bankUsdc: number;
  shares: string;
  exchangePrice: string;
  time: number;
  smartWalletReady: boolean;
};
export type Activity = {
  signature: string;
  label: string;
  status: string;
  amount?: number;
  asset?: string;
  fee?: number;
  slot: number;
};
type Wallet = { id: string; name: string; publicKey: string };
type WalletSigner = { publicKey: PublicKey; walletId?: string };
type Store = { wallets: { value: Wallet[]; indexWallet: number } };
export type Notice = {
  kind: "success" | "error" | "info";
  text: string;
  signature?: string;
};
export async function surfpoolApi(
  route: string,
  body?: object,
  signal?: AbortSignal
) {
  let response: Response;
  try {
    response = await fetch(`http://127.0.0.1:18787${route}`, {
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(45000)])
        : AbortSignal.timeout(45000),
    });
  } catch {
    throw Error(
      "Surfpool is unavailable. Start the local RPC and wallet API, then retry."
    );
  }
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error || "The local network rejected this request.");
  return data;
}
export function useSurfpoolWallet(activityView: boolean, enabled = true) {
  const wallet = useSelector(
    (s: Store) => s.wallets.value[s.wallets.indexWallet]
  );
  const readAbort = useRef<AbortController | null>(null);
  const key = useRef<WalletSigner | null>(null),
    inFlight = useRef(false);
  const [state, setState] = useState<ChainState | null>(null),
    [activities, setActivities] = useState<Activity[]>([]);
  const [busy, setBusy] = useState(false),
    [phase, setPhase] = useState(""),
    [online, setOnline] = useState(false);
  const [activityLoading, setActivityLoading] = useState(true);
  const [notice, setNotice] = useState<Notice | null>(null),
    [updated, setUpdated] = useState<Date | null>(null);
  const refresh = useCallback(async () => {
    const current = key.current;
    if (!current) return;
    try {
      const next: ChainState = await surfpoolApi(
        `/state?owner=${current.publicKey}`,
        undefined,
        readAbort.current?.signal
      );
      if (key.current !== current) return;
      setState(next);
      setOnline(true);
      setUpdated(new Date());
    } catch (e) {
      if (key.current !== current) return;
      setOnline(false);
      throw e;
    }
  }, []);
  const refreshActivity = useCallback(async () => {
    const current = key.current;
    if (!current) return;
    setActivityLoading(true);
    try {
      const entries: Activity[] = await surfpoolApi(
        `/activity?owner=${current.publicKey}`,
        undefined,
        readAbort.current?.signal
      );
      if (key.current === current) setActivities(entries);
    } finally {
      if (key.current === current) setActivityLoading(false);
    }
  }, []);
  useEffect(() => {
    let live = true;
    key.current = null;
    setState(null);
    setActivities([]);
    setActivityLoading(true);
    setNotice(null);
    setOnline(false);
    if (!enabled) return;
    readAbort.current = new AbortController();
    if (localTestKey) {
      key.current = localTestKey;
      refresh()
        .then(refreshActivity)
        .catch((e) => {
          if (live) setNotice({ kind: "error", text: e.message });
        });
      return () => {
        live = false;
        key.current = null;
        readAbort.current?.abort();
      };
    }
    if (!wallet) return;
    key.current = {
      publicKey: new PublicKey(wallet.publicKey),
      walletId: wallet.id,
    };
    refresh()
      .then(refreshActivity)
      .catch((e) => {
        if (live) setNotice({ kind: "error", text: e.message });
      });
    return () => {
      live = false;
      key.current = null;
      readAbort.current?.abort();
    };
  }, [wallet, refresh, refreshActivity, enabled]);
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden" || inFlight.current) return;
      refresh().catch(() => {});
      if (activityView) refreshActivity().catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [refresh, refreshActivity, activityView, enabled]);
  async function sponsoredSubmit(
    signer: WalletSigner,
    action: string,
    extra: object = {}
  ) {
    if (!localTestKey) throw Error("Use the signing window");
    const testKey = localTestKey,
      request = { ...extra, action },
      base = initialReview(
        wallet?.name || "Preview wallet",
        signer.publicKey.toBase58(),
        "surfpool",
        request
      );
    let draftId: string | undefined;
    setPhase("Review transaction");
    const result = await previewApproval(base, {
      initial: base,
      prepare: async (asset) => {
        if (key.current !== signer) throw Error("Wallet changed");
        const policy = {
          asset: asset as FeeAsset,
          maxFeeUnits: feeCap(asset as FeeAsset),
        };
        if (!draftId) {
          const d = await surfpoolApi("/paymaster/draft", {
            owner: signer.publicKey.toBase58(),
            request,
          });
          draftId = d.id;
        }
        const q: SponsoredQuote = await surfpoolApi("/paymaster/quote", {
          quoteId: draftId,
          feeAsset: asset,
          maxFeeUnits: policy.maxFeeUnits,
        });
        return { review: sponsoredReview(base, q), data: { q, policy } };
      },
      submit: async (p) => {
        if (key.current !== signer) throw Error("Wallet changed");
        const { q, policy } = p.data as {
          q: SponsoredQuote;
          policy: { asset: FeeAsset; maxFeeUnits: string };
        };
        const config = await surfpoolApi("/paymaster/config"),
          tx = await validateSponsoredQuote(
            q,
            signer.publicKey,
            request,
            policy,
            config,
            new (
              await import("@solana/web3.js")
            ).Connection("http://127.0.0.1:18999", "confirmed")
          );
        tx.sign([testKey]);
        return surfpoolApi("/paymaster/submit", {
          quoteId: q.id,
          transaction: Buffer.from(tx.serialize()).toString("base64"),
        });
      },
      cancel: async () => {
        if (draftId)
          await surfpoolApi("/paymaster/cancel", { quoteId: draftId });
      },
    });
    return result.signature as string;
  }
  async function execute(
    action:
      | "fund"
      | "send"
      | "deposit"
      | "withdraw"
      | "refresh"
      | "advance"
      | "delegate"
      | "reclaim"
      | "fundAllManaged"
      | "swap",
    extra: Record<string, unknown> = {}
  ) {
    const signer = key.current;
    if (!enabled || !signer || inFlight.current) return false;
    const releaseNetwork = acquireNetworkLock();
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    let signature: string | undefined;
    try {
      if (action === "fund" && !localTestKey) {
        const r = await vaultRequest<{ signature: string }>(
          "surfpool.execute",
          { walletId: signer.walletId, action }
        );
        signature = r.signature;
      } else if (action === "fund") {
        setPhase("Requesting test funds");
        const result = await surfpoolApi("/fund", {
          owner: signer.publicKey.toBase58(),
        });
        signature = result.faucet.signature;
      } else if (!localTestKey) {
        setPhase("Review in signing window");
        const r = await requestTransaction({
          walletId: signer.walletId,
          networkId: "surfpool",
          request: { ...extra, action },
        });
        signature = r.signature as string | undefined;
      } else {
        if (["deposit", "delegate", "fundAllManaged"].includes(action)) {
          setPhase("Checking Earn account");
          const current: ChainState = await surfpoolApi(
            `/state?owner=${signer.publicKey}`
          );
          if (!current.smartWalletReady) {
            setPhase("Setting up your Earn account");
            await sponsoredSubmit(signer, "setup");
          }
        }
        if (action === "advance") {
          setPhase("Advancing local time");
          await surfpoolApi("/advance", { days: extra.days });
          signature = await sponsoredSubmit(signer, "refresh", {
            protocol: "jupiter",
            asset: "USDC",
          });
        } else if (action === "delegate" || action === "reclaim") {
          const current: ChainState = await surfpoolApi(
            `/state?owner=${signer.publicKey}`
          );
          if (
            !current.earn?.pendingSwitch &&
            current.earn?.mode !== (action === "delegate" ? "pro" : "simple")
          )
            signature = await sponsoredSubmit(signer, action, extra);
        } else signature = await sponsoredSubmit(signer, action, extra);
      }
      if (key.current !== signer) return true;
      const labels = {
        swap: "Swap confirmed. Your balances have been updated.",
        delegate: "Pro permission requested.",
        reclaim: "Owner control requested.",
        fundAllManaged: "All available USDC, USDT and wSOL moved to Pro.",
        fund: "+5 SOL · +1,000 USDC · +1,000 USDT · +1 wSOL",
        send: `Sent ${extra.amount} ${extra.asset}.`,
        deposit: `Deposited ${extra.amount} ${
          extra.asset === "WSOL" ? "wSOL" : extra.asset || "USDC"
        }.`,
        withdraw: `Withdrew ${extra.amount} ${
          extra.asset === "WSOL" ? "wSOL" : extra.asset || "USDC"
        }.`,
        refresh: "Rate updated.",
        advance: `+${extra.days} simulated days. Rate updated.`,
      };
      setNotice({ kind: "success", text: labels[action], signature });
      try {
        await refresh();
        await refreshActivity();
      } catch {
        setNotice({
          kind: "success",
          text: `${labels[action]} Balance refresh is pending; use Refresh.`,
          signature,
        });
      }
      return true;
    } catch (e) {
      if (key.current === signer)
        setNotice({
          kind:
            e instanceof Error && e.message === "Fee approval cancelled."
              ? "info"
              : "error",
          text: e instanceof Error ? e.message : String(e),
          signature,
        });
      return false;
    } finally {
      releaseNetwork();
      inFlight.current = false;
      setBusy(false);
      setPhase("");
    }
  }
  async function reload() {
    try {
      await refresh();
      await refreshActivity();
      setNotice(null);
    } catch (e) {
      setNotice({
        kind: "error",
        text: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return {
    wallet,
    state,
    activities,
    activityLoading,
    busy,
    phase,
    online,
    notice,
    updated,
    execute,
    reload,
    setNotice,
  };
}
