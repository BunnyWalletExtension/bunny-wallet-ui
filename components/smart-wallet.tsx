"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Copy, Wallet } from "lucide-react";
import type { SmartAction, SmartWalletSnapshot } from "../lib/smart-wallet";

type Status = { signature: string; state: "pending" | "confirmed" | "failed" };

export function SmartWalletCard({ owner, connect, sign, onSnapshot }: {
  owner: string; connect: () => void; sign: (payload: { action: SmartAction; amount?: string; setupFee?: string }) => Promise<string>;
  onSnapshot: (snapshot: SmartWalletSnapshot | undefined) => void;
}) {
  const [snapshot, setSnapshot] = useState<SmartWalletSnapshot>();
  const [action, setAction] = useState<"fund" | "withdraw">("fund");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Status>();
  const [revision, refresh] = useState(0);
  const [copied, setCopied] = useState(false);
  const current = snapshot?.owner === owner ? snapshot : undefined;

  useEffect(() => {
    onSnapshot(current);
  }, [current, onSnapshot]);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    fetch(`/api/smart-wallet?wallet=${owner}`, { signal: controller.signal }).then(async (response) => {
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (response.ok) setSnapshot(data);
      else { setSnapshot(undefined); setError(data.error); }
    }).catch(() => { if (!controller.signal.aborted) { setSnapshot(undefined); setError("Smart Wallet is unavailable."); } });
    return () => controller.abort();
  }, [owner, revision]);

  useEffect(() => {
    if (!receipt || receipt.state !== "pending") return;
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch(`/api/smart-wallet?signature=${receipt?.signature}`, { signal: controller.signal });
        const data = await response.json() as { state?: Status["state"] };
        if (!controller.signal.aborted && response.ok && data.state && data.state !== "pending") {
          setReceipt((active) => active && data.state ? { ...active, state: data.state } : active);
          refresh((previous) => previous + 1);
        }
      } catch { /* Keep the current receipt when the RPC is temporarily unavailable. */ }
    }
    void check();
    const interval = window.setInterval(check, 4000);
    return () => { controller.abort(); window.clearInterval(interval); };
  }, [receipt]);

  async function submit(selected: SmartAction) {
    if (busy || !current || receipt?.state === "pending") return;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const signature = await sign({
        action: selected, ...(selected === "create" ? { setupFee: current.setupFee } : { amount: amount.trim() }),
      });
      setReceipt({ signature, state: "pending" });
      setAmount("");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Smart Wallet transaction failed.");
    } finally { setBusy(false); }
  }

  return <article className="vault-card wallet-overview smart-wallet">
    <div className="vault-card-heading">
      <h2 id="smart-wallet-title"><Wallet size={19} /> Smart Wallet</h2>
      <span className="network-pill devnet"><i /> Solana Devnet</span>
    </div>
    <div className="wallet-balance"><strong>{current?.initialized ? current.usdc : "—"}</strong><small>USDC</small></div>
    {!owner ? <>
      <p className="muted">Connect to access your Smart Wallet.</p>
      <button type="button" className="button dark earn-action" onClick={connect}>Connect Phantom <ArrowRight size={17} /></button>
    </> : current?.initialized ? <>
      <div className="wallet-identity">
        <span title={current.address}>{current.address.slice(0, 7)}…{current.address.slice(-4)}</span>
        <button type="button" className="button plain address-action" aria-label="Copy Smart Wallet address" onClick={async () => {
          try { await navigator.clipboard.writeText(current.address); setCopied(true); }
          catch { setError("Could not copy the Smart Wallet address."); }
        }}><Copy size={15} /> {copied ? "Copied" : "Copy"}</button>
      </div>
      <form className="smart-funding" onSubmit={(event) => { event.preventDefault(); void submit(action); }}>
        <label className="field">Action<select value={action} disabled={busy} onChange={(event) => setAction(event.target.value as typeof action)}>
          <option value="fund">Fund</option><option value="withdraw">Withdraw</option>
        </select></label>
        <label className="field">Devnet USDC<input inputMode="decimal" required value={amount} disabled={busy}
          onChange={(event) => setAmount(event.target.value)} /></label>
        <button className="button dark" disabled={busy || receipt?.state === "pending"}>
          {busy ? "Preparing…" : "Sign"} <ArrowDownToLine size={15} />
        </button>
      </form>
      <small className="muted">External wallet · {current.fundingUsdc} Devnet USDC</small>
    </> : current ? <>
      <p className="muted">Setup fee · {current.setupFee} USDC + SOL network fees</p>
      <button type="button" className="button dark earn-action" disabled={busy || receipt?.state === "pending"}
        onClick={() => void submit("create")}>{busy ? "Preparing…" : "Create Smart Wallet"} <ArrowRight size={17} /></button>
    </> : <p className="muted" role="status">{error ? "Sync unavailable" : "Reading Smart Wallet…"}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {receipt && <div className="lending-receipt" role="status">
      <span>{receipt.state === "confirmed" ? "Confirmed on Devnet" : receipt.state === "failed" ? "Devnet transaction failed" : "Awaiting Devnet confirmation"}</span>
      <a href={`https://explorer.solana.com/tx/${receipt.signature}?cluster=devnet`} target="_blank" rel="noreferrer">View <ArrowUpRight size={14} /></a>
    </div>}
  </article>;
}
