"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDownToLine, ArrowUpRight, RefreshCw } from "lucide-react";
import { getWallets } from "@wallet-standard/app";
import { StandardConnect, StandardDisconnect, StandardEvents, type StandardConnectFeature,
  type StandardDisconnectFeature, type StandardEventsFeature } from "@wallet-standard/features";
import { SolanaSignAndSendTransaction, type SolanaSignAndSendTransactionFeature } from "@solana/wallet-standard-features";
import bs58 from "bs58";
import { decimalUsdc, depositLender, lenders, providers, usdcUnits, vaultDeposit, type IdlePlan,
  type Lender, type LiveLending as Snapshot } from "../lib/lending";
import { Modal } from "./dialogs";
import { SmartWalletCard } from "./smart-wallet";
import type { SmartWalletSnapshot } from "../lib/smart-wallet";

type Wallet = ReturnType<ReturnType<typeof getWallets>["get"]>[number];
type Account = Wallet["accounts"][number];
type Connected = { wallet: Wallet; account: Account };
type Review = { lender: Lender; amount: string | null; address: string };
type Receipt = { signature: string; state: "pending" | "confirmed" | "failed" };
const MAINNET = "solana:mainnet";
const percent = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const displayUsdc = (balance: string) => number.format(Number(balance));
class LendingResponseError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function lendingRequest<T>(query = "", init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/lending${query}`, init);
  const data = await response.json();
  if (!response.ok) throw new LendingResponseError(data.error ?? "The lending service is unavailable.", response.status);
  return data as T;
}

// Only remember the wallet adapter name. The wallet must still authorize the account.
const rememberedWallet = "bw.local.wallet";
function rememberWallet(wallet?: Wallet) {
  if (process.env.NEXT_PUBLIC_STUDIO !== "1") return;
  try {
    if (wallet) localStorage.setItem(rememberedWallet, wallet.name);
    else localStorage.removeItem(rememberedWallet);
  } catch { /* Storage is optional. */ }
}

function useLendingController() {
  const [choosing, choose] = useState(false);
  const [wallets, setWallets] = useState<readonly Wallet[]>([]);
  const [connected, setConnected] = useState<Connected>();
  const session = useRef<Connected>(undefined);
  const busy = useRef(false);
  const [working, setWorking] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [revision, refresh] = useState(0);
  const [withdraw, setWithdraw] = useState<Lender>();
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [receipt, setReceipt] = useState<Receipt>();
  const [error, setError] = useState("");
  const [walletError, setWalletError] = useState("");
  const [lookupError, setLookupError] = useState(false);
  const address = connected?.account.address ?? "";

  useEffect(() => {
    const registry = getWallets();
    const update = () => setWallets(registry.get().filter((wallet) => wallet.chains.includes(MAINNET) &&
      StandardConnect in wallet.features && SolanaSignAndSendTransaction in wallet.features));
    const offRegister = registry.on("register", update);
    const offUnregister = registry.on("unregister", update);
    update();
    return () => { offRegister(); offUnregister(); };
  }, []);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_STUDIO !== "1" || connected || choosing || busy.current) return;
    let name: string | null;
    try { name = localStorage.getItem(rememberedWallet); } catch { return; }
    const wallet = wallets.find((item) => item.name === name);
    if (!wallet) return;
    let cancelled = false;
    async function restore(adapter: Wallet) {
      try {
        const { accounts } = await (adapter.features as StandardConnectFeature)[StandardConnect].connect({ silent: true });
        if (cancelled || busy.current || session.current || localStorage.getItem(rememberedWallet) !== adapter.name) return;
        const account = accounts.find((item) => item.chains.includes(MAINNET));
        if (!account) return;
        session.current = { wallet: adapter, account };
        setConnected(session.current);
      } catch { /* Locked or unsupported wallets can still be connected manually. */ }
    }
    void restore(wallet);
    return () => { cancelled = true; };
  }, [wallets, connected, choosing]);

  useEffect(() => {
    const wallet = connected?.wallet;
    if (!wallet || !(StandardEvents in wallet.features)) return;
    return (wallet.features as StandardEventsFeature)[StandardEvents].on("change", ({ accounts }) => {
      if (!accounts || session.current?.wallet !== wallet) return;
      const account = accounts.find((item) => item.chains.includes(MAINNET));
      if (account?.address === session.current.account.address) return;
      const updated = account ? { wallet, account } : undefined;
      if (!account) rememberWallet();
      session.current = updated;
      setConnected(updated);
      setWithdraw(undefined);
      setError("");
    });
  }, [connected?.wallet]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await lendingRequest<Snapshot>(address ? `?wallet=${encodeURIComponent(address)}` : "", { signal: controller.signal });
        if (!controller.signal.aborted) { setSnapshot(data); setLookupError(false); }
      } catch {
        if (!controller.signal.aborted) { setSnapshot(undefined); setLookupError(true); }
      }
    }
    void load();
    const interval = window.setInterval(load, 60_000);
    return () => { controller.abort(); window.clearInterval(interval); };
  }, [address, revision]);

  useEffect(() => {
    if (!receipt || receipt.state !== "pending") return;
    const controller = new AbortController();
    async function check() {
      try {
        const { state } = await lendingRequest<{ state: Receipt["state"] }>(`?signature=${receipt?.signature}`, { signal: controller.signal });
        if (!controller.signal.aborted && state !== "pending") {
          setReceipt((current) => current ? { ...current, state } : current);
          refresh((value) => value + 1);
        }
      } catch { /* The receipt stays pending while the RPC is unavailable. */ }
    }
    void check();
    const interval = window.setInterval(check, 3500);
    const stop = window.setTimeout(() => window.clearInterval(interval), 45_000);
    return () => { controller.abort(); window.clearInterval(interval); window.clearTimeout(stop); };
  }, [receipt]);

  async function connect(wallet: Wallet) {
    if (busy.current) return;
    busy.current = true;
    setWorking(`Connecting to ${wallet.name}…`);
    setWalletError("");
    try {
      const { accounts } = await (wallet.features as StandardConnectFeature)[StandardConnect].connect();
      const account = accounts.find((item) => item.chains.includes(MAINNET));
      if (!account) throw new Error("This wallet did not return an account for Solana Mainnet.");
      const updated = { wallet, account };
      rememberWallet(wallet);
      session.current = updated;
      setConnected(updated);
      setWithdraw(undefined);
      setError("");
      choose(false);
    } catch (problem) {
      setWalletError(problem instanceof Error ? problem.message : "Could not connect this wallet.");
    } finally { busy.current = false; setWorking(""); }
  }

  async function disconnect() {
    const wallet = session.current?.wallet;
    rememberWallet();
    session.current = undefined;
    setConnected(undefined);
    setWithdraw(undefined);
    setError("");
    choose(false);
    try { await (wallet?.features as Partial<StandardDisconnectFeature> | undefined)?.[StandardDisconnect]?.disconnect(); }
    catch { /* The application session is already disconnected. */ }
  }

  const available = snapshot?.wallet === address ? snapshot?.available : undefined;
  const positions = snapshot?.wallet === address ? snapshot?.positions : undefined;
  const features = connected?.wallet.features as Partial<SolanaSignAndSendTransactionFeature> | undefined;
  const versions = features?.[SolanaSignAndSendTransaction]?.supportedTransactionVersions ?? [];
  const supportsKamino = versions.includes(lenders[depositLender].version);
  const venues = supportsKamino ? [depositLender] : [];
  const pending = receipt?.state === "pending";

  function submitWithdrawal(lender: Lender) {
    setError("");
    const redeemAll = lender === "kamino";
    const units = redeemAll ? null : usdcUnits(withdrawAmount);
    if (!redeemAll && units === null) { setError("Enter a positive USDC amount with up to 6 decimals."); return; }
    const position = positions?.[lender];
    if (Number(position?.stakedShares ?? 0) > 0) { setError("Manage staked shares directly on Kamino."); return; }
    if (!position || (usdcUnits(position.usdc) ?? 0n) < (units ?? 1n)) {
      setError("The wallet-held position is too small for this withdrawal."); return;
    }
    void sign({ lender, amount: units === null ? null : decimalUsdc(units), address }, "withdraw");
  }

  async function sign(proposal: Review, action: "withdraw" | "lend-idle", idle?: Extract<IdlePlan, { state: "ready" }>) {
    const current = session.current;
    if (busy.current || pending || !current || current.account.address !== proposal.address) return;
    const perform = async () => {
      const { transaction, version } = await lendingRequest<{ transaction: string; version: "legacy" | 0 }>("", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ lender: proposal.lender, action, amount: proposal.amount, wallet: proposal.address,
          ...(idle && { reserve: idle.reserve, venues }) }),
      });
      if (session.current !== current) throw new Error("Your connected wallet changed. Review the transaction again.");
      const signer = (current.wallet.features as SolanaSignAndSendTransactionFeature)[SolanaSignAndSendTransaction];
      if (!signer?.supportedTransactionVersions.includes(version)) throw new Error("This wallet cannot sign the transaction version returned by the protocol.");
      setWorking(`Approve in ${current.wallet.name}…`);
      const [output] = await signer.signAndSendTransaction({
        account: current.account, chain: MAINNET, transaction: Uint8Array.from(atob(transaction), (character) => character.charCodeAt(0)),
        options: { preflightCommitment: "confirmed", skipPreflight: false },
      });
      setReceipt({ signature: bs58.encode(output.signature), state: "pending" });
      setWithdraw(undefined);
      setWithdrawAmount("");
    };
    busy.current = true;
    setError("");
    setWorking("Preparing and simulating…");
    try {
      if (navigator.locks) {
        await navigator.locks.request(`bunnywallet.lending.${proposal.address}`, { ifAvailable: true }, (lock) => {
          if (!lock) throw new Error("Another tab is preparing a lending transaction for this wallet.");
          return perform();
        });
      } else await perform();
    } catch (problem) {
      if (problem instanceof LendingResponseError && problem.status === 409) refresh((value) => value + 1);
      setError(problem instanceof Error ? problem.message : "Could not sign the lending transaction.");
    } finally { busy.current = false; setWorking(""); }
  }

  async function signSmart(payload: object, endpoint: "/api/smart-wallet" | "/api/bunny-vault" | "/api/social" = "/api/smart-wallet") {
    const current = session.current;
    const chain = "solana:devnet";
    if ("expectedOwner" in payload && payload.expectedOwner!==current?.account.address) throw new Error("Wallet changed.");
    if (!current?.account.chains.includes(chain)) throw new Error("Enable Solana Devnet in your connected wallet.");
    if (busy.current) throw new Error("Finish the current wallet request first.");
    busy.current = true;
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, wallet: current.account.address }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (session.current !== current) throw new Error("Your connected wallet changed.");
      const signer = (current.wallet.features as SolanaSignAndSendTransactionFeature)[SolanaSignAndSendTransaction];
      if (!signer?.supportedTransactionVersions.includes("legacy")) throw new Error("This wallet cannot sign the Devnet transaction.");
      const [output] = await signer.signAndSendTransaction({ account: current.account, chain,
        transaction: Uint8Array.from(atob(data.transaction), (character) => character.charCodeAt(0)),
        options: { preflightCommitment: "confirmed", skipPreflight: false },
      });
      return bs58.encode(output.signature);
    } finally { busy.current = false; }
  }

  const rates = snapshot?.rates;
  function openWallet() {
    setWalletError("");
    choose(true);
  }

  function closeWallet() {
    if (!busy.current) choose(false);
  }

  function openWithdrawal(lender: Lender) {
    setWithdraw(lender);
    setWithdrawAmount("");
    setError("");
  }

  return {
    address, connected, openWallet, closeWallet, connect, disconnect, choosing, wallets, walletError,
    available, positions, rates, working, pending, error, receipt, lookupError, supportsKamino,
    withdraw, setWithdraw, withdrawAmount, setWithdrawAmount, openWithdrawal, submitWithdrawal, signSmart,
    refreshRates: () => refresh((previous) => previous + 1),
    depositQuote: (amount: string) => vaultDeposit(snapshot?.wallet === address ? snapshot : undefined, amount),
    submitDeposit: (review: Extract<IdlePlan, { state: "ready" }>) => {
      const { plan } = vaultDeposit(snapshot?.wallet === address ? snapshot : undefined, review.amount);
      if (!supportsKamino || !plan || plan.reserve !== review.reserve || plan.baseRate !== review.baseRate) {
        setError("Balance or rate changed. Review the deposit again.");
        refresh(value => value + 1);
        return;
      }
      void sign({ lender: plan.lender, amount: plan.amount, address }, "lend-idle", plan);
    },
    retryReceipt: () => receipt && setReceipt({ ...receipt }),
    dismissReceipt: () => setReceipt(undefined),
  };
}

const LendingContext = createContext<ReturnType<typeof useLendingController> | null>(null);

export function useLending() {
  const current = useContext(LendingContext);
  if (!current) throw new Error("The lending provider is missing.");
  return current;
}

export function LendingProvider({ children }: { children: ReactNode }) {
  const lending = useLendingController();
  const { choosing, closeWallet, wallets, working, connect, walletError } = lending;
  return <LendingContext.Provider value={lending}>
    {children}
    {choosing && lending.address ? <Modal title="Wallet" close={closeWallet}>
      <p className="modal-intro" style={{overflowWrap:"anywhere"}}>{lending.address}</p>
      <button type="button" className="button outline" disabled={!!working} onClick={()=>void lending.disconnect()}>Disconnect wallet</button>
    </Modal> : choosing && <Modal title="Connect a Solana wallet" close={closeWallet}>
      {wallets.length ? <div className="lending-wallet-list">{wallets.map((wallet, index) => <button
        type="button" className="button outline" key={`${wallet.name}-${index}`} disabled={Boolean(working)}
        onClick={() => void connect(wallet)}>{wallet.name}<ArrowUpRight size={16} /></button>)}</div> :
        <p className="modal-intro">Enable a Wallet Standard compatible Solana wallet in your browser.</p>}
      {working && <p role="status">{working}</p>}
      {walletError && <p role="alert" className="error">{walletError}</p>}
    </Modal>}
  </LendingContext.Provider>;
}

export { displayUsdc, percent };

export function KaminoRateCard() {
  const { positions, rates, refreshRates, lookupError } = useLending();
  const rate = rates?.kamino;
  const position = positions?.kamino;
  return <article className="vault-card rates-card kamino-rate-card">
    <div className="vault-card-heading">
      <div><h2>Kamino Earn</h2><p className="muted">{lenders.kamino.pool} · Mainnet</p></div>
      <button type="button" className="icon-button" aria-label="Refresh Kamino rate"
        onClick={refreshRates}><RefreshCw size={16} aria-hidden="true" /></button>
    </div>
    <dl className="kamino-rate-metrics">
      <div><dt>Annualized rate</dt><dd>{rate ? percent.format(rate.baseRate) : "—"}</dd></div>
      <div><dt>Your Kamino balance</dt><dd>{position ? `${displayUsdc(position.usdc)} USDC` : "—"}</dd></div>
    </dl>
    {lookupError && <p className="muted" role="status">Kamino data is temporarily unavailable.</p>}
  </article>;
}

export function SmartWalletPanel({ onSmartWallet }: {
  onSmartWallet: (snapshot: SmartWalletSnapshot | undefined) => void;
}) {
  const { address, openWallet, signSmart } = useLending();
  return <section className="wallet-panel" id="lending" aria-labelledby="smart-wallet-title">
    <SmartWalletCard key={address} owner={address} connect={openWallet} sign={signSmart} onSnapshot={onSmartWallet} />
  </section>;
}

export function LendingPositions() {
  const { positions, connected, working, pending, withdraw, setWithdraw,
    withdrawAmount, setWithdrawAmount, submitWithdrawal, openWithdrawal, disconnect } = useLending();
  return <article className="vault-card lending-portfolio" aria-labelledby="lending-positions-title">
    <div className="vault-card-heading"><h2 id="lending-positions-title">Your positions</h2>
      {connected && <button type="button" className="button plain disconnect-action" disabled={Boolean(working)}
        onClick={() => void disconnect()}>Disconnect wallet</button>}
    </div>
    {!connected ? <p className="muted">Connect to see your deposits and withdrawals.</p> : providers.filter((id) => id === depositLender || Number(positions?.[id]?.usdc ?? 0) > 0).map((id) => {
      const position = positions?.[id];
      const canWithdraw = Number(position?.usdc ?? 0) > 0 && Number(position?.stakedShares ?? 0) === 0;
      return <div className="position-route" key={id}>
        <div><strong>{lenders[id].name}</strong><small>{id === "jupiter" ? "Existing position · withdrawal only" : lenders[id].pool}</small></div>
        <span>{position ? `${displayUsdc(position.usdc)} USDC` : "—"}</span>
        {canWithdraw && <button type="button" className="button outline" disabled={Boolean(working) || pending}
          aria-label={`Withdraw from ${lenders[id].name}`} onClick={() => openWithdrawal(id)}>
          <ArrowDownToLine size={15} aria-hidden="true" /> Withdraw
        </button>}
      </div>;
    })}
    {Number(positions?.kamino?.stakedShares ?? 0) > 0 && <a href={lenders.kamino.url} target="_blank" rel="noreferrer">
      Manage staked shares on Kamino ↗</a>}
    {connected && withdraw && <form className="withdraw-form" onSubmit={(event) => { event.preventDefault(); submitWithdrawal(withdraw); }}>
      {withdraw === "jupiter" ? <label className="field">USDC to withdraw
        <input autoComplete="off" inputMode="decimal" value={withdrawAmount} disabled={Boolean(working)}
          onChange={(event) => setWithdrawAmount(event.target.value)} required />
      </label> : <span>Redeem all wallet-held Kamino shares</span>}
      <button type="button" className="button plain" disabled={Boolean(working)} onClick={() => setWithdraw(undefined)}>Cancel</button>
      <button className="button dark" disabled={Boolean(working) || pending}>{working || "Sign withdrawal"}</button>
    </form>}
  </article>;
}

export function LendingFeedback() {
  const { error, receipt, pending, retryReceipt, dismissReceipt } = useLending();
  return <>
    {error && <p className="error" role="alert">{error}</p>}
    {receipt && <div className="lending-receipt" role="status">
      <span>{receipt.state === "confirmed" ? "Confirmed on Solana" : receipt.state === "failed" ? "Transaction failed on Solana" : "Awaiting confirmation"}</span>
      <a href={`https://explorer.solana.com/tx/${receipt.signature}`} target="_blank" rel="noreferrer">View transaction <ArrowUpRight size={14} aria-hidden="true" /></a>
      {pending ? <button type="button" className="button plain" onClick={retryReceipt}>Check status</button> :
        <button type="button" className="button plain" onClick={dismissReceipt}>Dismiss</button>}
    </div>}
  </>;
}
