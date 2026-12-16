"use client";

import { useEffect, useState } from "react";
import { decimalUsdc } from "../lib/lending";
import { markStatus, vaultHealth, type VaultPosition } from "../lib/vault-health";

const cents = (ticks:number) => (ticks/100).toFixed(2)+"¢";
const pct = (ratio:number) => (ratio*100).toFixed(2)+"%";
type Snapshot = VaultPosition & {now:number};

function Metrics({face,debt,yes,yesBps,asset}:{asset:string} & Pick<VaultPosition,"face"|"debt"|"yes"|"yesBps">) {
  const h = vaultHealth(BigInt(face), BigInt(debt), yes, yesBps);
  if (!h) return <p>No debt · Health factor does not apply</p>;
  const side = yes?"YES":"NO";
  const rounded = h.hf.toFixed(3);
  const display = rounded==="1.000" && !h.liquidatable ? ">1.000" : rounded;
  return <div className="health-metrics" data-risk={h.liquidatable}>
    <div className="health-score">
      <span>Health factor</span><strong>{display}</strong>
      <span>{h.liquidatable?"Liquidation threshold reached":"Above threshold"}</span>
    </div>
    <dl>
      <div><dt>{side} mark</dt><dd>{cents(h.price)}</dd></div>
      <div><dt>Position value</dt><dd>{decimalUsdc(h.marked)} {asset}</dd></div>
      <div><dt>Debt</dt><dd>{decimalUsdc(BigInt(debt))} {asset}</dd></div>
      <div><dt>Current LTV</dt><dd>{h.ltv===Infinity?"∞":pct(h.ltv)}</dd></div>
      <div><dt>Required value</dt><dd>{decimalUsdc(h.maintenance)} {asset}</dd></div>
      <div><dt>Drop to threshold</dt><dd>{h.liquidatable?"0%":pct(h.buffer!)}</dd></div>
      <div><dt>{side} liquidation price</dt><dd>≤ {cents(h.trigger)}</dd></div>
      {!yes && <div><dt>Equivalent YES price</dt><dd>≥ {cents(h.yesTrigger)}</dd></div>}
    </dl>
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
  if (failed) return <p role="status">Position data unavailable. Retrying…</p>;
  if (!rows) return <p>Checking Devnet positions…</p>;
  if (!rows.length) return <p>No open leveraged positions in this wallet.</p>;
  return rows.map(p=>{
    const now = p.now+elapsed;
    const status = markStatus(p,now);
    return <article key={p.id}>
      <strong title={p.id}>{p.yes?"YES":"NO"} · {p.market.slice(0,6)}…{p.market.slice(-4)} · Position {p.id.slice(0,6)}</strong>
      {status ? <p>{status} · Health factor unavailable</p> :
        <><small>Devnet oracle · {now-p.observed}s ago</small><Metrics asset={asset} {...p}/></>}
    </article>;
  });
}

export function VaultHealth({address,ready,asset}:{address:string;ready:boolean;asset:string}) {
  const [yes,setYes] = useState(true);
  const [mark,setMark] = useState(6000);
  const [leverage,setLeverage] = useState(2);
  const debt = leverage===2 ? "150000000":"200000000";
  return <section className="vault-card vault-health">
    <h2>Position health</h2>
    <p className="muted">Each leveraged trade is isolated. Deposits alone have no health factor.</p>
    {ready && address ? <PositionList asset={asset} key={address} address={address}/> :
      <p>{ready?"Connect a wallet to view positions.":"Devnet position data unavailable."}</p>}
    <details open={!ready || !address}>
      <summary>Liquidation simulator</summary>
      <p className="muted">Example only · 500 contracts at 60¢ · 300 {asset} entry value</p>
      <div className="vault-portions">
        {[true,false].map(s=><button key={String(s)} aria-pressed={yes===s} onClick={()=>setYes(s)}>{s?"YES":"NO"}</button>)}
        {[2,3].map(l=><button key={l} aria-pressed={leverage===l} onClick={()=>setLeverage(l)}>{l}×</button>)}
      </div>
      <label>YES oracle price <b>{cents(mark)}</b>
        <input type="range" min={0} max={10000} value={mark} aria-valuetext={cents(mark)} onChange={e=>setMark(Number(e.target.value))}/>
      </label>
      <Metrics asset={asset} face="500000000" debt={debt} yes={yes} yesBps={mark}/>
    </details>
    <p className="muted">Health factor = position value ÷ (debt × 1.15). Liquidation is possible at 1 or below (LTV ≥ 86.96% approximately) with a valid oracle mark up to 30 seconds old. The 1% fee is prepaid and excluded from debt.</p>
  </section>;
}
