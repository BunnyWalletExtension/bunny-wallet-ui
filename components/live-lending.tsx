"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Coins, Copy, RefreshCw, Wallet as WalletIcon } from "lucide-react";
import { getWallets } from "@wallet-standard/app";
import { StandardConnect, StandardDisconnect, StandardEvents, type StandardConnectFeature,
  type StandardDisconnectFeature, type StandardEventsFeature } from "@wallet-standard/features";
import { SolanaSignAndSendTransaction, type SolanaSignAndSendTransactionFeature } from "@solana/wallet-standard-features";
import bs58 from "bs58";
import { decimalUsdc, lenders, planIdleLending, providers, reserveUnits, usdcUnits, type IdlePlan,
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
const shortened = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const reserveKey = (address: string) => `bunnywallet.idle-reserve.${address}`;
const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const displayUsdc = (balance: string) => number.format(Number(balance));
const idleMessages = {
  invalidReserve: "Enter a valid USDC reserve.",
  balanceUnavailable: "Reading wallet balance…",
  noIdle: "No USDC above your wallet reserve.",
  noRoute: "No eligible lending quote. Refresh to retry.",
};

class LendingResponseError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function lendingRequest<T>(query = "", init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/lending${query}`, init);
  const data = await response.json();
  if (!response.ok) throw new LendingResponseError(data.error ?? "The lending service is unavailable.", response.status);
  return data as T;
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
  const [reserve, setReserve] = useState<{ owner: string; value: string }>();
  const [showReserve, setShowReserve] = useState(false);
  const [withdraw, setWithdraw] = useState<Lender>();
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [receipt, setReceipt] = useState<Receipt>();
  const [error, setError] = useState("");
  const [walletError, setWalletError] = useState("");
  const [lookupError, setLookupError] = useState(false);
  const [copied, setCopied] = useState(false);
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
    setShowReserve(false);
    setCopied(false);
    if (!address) return;
    let value = "0";
    try { value = localStorage.getItem(reserveKey(address)) ?? "0"; }
    catch { /* The reserve still works for this session when storage is unavailable. */ }
    setReserve({ owner: address, value: reserveUnits(value) === null ? "0" : value });
  }, [address]);

  useEffect(() => {
    const wallet = connected?.wallet;
    if (!wallet || !(StandardEvents in wallet.features)) return;
    return (wallet.features as StandardEventsFeature)[StandardEvents].on("change", ({ accounts }) => {
      if (!accounts || session.current?.wallet !== wallet) return;
      const account = accounts.find((item) => item.chains.includes(MAINNET));
      if (account?.address === session.current.account.address) return;
      const updated = account ? { wallet, account } : undefined;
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
  const venues = providers.filter((id) => versions.includes(lenders[id].version));
  const walletReserve = reserve?.owner === address ? reserve.value : null;
  const plan = walletReserve !== null && snapshot?.wallet === address ? planIdleLending(snapshot, walletReserve, venues) : undefined;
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

  async function signSmart(payload: object) {
    const current = session.current;
    const chain = "solana:devnet";
    if (!current?.account.chains.includes(chain)) throw new Error("Enable Solana Devnet in your connected wallet.");
    if (busy.current) throw new Error("Finish the current wallet request first.");
    busy.current = true;
    try {
      const response = await fetch("/api/smart-wallet", { method: "POST", headers: { "content-type": "application/json" },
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
  const active = plan?.state === "ready" ? plan : null;
  const supply = positions?.jupiter && positions.kamino ? Number(positions.jupiter.usdc) + Number(positions.kamino.usdc) : null;

  function openWallet() {
    setWalletError("");
    choose(true);
  }

  function closeWallet() {
    if (!busy.current) choose(false);
  }

  function changeReserve(value: string) {
    setReserve({ owner: address, value });
    if (reserveUnits(value) !== null) {
      try { localStorage.setItem(reserveKey(address), value); }
      catch { /* Use the reserve for this session. */ }
    }
  }

  async function copyAddress() {
    try { await navigator.clipboard.writeText(address); setCopied(true); }
    catch { setError("Could not copy the wallet address."); }
  }

  function openWithdrawal(lender: Lender) {
    setWithdraw(lender);
    setWithdrawAmount("");
    setError("");
  }

  return {
    address, connected, openWallet, closeWallet, connect, disconnect, choosing, wallets, walletError,
    available, active, positions, rates, supply, working, pending, error, receipt, lookupError, plan,
    walletReserve, showReserve, setShowReserve, changeReserve, copied, copyAddress,
    withdraw, setWithdraw, withdrawAmount, setWithdrawAmount, openWithdrawal, submitWithdrawal, signSmart,
    refreshRates: () => refresh((previous) => previous + 1),
    lendIdle: () => active && void sign({ lender: active.lender, amount: active.amount, address }, "lend-idle", active),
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
    {choosing && <Modal title="Connect a Solana wallet" close={closeWallet}>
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

export function LendingRates({ dashboard = false }: { dashboard?: boolean }) {
  const { rates, supply, refreshRates, lookupError } = useLending();
  const scale = Math.max(.04, rates?.jupiter?.baseRate ?? 0, rates?.kamino?.baseRate ?? 0);
  const ordered = [...providers].sort((first, second) => (rates?.[second]?.baseRate ?? -1) - (rates?.[first]?.baseRate ?? -1));
  return <article className="vault-card rates-card">
    <div className="vault-card-heading">
      <h2>{dashboard ? "Lending rates" : "Supply markets"}</h2>
      <button type="button" className="icon-button" title="Refresh lending data" aria-label="Refresh lending data"
        onClick={refreshRates}><RefreshCw size={16} aria-hidden="true" /></button>
    </div>
    <p className="muted">Current base rates · annualized</p>
    <div className="rate-chart" aria-label="Current annualized lending rates">
      {ordered.map((id) => {
        const rate = rates?.[id];
        return <div className="rate-series" key={id}>
          <div className="rate-heading">
            <a href={lenders[id].url} target="_blank" rel="noreferrer">{lenders[id].name} <ArrowUpRight size={13} aria-hidden="true" /></a>
            <strong>{rate ? percent.format(rate.baseRate) : "—"}</strong>
          </div>
          {!dashboard && <small className="muted">{lenders[id].pool}</small>}
          <div className="rate-track" aria-hidden="true"><span data-lender={id}
            style={{ width: rate ? `${rate.baseRate / scale * 100}%` : "0%" }} /></div>
        </div>;
      })}
      <div className="rate-axis" aria-hidden="true"><span>0%</span><span>{percent.format(scale / 2)}</span><span>{percent.format(scale)}</span></div>
    </div>
    {lookupError && <p className="muted" role="status">Rates are temporarily unavailable.</p>}
    {dashboard && <div className="lending-total">
      <span>External wallet lent</span><strong>{supply === null ? "—" : `${displayUsdc(String(supply))} USDC`}</strong>
    </div>}
    {dashboard && <Link className="button outline lending-overview-link" href="/lending">Open lending <ArrowUpRight size={15} aria-hidden="true" /></Link>}
  </article>;
}

export function LiveLending({ onSmartWallet }: {
  onSmartWallet: (snapshot: SmartWalletSnapshot | undefined) => void;
}) {
  const { address, openWallet, signSmart } = useLending();
  return <section className="content-section strategy-section live-lending" id="lending" aria-labelledby="smart-wallet-title">
    <div className="lending-grid">
      <SmartWalletCard key={address} owner={address} connect={openWallet} sign={signSmart} onSnapshot={onSmartWallet} />
      <LendingRates dashboard />
    </div>
  </section>;
}

export function LendingActions() {
  const { connected, address, available, active, walletReserve, showReserve, setShowReserve,
    changeReserve, copyAddress, copied, working, pending, openWallet, lookupError, plan, lendIdle } = useLending();
  return <article className="vault-card wallet-overview lending-action-card">
    <div className="vault-card-heading">
      <h2 id="lend-action-title"><WalletIcon size={19} aria-hidden="true" /> Auto lending</h2>
      <span className="network-pill"><i /> Mainnet</span>
    </div>
    <div className="wallet-balance">
      <strong>{available == null ? "—" : displayUsdc(available)}</strong><small>USDC available</small>
    </div>
    {connected ? <>
      <div className="wallet-identity">
        <span title={address}>{connected.wallet.name} · {shortened(address)}</span>
        <button type="button" className="button plain address-action" aria-label="Copy wallet address"
          onClick={() => void copyAddress()}><Copy size={15} aria-hidden="true" /> {copied ? "Copied" : "Copy"}</button>
      </div>
      <div className="auto-lending-plan">
        <div className="route-line">
          <span><Coins size={15} aria-hidden="true" /> Auto route</span>
          <strong>{active ? `${displayUsdc(active.amount)} USDC → ${lenders[active.lender].name}` : "—"}</strong>
        </div>
        <div className="route-line">
          <span>Keep in wallet</span>
          <button type="button" className="button plain reserve-action" aria-expanded={showReserve}
            aria-controls={showReserve ? "wallet-reserve-control" : undefined} onClick={() => setShowReserve(!showReserve)}>
            {walletReserve === null ? "—" : `${walletReserve || "0"} USDC`} <small>Edit</small>
          </button>
        </div>
        {showReserve && <label className="field" id="wallet-reserve-control">Wallet reserve in USDC
          <input inputMode="decimal" disabled={Boolean(working)} value={walletReserve ?? "0"}
            onChange={(event) => changeReserve(event.target.value)} />
        </label>}
      </div>
      {active ? <button type="button" className="button dark earn-action" disabled={Boolean(working) || pending} onClick={lendIdle}>
        {working || "Lend idle USDC"} <ArrowRight size={17} aria-hidden="true" />
      </button> : <p className="muted" role="status">{lookupError || plan?.state === "balanceUnavailable" ? "Wallet balance unavailable." :
        plan && plan.state !== "ready" ? idleMessages[plan.state] : "Reading wallet balance…"}</p>}
    </> : <>
      <p className="muted">Connect your Mainnet wallet to enable automatic routing.</p>
      <button type="button" className="button dark earn-action" onClick={openWallet}>Connect wallet <ArrowRight size={17} aria-hidden="true" /></button>
    </>}
    <p className="muted funding-source">Source · External wallet</p>
  </article>;
}

export function LendingPositions() {
  const { positions, connected, working, pending, withdraw, setWithdraw,
    withdrawAmount, setWithdrawAmount, submitWithdrawal, openWithdrawal, disconnect } = useLending();
  return <article className="vault-card lending-portfolio" aria-labelledby="lending-positions-title">
    <div className="vault-card-heading"><h2 id="lending-positions-title">Your positions</h2>
      {connected && <button type="button" className="button plain disconnect-action" disabled={Boolean(working)}
        onClick={() => void disconnect()}>Disconnect wallet</button>}
    </div>
    {!connected ? <p className="muted">Connect to see your deposits and withdrawals.</p> : providers.map((id) => {
      const position = positions?.[id];
      const canWithdraw = Number(position?.usdc ?? 0) > 0 && Number(position?.stakedShares ?? 0) === 0;
      return <div className="position-route" key={id}>
        <div><strong>{lenders[id].name}</strong><small>{lenders[id].pool}</small></div>
        <span>{position ? `${displayUsdc(position.usdc)} USDC` : "—"}</span>
        {canWithdraw && <button type="button" className="button outline" disabled={Boolean(working) || pending}
          aria-label={`Withdraw from ${lenders[id].name}`} onClick={() => openWithdrawal(id)}>
          <ArrowDownToLine size={15} aria-hidden="true" /> Withdraw
        </button>}
      </div>;
    })}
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
