"use client";
import { positionsChanged } from "../lib/position-events";
import { NetworkPicker } from "./network-picker";

import { useEffect, useState } from "react";
import { CircleDollarSign, RefreshCw } from "lucide-react";
import type { Hold } from "../lib/demo-deposit";
import type { BunnyPool } from "../lib/bunny-pool";
import { decimalUsdc, reserveUnits, usdcUnits } from "../lib/lending";
import { displayUsdc, useLending } from "./live-lending";
import { VaultAprChart } from "./vault-apr-chart";

export function LendingVault({testEnabled}:{testEnabled:boolean}) {
  const { address } = useLending();
  const [asset,setAsset] = useState(testEnabled?"tUSD":"USDC");
  useEffect(()=>{if(testEnabled && new URLSearchParams(window.location.search).get("asset")==="USDC")setAsset("USDC")},[testEnabled]);
  return <PoolView key={address+asset} asset={asset} select={testEnabled?setAsset:undefined}/>;
}

export function PoolView({asset,select,transfer}:{transfer?:"deposit"|"withdraw";asset:string;select?:(a:string)=>void}) {
  const { address, openWallet, signSmart } = useLending();
  const [holds,setHolds]=useState<Hold[]>([]);
  const [holdError,setHoldError]=useState(false);
  const [pool, setPool] = useState<BunnyPool>();
  const [revision, refresh] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [action, setAction] = useState<"deposit" | "withdraw">(transfer??"deposit");
  const [input, setInput] = useState("");
  const [review, setReview] = useState<string>();
  const [working, setWorking] = useState(false);
  const [signature, setSignature] = useState("");
  const [receipt,setReceipt]=useState("");
  const busy = working || !!signature;
  const limit = reserveUnits((action === "deposit" ? pool?.balance : pool?.withdrawable) ?? "0") ?? 0n;
  const amount = usdcUnits(input);
  const valid = !!pool && !!amount && amount <= limit;
  const label = action === "deposit" ? "Deposit" : "Withdraw";

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const r = await fetch("/api/bunny-vault?asset=" + asset + (address ? "&wallet=" + address : ""), {signal:controller.signal});
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        if (data.owner !== address) throw new Error("Wallet changed.");
        if (!controller.signal.aborted) { setPool(data); setError(""); }
      } catch (e) {
        if (!controller.signal.aborted) {
          setPool(undefined);
          setError(e instanceof Error ? e.message : "Pool unavailable.");
        }
      }
    }
    void load();
    const timer = setInterval(load, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [address, revision, asset]);

  useEffect(() => {
    if (!signature) return;
    let stopped = false;
    async function check() {
      try {
        const response = await fetch("/api/smart-wallet?signature=" + signature);
        const { state } = await response.json();
        if (stopped || !["confirmed","failed"].includes(state)) return;
        stopped=true;
        clearInterval(timer);
        setSignature("");
        setReceipt(signature);
        if(state==="confirmed")positionsChanged();
        setStatus(state === "confirmed" ? "Confirmed on Devnet." : "Transaction failed.");
        refresh(n => n + 1);
      } catch { /* Retry the same signature without submitting again. */ }
    }
    void check();
    const timer = setInterval(check, 3500);
    return () => { stopped = true; clearInterval(timer); };
  }, [signature]);

  useEffect(()=>{
    if(process.env.NEXT_PUBLIC_HOSTED_PREVIEW==="1" || !address || asset!=="USDC")return;
    let stale=false;
    async function load(){
      try {
        const response=await fetch("/api/bunny-vault?view=holds&wallet="+address,{cache:"no-store"});
        if(!response.ok)throw Error();
        const rows=await response.json();
        if(!stale){setHolds(rows);setHoldError(false)}
      } catch {if(!stale)setHoldError(true)}
    }
    void load();
    const timer=setInterval(load,20000);
    return ()=>{stale=true;clearInterval(timer)};
  },[address,asset,revision]);

  async function release(id:string){
    if(busy)return;
    setWorking(true);
    setStatus("Checking reservation…");
    try{
      const sig=await signSmart({action:"release",id,asset,expectedOwner:address},"/api/bunny-vault");
      setSignature(sig);
      setStatus("Returning USDC to your Vault…");
    }catch(e){setStatus(e instanceof Error?e.message:"Return cancelled.")}
    finally{setWorking(false)}
  }

  async function confirm() {
    if (busy || !pool || !valid || !amount || review !== pool.pool) return;
    setWorking(true);
    setReceipt("");
    setStatus("Check the transaction in your Devnet wallet.");
    try {
      const sig = await signSmart({ action, asset,expectedOwner:address, amount: decimalUsdc(amount), pool: review }, "/api/bunny-vault");
      setSignature(sig);
      setStatus("Waiting for Devnet confirmation…");
      setInput("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Transaction cancelled.");
    } finally {
      setWorking(false);
      setReview(undefined);
    }
  }

  const fundingPanel=<section className="vault-card vault-deposit">
        {!transfer && <div className="vault-portions">
          {(["deposit","withdraw"] as const).map(mode => <button key={mode} disabled={busy} aria-pressed={mode === action}
            onClick={() => { setReview(undefined); setInput(""); setAction(mode); setStatus(""); }}>
            {mode === "deposit" ? "Deposit" : "Withdraw"}</button>)}
        </div>}
        <div className="vault-available">Vault balance <strong>{pool && address ? displayUsdc(pool.claim) : "—"} {asset}</strong></div>
        {!transfer && asset==="tUSD" && address && pool && <dl className="vault-facts">
          <div><dt>Supplied</dt><dd>{pool.supplied} tUSD</dd></div>
          <div><dt>Shares</dt><dd>{pool.shares}</dd></div>
          <div><dt>Withdrawable</dt><dd>{pool.withdrawable} tUSD</dd></div>
          {Number(pool.idle)>0 && <div><dt>Idle in PDA · excluded from margin</dt><dd>{pool.idle} tUSD</dd></div>}
        </dl>}
        <div className="vault-available"><label htmlFor="pool-amount">{label} amount</label>
          <span>{address && pool ? displayUsdc(decimalUsdc(limit)) : "—"} {asset} available</span>
        </div>
        <div className="vault-input">
          <input id="pool-amount" inputMode="decimal" value={input} disabled={busy || !!review || !pool}
            onChange={e => setInput(e.target.value.replace(",", "."))} placeholder="0.00" />
          <span>{asset}</span>
        </div>
        {!review && <div className="vault-portions">
          {[25,50,75,100].map(n => <button key={n} disabled={busy || !limit}
            onClick={() => setInput(decimalUsdc(limit * BigInt(n) / 100n))}>{n === 100 ? "Max" : n + "%"}</button>)}
        </div>}
        {error && <p role="alert" className="error">{error}</p>}
        {input && address && !valid && <p role="alert">Check balance and amount (6 decimals max).</p>}
        {asset==="tUSD" && <p className="muted">{action==="deposit" ?
          "Deposits join the shared lending pool. Borrowing fees accrue automatically. Returns vary and withdrawals depend on liquidity." :
          "Withdrawals return tUSD to your connected wallet. Only liquid funds are available."}</p>}
        {review ? <>
          <p className="muted">{label} {input} {asset} · Pool {review.slice(0,6)}…{review.slice(-4)} · Devnet</p>
          <div className="vault-confirm">
            <button className="button outline" disabled={busy} onClick={() => setReview(undefined)}>Edit</button>
            <button className="button dark" disabled={!valid || busy || review !== pool?.pool} onClick={()=>confirm()}>Confirm in wallet</button>
          </div>
        </> : <button className="button dark" disabled={busy || !pool || (!!address && !valid)}
          onClick={() => address ? setReview(pool?.pool) : openWallet()}>{address ? "Review " + action : "Connect Phantom"}</button>}
        {(receipt||signature) && <a className="pool-explorer" target="_blank" rel="noreferrer"
          href={"https://explorer.solana.com/tx/"+(signature||receipt)+"?cluster=devnet"}>View transaction ↗</a>}
        {status && <p role="status">{status}</p>}
        {!transfer && asset==="tUSD" && pool && <a className="pool-explorer" href={"https://explorer.solana.com/address/"+pool.pool+"?cluster=devnet"} target="_blank" rel="noreferrer">Shared pool · {pool.pool.slice(0,6)}…{pool.pool.slice(-4)} ↗</a>}
      </section>;
  if(transfer)return fundingPanel;

  return <main id="main" className="lending-vault">
    <header><h1>Vault</h1><NetworkPicker vault disabled={busy}/></header>
    {select && <div className="vault-token-bar">
      <div className="vault-portions" role="group" aria-label="Devnet pool">
        {["tUSD","USDC"].map(a=><button key={a} disabled={busy} aria-pressed={asset===a} onClick={()=>select(a)}>{a}</button>)}
      </div>
    </div>}
    <div className="vault-layout">
      <section className="vault-card vault-pool">
        <div className="vault-card-heading">
          <div className="vault-asset"><CircleDollarSign size={44} aria-hidden="true" />
            <div><h2>{asset} pool</h2></div>
          </div>
          <button type="button" className="icon-button" aria-label="Refresh pool" onClick={() => refresh(n => n + 1)}><RefreshCw size={17} /></button>
        </div>
        {asset==="tUSD" && <div className="pool-kpis">
          <div>Pool utilization<strong>{pool?(pool.utilization*100).toFixed(2)+"%":"—"}</strong></div>
          <div>tUSD per share<strong>{pool?pool.shareValue.toFixed(8):"—"}</strong></div>
        </div>}
        <VaultAprChart history={pool?.history} />
        <dl className="vault-facts">
          <div><dt>Pool assets</dt><dd>{pool ? displayUsdc(pool.assets) : "—"} {asset}</dd></div>
          <div><dt>Loans</dt><dd>{pool ? displayUsdc(pool.loans) : "—"} {asset}</dd></div>
          <div><dt>Liquid {asset}</dt><dd>{pool ? displayUsdc(pool.liquid) : "—"}</dd></div>
        </dl>
      </section>
      {fundingPanel}
    </div>
    {process.env.NEXT_PUBLIC_HOSTED_PREVIEW!=="1" && asset==="USDC" && (holds.length>0 || holdError) && <section className="vault-card">
      <h2>Previous reservations</h2>
      {holdError ? <p role="alert">Reservations unavailable.</p> : holds.map(h=><div className="vault-token-bar" key={h.id}>
        <strong>{h.side} · {h.ticker}</strong><span>{h.amount} USDC · {h.state}</span>
        <button className="button outline" disabled={busy || !!review} onClick={()=>release(h.id)}>
          {h.state==="prepared"?"Cancel & return":h.state==="refund"?"Return to Vault":"Check & return"}</button>
      </div>)}
    </section>}
  </main>;
}
