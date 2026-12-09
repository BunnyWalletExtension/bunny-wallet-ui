"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, RefreshCw, Wallet as WalletIcon } from "lucide-react";
import { getWallets } from "@wallet-standard/app";
import { StandardConnect, StandardDisconnect, StandardEvents, type StandardConnectFeature,
  type StandardDisconnectFeature, type StandardEventsFeature } from "@wallet-standard/features";
import { SolanaSignAndSendTransaction, type SolanaSignAndSendTransactionFeature } from "@solana/wallet-standard-features";
import bs58 from "bs58";
import { decimalUsdc, lenders, usdcUnits, type Lender, type LendingAction, type LiveLending as Snapshot } from "../lib/lending";
import { Modal } from "./dialogs";

type Wallet = ReturnType<ReturnType<typeof getWallets>["get"]>[number];
type Account = Wallet["accounts"][number];
type Connected = { wallet: Wallet; account: Account };
type Review = { lender: Lender; action: LendingAction; amount: string | null; address: string };
type Receipt = { signature: string; state: "pending" | "confirmed" | "failed" };
const MAINNET = "solana:mainnet";
const percent = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const providers: Lender[] = ["jupiter", "kamino"];
const shortened = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

async function lendingRequest<T>(query = "", init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/lending${query}`, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The lending service is unavailable.");
  return data as T;
}

export function LiveLending({ choosing, choose, onAddress }: {
  choosing: boolean; choose: (open: boolean) => void; onAddress: (address: string) => void;
}) {
  const [wallets, setWallets] = useState<readonly Wallet[]>([]);
  const [connected, setConnected] = useState<Connected>();
  const session = useRef<Connected>(undefined);
  const busy = useRef(false);
  const [working, setWorking] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [revision, refresh] = useState(0);
  const [lender, setLender] = useState<Lender>("jupiter");
  const [action, setAction] = useState<LendingAction>("deposit");
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState<Review>();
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
    onAddress(address);
  }, [address, onAddress]);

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
      setReview(undefined);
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
      setReview(undefined);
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
    setReview(undefined);
    setError("");
    choose(false);
    try { await (wallet?.features as Partial<StandardDisconnectFeature> | undefined)?.[StandardDisconnect]?.disconnect(); }
    catch { /* The application session is already disconnected. */ }
  }

  const available = snapshot?.wallet === address ? snapshot?.available : undefined;
  const positions = snapshot?.wallet === address ? snapshot?.positions : undefined;
  const redeemAll = lender === "kamino" && action === "withdraw";

  function reviewAction() {
    if (!address || busy.current) return;
    setError("");
    const units = redeemAll ? null : usdcUnits(amount);
    if (!redeemAll && units === null) { setError("Enter a positive USDC amount with up to 6 decimals."); return; }
    if (action === "deposit" && available != null && units !== null &&
      units > (usdcUnits(available) ?? 0n)) { setError("The amount exceeds the USDC available in this wallet."); return; }
    if (lender === "kamino" && action === "deposit" && (units ?? 0n) < 100_000n) {
      setError("Enter at least 0.1 USDC for the Kamino vault."); return;
    }
    const position = positions?.[lender];
    if (action === "withdraw" && position) {
      if (Number(position.stakedShares ?? 0) > 0) { setError("Manage staked shares directly on Kamino."); return; }
      if ((usdcUnits(position.usdc) ?? 0n) < (units ?? 1n)) {
        setError("The wallet-held position is too small for this withdrawal."); return;
      }
    }
    setReview({ lender, action, amount: units === null ? null : decimalUsdc(units), address });
  }

  async function sign(proposal: Review) {
    const current = session.current;
    if (busy.current || !current || current.account.address !== proposal.address) return;
    const perform = async () => {
      const { transaction, version } = await lendingRequest<{ transaction: string; version: "legacy" | 0 }>("", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ lender: proposal.lender, action: proposal.action, amount: proposal.amount, wallet: proposal.address }),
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
      setReview(undefined);
      setAmount("");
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
      setError(problem instanceof Error ? problem.message : "Could not sign the lending transaction.");
    } finally { busy.current = false; setWorking(""); }
  }

  const rates = snapshot?.rates;
  const jupiterRate = rates?.jupiter?.baseRate;
  const kaminoRate = rates?.kamino?.baseRate;
  const higher = jupiterRate !== undefined && kaminoRate !== undefined && jupiterRate !== kaminoRate
    ? (jupiterRate > kaminoRate ? "jupiter" : "kamino") : null;

  return (
    <section className="content-section strategy-section live-lending" id="lending" aria-labelledby="lending-title">
      <div className="section-heading">
        <div><p className="section-label"><span /> SOLANA MAINNET</p><h2 id="lending-title">USDC lending</h2></div>
        <p>Compare live base rates. Supply real USDC to a provider from your Solana wallet or withdraw back to the same wallet.</p>
      </div>
      <div className="vault-balance-grid">
        {providers.map((id) => {
          const rate = rates?.[id];
          return <article className="vault-card" key={id}>
            <div className="vault-card-heading"><h3>{lenders[id].name}</h3>
              <a className="lending-source" href={lenders[id].url} target="_blank" rel="noreferrer" aria-label={`Open ${lenders[id].name}`}><ArrowUpRight size={17} /></a></div>
            <p className="muted">{lenders[id].pool}</p>
            <div className="lending-rate"><strong>{rate ? percent.format(rate.baseRate) : "—"}</strong> <span>{rate ? "Base annual rate" : snapshot || lookupError ? "Rate unavailable" : "Loading rate"}</span></div>
            {rate && <small className="muted">Read at {new Date(rate.observedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small>}
            {higher === id && <small className="lending-higher">Higher displayed base rate</small>}
            {address && <dl className="receipt"><dt>Wallet-held position</dt><dd>{positions?.[id] ? `${positions[id].usdc} USDC` : "—"}</dd>
              {Number(positions?.[id]?.stakedShares ?? 0) > 0 && <><dt>Staked shares</dt><dd>{positions?.[id]?.stakedShares}</dd></>}</dl>}
          </article>;
        })}
      </div>
      <div className="lending-wallet vault-card">
        <div className="vault-card-heading"><h3><WalletIcon size={18} /> {connected ? `${connected.wallet.name} · ${shortened(address)}` : "Solana wallet"}</h3>
          {connected ? <span title={address}>{available != null ? `${available} USDC available` : "USDC balance unavailable"}</span> :
            <button type="button" className="button dark" onClick={() => { setWalletError(""); choose(true); }}>Connect wallet</button>}
        </div>
        {connected && !review && <form className="lending-form" onSubmit={(event) => { event.preventDefault(); reviewAction(); }}>
          <label className="field">Provider<select value={lender} disabled={Boolean(working)} onChange={(event) => { setLender(event.target.value as Lender); setError(""); }}>
            {providers.map((id) => <option key={id} value={id}>{lenders[id].name}</option>)}
          </select></label>
          <label className="field">Action<select value={action} disabled={Boolean(working)} onChange={(event) => { setAction(event.target.value as LendingAction); setError(""); }}>
            <option value="deposit">Supply USDC</option><option value="withdraw">Withdraw USDC</option>
          </select></label>
          {redeemAll ? <p className="muted">Redeem all wallet-held shares.</p> :
            <label className="field">Amount in USDC<input inputMode="decimal" value={amount} disabled={Boolean(working)} onChange={(event) => setAmount(event.target.value)} required /></label>}
          <button className="button dark" disabled={Boolean(working) || receipt?.state === "pending"}>Review transaction</button>
        </form>}
        {review && connected && <div className="vault-preview" aria-label="Review mainnet transaction">
          <dl className="receipt">
            <dt>Network</dt><dd>Solana Mainnet</dd>
            <dt>Wallet</dt><dd title={review.address}>{shortened(review.address)}</dd>
            <dt>Provider</dt><dd>{lenders[review.lender].name}</dd>
            <dt>{review.action === "deposit" ? "Supply" : "Withdraw"}</dt><dd>{review.amount ? `${review.amount} USDC` : "All wallet-held shares"}</dd>
          </dl>
          <p className="muted">Your wallet will display the transaction and SOL network fee for approval.</p>
          <div className="form-actions">
            <button type="button" className="button plain" disabled={Boolean(working)} onClick={() => { setReview(undefined); setError(""); }}>Back</button>
            <button type="button" className="button dark" disabled={Boolean(working)} onClick={() => void sign(review)}>{working || "Sign in wallet"}</button>
          </div>
        </div>}
        {error && <p className="error" role="alert">{error}</p>}
        {receipt && <div className="lending-receipt" role="status">
          <span>{receipt.state === "confirmed" ? "Confirmed on Solana" : receipt.state === "failed" ? "Transaction failed on Solana" : "Submitted · awaiting confirmation"}</span>
          <a href={`https://explorer.solana.com/tx/${receipt.signature}`} target="_blank" rel="noreferrer">View transaction <ArrowUpRight size={14} /></a>
          {receipt.state === "pending" && <button type="button" className="button plain" onClick={() => setReceipt({ ...receipt })}>Check status</button>}
          <button type="button" className="button plain" onClick={() => setReceipt(undefined)}>Dismiss</button>
        </div>}
        <div className="lending-actions">
          <button type="button" className="button plain" onClick={() => refresh((value) => value + 1)}><RefreshCw size={15} /> Refresh lending data</button>
          {connected && <button type="button" className="button plain" disabled={Boolean(working)} onClick={() => void disconnect()}>Disconnect wallet</button>}
        </div>
      </div>
      {choosing && <Modal title="Connect a Solana wallet" close={() => { if (!busy.current) choose(false); }}>
        {wallets.length ? <div className="lending-wallet-list">{wallets.map((wallet, index) => <button
          type="button" className="button outline" key={`${wallet.name}-${index}`} disabled={Boolean(working)}
          onClick={() => void connect(wallet)}>{wallet.name}<ArrowUpRight size={16} /></button>)}</div> :
          <p className="modal-intro">Open this page in a Wallet Standard compatible Solana wallet browser, or enable a compatible wallet extension.</p>}
        {working && <p role="status">{working}</p>}
        {walletError && <p role="alert" className="error">{walletError}</p>}
      </Modal>}
    </section>
  );
}
