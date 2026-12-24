"use client";

import { useEffect, useState } from "react";
import "./vault-health.css";
import { decimalUsdc } from "../lib/lending";
import { markStatus, vaultHealth, type VaultPosition } from "../lib/vault-health";

const cents = (ticks:number) => (ticks/100).toFixed(2)+"¢";
const pct = (ratio:number) => (ratio*100).toFixed(2)+"%";
type Snapshot = VaultPosition & {title?:string;now:number;fee:string;margin:string};

function Metrics({face,debt,yes,yesBps,asset,fee}:{asset:string} & Snapshot) {
  const h = vaultHealth(BigInt(face), BigInt(debt), yes, yesBps);
  if (!h) return <p>No debt · Health factor does not apply</p>;
  const side = yes?"YES":"NO";
  const rounded = h.hf.toFixed(3);
  const display = rounded==="1.000" && !h.liquidatable ? ">1.000" : rounded;
  return <div className="health-metrics" data-risk={h.liquidatable}>
    <div className="health-score">
      <span>Health factor</span><strong>{display}</strong>
      <span>{h.liquidatable?"At risk":"Above threshold"}</span>
    </div>
    <dl>
      <div><dt>{side} mark</dt><dd>{cents(h.price)}</dd></div>
      <div><dt>Value</dt><dd>{decimalUsdc(h.marked)} {asset}</dd></div>
      <div><dt>Debt</dt><dd>{decimalUsdc(BigInt(debt))} {asset}</dd></div>
      <div><dt>{side} liquidation</dt><dd>≤ {cents(h.trigger)}</dd></div>
    </dl>
    <details>
      <summary>Details</summary>
      <dl>
      <div><dt>Interest paid</dt><dd>{decimalUsdc(BigInt(fee))} {asset}</dd></div>
      <div><dt>LTV</dt><dd>{h.ltv===Infinity?"∞":pct(h.ltv)}</dd></div>
      <div><dt>Required value</dt><dd>{decimalUsdc(h.maintenance)} {asset}</dd></div>
      <div><dt>Drop to threshold</dt><dd>{h.liquidatable?"0%":pct(h.buffer!)}</dd></div>
      {!yes && <div><dt>Equivalent YES price</dt><dd>≥ {cents(h.yesTrigger)}</dd></div>}
      </dl>
    </details>
  </div>;
}

function PositionList({address,asset}:{address:string;asset:string}) {
  const [rows,setRows] = useState<Snapshot[]>();
  const [failed,setFailed] = useState(false);
  const [elapsed,tick] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let started = Date.now();
    const interval = setInterval(()=>tick(Math.floor((Date.now()-started)/1000)),1000);
    async function load(){
      const sent = Date.now();
      try {
        const response = await fetch("/api/bunny-vault?view=health&asset="+asset+"&wallet="+address,{cache:"no-store",signal:controller.signal});
        if (!response.ok) throw new Error();
        const data: Snapshot[] = await response.json();
        if (controller.signal.aborted) return;
        started = sent;
        tick(Math.floor((Date.now()-started)/1000));
        setRows(data);
        setFailed(false);
      } catch { if (!controller.signal.aborted) setFailed(true); }
      if (!controller.signal.aborted) timer = setTimeout(load,10000);
    }
    void load();
    return ()=>{controller.abort();clearInterval(interval);clearTimeout(timer)};
  },[address,asset]);
  if (failed && !rows) return <p role="status">Position data unavailable. Retrying…</p>;
  if (!rows) return <p>Loading…</p>;
  if (!rows.length) return <p>No open positions</p>;
  return <>{failed && <p role="status">Last snapshot · Reconnecting…</p>}{rows.map(p=>{
    const now = p.now+elapsed;
    const status = markStatus(p,now);
    return <article key={p.id}>
      <strong title={p.id}>{p.yes?"YES":"NO"} · {p.title || p.market.slice(0,6)+"…"+p.market.slice(-4)}</strong>
      <small>{decimalUsdc(BigInt(p.face))} contracts · Margin {decimalUsdc(BigInt(p.margin))} {asset}</small>
      <a className="pool-explorer" href={"https://explorer.solana.com/address/"+p.id+"?cluster=devnet"} target="_blank" rel="noreferrer">Explorer ↗</a>
      {status ? <p>{status} · Debt {decimalUsdc(BigInt(p.debt))} {asset}</p> :
        <><small>Oracle · {now-p.observed}s ago</small><Metrics asset={asset} {...p}/></>}
    </article>;
  })}</>;
}

export function VaultHealth({address,ready,asset}:{address:string;ready:boolean;asset:string}) {
  return <section className="vault-card vault-health">
    <h2>Position health</h2>
    {ready && address ? <PositionList asset={asset} key={asset+address} address={address}/> :
      <p>{ready?"Connect Phantom":"Positions unavailable"}</p>}
    {ready && address && <p className="muted">Liquidation at health factor ≤ 1 · Max price age 30s</p>}
  </section>;
}
