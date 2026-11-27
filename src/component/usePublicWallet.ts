import { previewApproval } from "../approval/preview";
import { initialReview } from "../approval/reviewModel";
import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { PublicKey } from "@solana/web3.js";
import { localTestKey } from "../surfpoolTestSession";
import { vaultRequest, requestTransaction } from "../security/client";
import { type WalletNetwork } from "../networks/catalog";
import {
  prepareNativeQuote,
  publicConnection,
  validateNativeQuote,
  type NativeQuote,
} from "../networks/nativeTransfer";
import {
  readPublicBalance,
  readPublicActivity,
} from "../networks/publicReader";
import { acquireNetworkLock } from "../networks/operationLock";
import type { Activity, ChainState, Notice } from "./useSurfpoolWallet";
import type { SpendPreview } from "../security/spend";
export function usePublicWallet(
  network: WalletNetwork,
  activityView: boolean,
  enabled: boolean
) {
  const wallet = useSelector(
    (s: any) => s.wallets.value[s.wallets.indexWallet]
  ) as { id: string; name: string; publicKey: string } | undefined;
  const [state, setState] = useState<ChainState | null>(null),
    [activities, setActivities] = useState<Activity[]>([]),
    [activityLoading, setActivityLoading] = useState(false),
    [online, setOnline] = useState(false),
    [busy, setBusy] = useState(false),
    [phase, setPhase] = useState(""),
    [notice, setNotice] = useState<Notice | null>(null),
    [updated, setUpdated] = useState<Date | null>(null);
  const session = useRef<{
      owner: PublicKey;
      abort: AbortController;
      connection: ReturnType<typeof publicConnection>;
      quotes: Map<string, NativeQuote>;
    } | null>(null),
    inFlight = useRef(false);
  async function refresh() {
    const s = session.current;
    if (!s) return;
    try {
      const next = await readPublicBalance(s.connection, s.owner);
      if (session.current === s) {
        setState(next);
        setOnline(true);
        setUpdated(new Date());
      }
    } catch (e) {
      if (session.current === s) setOnline(false);
      throw e;
    }
  }
  async function refreshActivity() {
    const s = session.current;
    if (!s) return;
    setActivityLoading(true);
    try {
      const rows = await readPublicActivity(s.connection, s.owner);
      if (session.current === s) setActivities(rows);
    } finally {
      if (session.current === s) setActivityLoading(false);
    }
  }
  useEffect(() => {
    setState(null);
    setActivities([]);
    setNotice(null);
    setOnline(false);
    if (!enabled || !wallet?.publicKey) return;
    const abort = new AbortController(),
      s = {
        owner: new PublicKey(wallet.publicKey),
        abort,
        connection: publicConnection(network.id, abort.signal),
        quotes: new Map<string, NativeQuote>(),
      };
    session.current = s;
    void refresh().catch(() => {
      if (session.current === s)
        setNotice({
          kind: "error",
          text: `Unable to reach ${network.label}. Check the connection and retry.`,
        });
    });
    return () => {
      session.current = null;
      abort.abort();
    };
  }, [enabled, network.id, wallet?.publicKey]);
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === "hidden" || inFlight.current) return;
      void refresh().catch(() => {});
    };
    const timer = setInterval(tick, 15000);
    return () => clearInterval(timer);
  }, [enabled, network.id]);
  useEffect(() => {
    const s = session.current;
    if (enabled && activityView)
      void refreshActivity().catch(() => {
        if (session.current === s)
          setNotice({
            kind: "error",
            text: `Could not load ${network.label} activity. Retry.`,
          });
      });
  }, [enabled, activityView, network.id, wallet?.publicKey]);
  async function prepareSend(
    to: string,
    amount: string
  ): Promise<SpendPreview> {
    const s = session.current;
    if (!s) throw Error("Select a wallet first");
    const q: NativeQuote = localTestKey
      ? await prepareNativeQuote(
          network.id,
          s.owner.toBase58(),
          to,
          amount,
          s.connection
        )
      : await vaultRequest<NativeQuote>("native.prepare", {
          walletId: wallet?.id,
          networkId: network.id,
          to,
          amount,
        });
    if (session.current !== s) throw Error("Network changed. Review again.");
    if (q.networkId !== network.id || q.owner !== s.owner.toBase58())
      throw Error("Transfer review network mismatch");
    s.quotes.set(q.id, q);
    return {
      id: q.id,
      expiresAt: q.expiresAt,
      asset: "SOL",
      protocol: null,
      fromWallet: amount,
      fromSmartWallet: "0",
      fromEarn: "0",
      estimatedEarnFee: "0",
      earnFeeBps: 0,
      networkFee: String(Number(q.feeUnits) / 1e9),
    };
  }
  async function execute(action: string, extra: Record<string, unknown> = {}) {
    const s = session.current;
    if (!s || inFlight.current) return false;
    const release = acquireNetworkLock();
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    try {
      let signature: string;
      if (action === "send") {
        const q = s.quotes.get(String(extra.spendQuoteId));
        if (
          !q ||
          q.amount !== extra.amount ||
          q.to !== extra.to ||
          extra.asset !== "SOL"
        )
          throw Error("Review the transfer again.");
        setPhase(`Confirming on ${network.label}`);
        if (localTestKey) {
          const testKey = localTestKey,
            base = initialReview(
              wallet?.name || "Preview wallet",
              s.owner.toBase58(),
              network.id,
              { action: "send", asset: "SOL", amount: q.amount, to: q.to }
            );
          const approved = await previewApproval(base, {
            initial: base,
            prepare: async () => {
              const quote = await prepareNativeQuote(
                network.id,
                s.owner.toBase58(),
                q.to,
                q.amount,
                s.connection
              );
              return {
                review: {
                  ...base,
                  feeUnits: quote.feeUnits,
                  networkFeeLamports: quote.feeUnits,
                  expiresAt: quote.expiresAt,
                },
                data: quote,
              };
            },
            cancel: async () => {},
            submit: async (p) => {
              const quote = p.data as NativeQuote,
                tx = validateNativeQuote(quote, network.id, s.owner);
              if (session.current !== s) throw Error("Network changed");
              if (!(await s.connection.isBlockhashValid(quote.blockhash)).value)
                throw Error("Transfer quote expired");
              tx.sign([testKey]);
              const signature = await s.connection.sendRawTransaction(
                tx.serialize()
              );
              const result = await s.connection.confirmTransaction(
                {
                  signature,
                  blockhash: quote.blockhash,
                  lastValidBlockHeight: quote.lastValidBlockHeight,
                },
                "confirmed"
              );
              if (result.value.err) throw Error("Transfer failed");
              return { signature, status: "CONFIRMED" };
            },
          });
          signature = String(approved.signature);
        } else {
          const r = await requestTransaction({
            walletId: wallet?.id,
            networkId: network.id,
            request: {
              action: "send",
              asset: "SOL",
              to: q.to,
              amount: q.amount,
            },
          });
          signature = String(r.signature);
          if (r.status === "EXPIRED")
            throw Error(
              "Transfer blockhash expired. Check Activity, then review a new transfer."
            );
          if (r.status === "UNKNOWN" || r.status === "SUBMITTED") {
            if (session.current === s)
              setNotice({
                kind: "info",
                text: `Confirmation is pending on ${network.label}. Check Activity before starting another transfer.`,
                signature,
              });
            return false;
          }
        }
        s.quotes.delete(q.id);
      } else if (action === "fund" && network.capabilities.faucet) {
        setPhase(`Requesting ${network.label} SOL`);
        if (localTestKey) {
          signature = await s.connection.requestAirdrop(s.owner, 1000000000);
          const r = await s.connection.confirmTransaction(
            signature,
            "confirmed"
          );
          if (r.value.err) throw Error("Faucet request failed");
        } else {
          const r = await vaultRequest<{ signature: string }>("native.faucet", {
            walletId: wallet?.id,
            networkId: network.id,
          });
          signature = String(r.signature);
        }
      } else throw Error("This action is not connected on " + network.label);
      if (session.current !== s) return true;
      setNotice({
        kind: "success",
        text:
          action === "fund"
            ? "Test SOL received."
            : `Sent ${extra.amount} SOL on ${network.label}.`,
        signature,
      });
      await refresh().catch(() => {});
      if (activityView) await refreshActivity().catch(() => {});
      return true;
    } catch (e) {
      if (session.current === s)
        setNotice({
          kind: "error",
          text: e instanceof Error ? e.message : String(e),
        });
      return false;
    } finally {
      release();
      inFlight.current = false;
      setBusy(false);
      setPhase("");
    }
  }
  async function reload() {
    try {
      await refresh();
      if (activityView) await refreshActivity();
      setNotice(null);
    } catch {
      setNotice({
        kind: "error",
        text: `Unable to reach ${network.label}. Retry.`,
      });
    }
  }
  return {
    wallet,
    state,
    activities,
    activityLoading,
    online,
    busy,
    phase,
    notice,
    updated,
    execute,
    reload,
    setNotice,
    prepareSend,
  };
}
