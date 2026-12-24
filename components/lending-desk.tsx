"use client";
import { NetworkPicker } from "./network-picker";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CircleDollarSign, RefreshCw, Wallet, ArrowDownToLine, AlertTriangle } from "lucide-react";
import { DAY, type YieldPoint } from "../lib/lending-history";
import { decimalUsdc, lenders, reserveUnits, usdcUnits, type IdlePlan } from "../lib/lending";
import { displayUsdc, percent, LendingFeedback, useLending } from "./live-lending";

const compact = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",notation:"compact",maximumFractionDigits:2});
const date = new Intl.DateTimeFormat("en-US",{timeZone:"UTC",month:"short",day:"numeric"});
type Plan = Extract<IdlePlan,{state:"ready"}>;

function History({points}:{points:YieldPoint[] | null | undefined}) {
  const [range,setRange]=useState(30);
  const [metric,setMetric]=useState<"apy"|"tvl">("apy");
  const [focus,setFocus]=useState<number>();
  const end=points?.at(-1)?.time ?? 0;
  const rows=points?.filter(p=>p.time>end-range*DAY) ?? [];
  const values=rows.map(p=>p[metric]);
  const min=Math.min(...values), max=Math.max(...values);
  const pad=(max-min)*0.12 || Math.abs(max)*0.02 || 0.01;
  const low=min-pad, high=max+pad;
  const x=(i:number)=>100*(rows[i].time-rows[0].time)/Math.max(1,end-rows[0].time);
  const y=(i:number)=>100*(high-values[i])/(high-low);
  const line=rows.map((_,i)=>x(i)+","+y(i)).join(" ");
  const index=Math.min(focus??rows.length-1,rows.length-1);
  const fmt=(v:number)=>metric==="apy"?percent.format(v):compact.format(v);
  return <>
    <div className="ld-row ld-tools">
      <div className="ld-options">{(["apy","tvl"] as const).map(m=><button key={m} aria-pressed={metric===m} onClick={()=>{setMetric(m);setFocus(undefined)}}>{m.toUpperCase()}</button>)}</div>
      <div className="ld-options">{[7,30,90].map(n=><button key={n} aria-pressed={range===n} onClick={()=>{setRange(n);setFocus(undefined)}}>{n}D</button>)}</div>
    </div>
    {rows.length<2 ? <p className="ld-empty" role="status">{points===undefined?"Loading daily history…":"Daily history unavailable. Try refreshing."}</p> :
      <div className="ld-plot" data-metric={metric}>
        <div className="ld-graph" role="slider" aria-label={metric.toUpperCase()+" history"} tabIndex={0}
          aria-valuemin={0} aria-valuemax={rows.length-1} aria-valuenow={index}
          aria-valuetext={date.format(rows[index].time)+" "+fmt(values[index])}
          onKeyDown={e=>{
            if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
            e.preventDefault();
            setFocus(e.key==="Home"?0:e.key==="End"?rows.length-1:Math.max(0,Math.min(rows.length-1,index+(e.key==="ArrowLeft"?-1:1))));
          }}
          onPointerMove={e=>{
            const rect=e.currentTarget.getBoundingClientRect(), pct=100*(e.clientX-rect.left)/rect.width;
            setFocus(rows.reduce((best,_,i)=>Math.abs(x(i)-pct)<Math.abs(x(best)-pct)?i:best,0));
          }} onPointerLeave={()=>setFocus(undefined)} onBlur={()=>setFocus(undefined)}>
          {[0,1,2,3,4].map(n=><div key={n} className="ld-gridline" style={{top:n*25+"%"}}><span>{fmt(high-(high-low)*n/4)}</span></div>)}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="yield-shade" x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".32"/><stop offset="1" stopColor="currentColor" stopOpacity=".01"/></linearGradient></defs>
            <polygon fill="url(#yield-shade)" points={"0,100 "+line+" 100,100"}/>
            <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
          </svg>
          <i style={{left:x(index)+"%",top:y(index)+"%"}}/>
          {focus!==undefined && <><div className="ld-cross" style={{left:x(index)+"%"}}/>
            <span className="ld-tip" style={{left:"clamp(68px,"+x(index)+"%,100% - 68px)"}}>{date.format(rows[index].time)} · {fmt(values[index])}</span></>}
        </div>
        <div className="ld-row ld-days">{[0,.333,.667,1].map(t=><span key={t}>{date.format(rows[0].time+(end-rows[0].time)*t)}</span>)}</div>
      </div>}
    <div className="ld-row ld-caption"><span>Daily {metric.toUpperCase()} · UTC</span><a href={lenders.kamino.url} target="_blank" rel="noreferrer">View on Kamino <ArrowUpRight size={15}/></a></div>
  </>;
}

function Supply({reload}:{reload:()=>void}){
  const {address,positions,available,supportsKamino,openWallet,depositQuote,submitDeposit,submitWithdrawal,working,pending,rates,receipt}=useLending();
  const [amount,setAmount]=useState("");
  const [withdraw,setWithdraw]=useState(false);
  const [review,setReview]=useState<Plan|string>();
  const busy=!!working||pending;
  const balance=available==null?null:reserveUnits(available);
  const shares=positions?.kamino;
  const staked=Number(shares?.stakedShares)>0;
  const quote=depositQuote(amount);
  const rate=rates?.kamino?.baseRate;
  const estimate=usdcUnits(amount) && rate!=null ? Number(amount)*rate : undefined;
  const canRedeem=!!shares && Number(shares.usdc)>0 && !staked;
  const disabled=busy || (!!address && (!supportsKamino || (withdraw?!canRedeem:!quote.plan)));
  useEffect(()=>{if(receipt?.state==="confirmed")setAmount("")},[receipt]);
  function submit(){
    if(!address)return openWallet();
    if(disabled)return;
    if(!review){setReview(withdraw?shares?.usdc:quote.plan);return}
    if(typeof review==="string"){
      if(shares?.usdc!==review)return setReview(undefined);
      submitWithdrawal("kamino");
    }else submitDeposit(review);
    setReview(undefined);
  }
  return <section className="ld-panel ld-ticket">
    <div className="ld-options ld-tabs">{["Deposit","Withdraw"].map((name,i)=><button key={name} disabled={busy} aria-pressed={withdraw===!!i}
      onClick={()=>{setWithdraw(!!i);setReview(undefined)}}>{name}</button>)}</div>
    {review ? <>
      <h2>Review {withdraw?"withdrawal":"deposit"}</h2>
      <div className="ld-row"><span>Wallet</span><strong>{address.slice(0,5)}…{address.slice(-5)}</strong></div>
      <div className="ld-row"><span>{withdraw?"Estimated return":"Deposit"}</span><strong>{displayUsdc(typeof review==="string"?review:review.amount)} USDC</strong></div>
      <p><AlertTriangle size={15}/> Solana Mainnet · Real USDC. {withdraw?"Redeem all wallet-held shares. The final amount may vary.":"Your USDC goes to Steakhouse USDC on Kamino Earn."} SOL network fees apply.</p>
      <button className="button outline" onClick={()=>setReview(undefined)}>Back</button>
    </> : <>
      <div className="ld-row"><span><Wallet size={15}/> {withdraw?"Deposited":"Available"}</span>
        <strong>{withdraw?shares?displayUsdc(shares.usdc):"—":available!=null?displayUsdc(available):"—"} USDC</strong></div>
      {withdraw ? <p>{staked?<a href={lenders.kamino.url} target="_blank" rel="noreferrer">Manage staked shares on Kamino ↗</a>:"Redeem all wallet-held Kamino shares. Partial withdrawals are unavailable here."}</p> :
        <div><label className="ld-input"><input aria-label="USDC deposit amount" placeholder="0.00" value={amount} inputMode="decimal" disabled={busy} onChange={e=>setAmount(e.target.value.replace(",","."))}/>
          <CircleDollarSign aria-hidden size={24}/> USDC</label>
          <div className="ld-options ld-parts">{[25,50,75,100].map(n=><button disabled={!balance||busy} key={n} onClick={()=>setAmount(decimalUsdc(balance!*BigInt(n)/100n))}>{n===100?"Max":n+"%"}</button>)}</div>
        </div>}
      <div className="ld-details">
        <div className="ld-row"><span>Protocol</span><strong>Kamino Earn</strong></div>
        <div className="ld-row"><span>{withdraw?"Redemption":"Minimum deposit"}</span><strong>{withdraw?"All shares":"0.10 USDC"}</strong></div>
        {!withdraw && <div className="ld-row"><span>Est. yearly earnings</span><strong>{estimate==null?"—":displayUsdc(String(estimate))} USDC</strong></div>}
      </div>
      {address && !supportsKamino ? <p role="alert">This wallet does not support version 0 transactions.</p> :
       address && (withdraw? !shares : balance===null) ? <button className="ld-retry" onClick={reload}>Reload wallet balance</button> :
       address && withdraw && !canRedeem && !staked ? <p>No shares available to redeem.</p> :
       !withdraw && amount && (address || !usdcUnits(amount)) && quote.error ? <p className="error" role="alert">{quote.error}</p> : null}
    </>}
    <button className="button dark" disabled={disabled} onClick={submit}>{working || (pending?"Awaiting confirmation":!address?"Connect Phantom":review?"Confirm in wallet":withdraw?"Review withdrawal":"Review deposit")}</button>
    <small>Real funds on Solana Mainnet. APY varies and withdrawals depend on liquidity.</small>
    <LendingFeedback/>
  </section>;
}

export function LendingDesk(){
  const {address,rates,positions,refreshRates,lookupError,withdraw,withdrawAmount,setWithdrawAmount,openWithdrawal,setWithdraw,submitWithdrawal,working,pending}=useLending();
  const [history,setHistory]=useState<YieldPoint[]|null>();
  const [revision,reload]=useState(0);
  const refresh=()=>{reload(v=>v+1);refreshRates()};
  useEffect(()=>{
    const controller=new AbortController();
    setHistory(undefined);
    fetch("/api/lending?view=history",{signal:controller.signal}).then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(rows=>{if(!controller.signal.aborted)setHistory(rows)}).catch(()=>{if(!controller.signal.aborted)setHistory(null)});
    return ()=>controller.abort();
  },[revision]);
  const rate=rates?.kamino;
  const latest=history?.at(-1);
  const legacy=positions?.jupiter;
  return <main className="ld" id="main">
    <header className="ld-row"><h1>Vault</h1><NetworkPicker vault mainnet disabled={!!working||!!pending}/></header>
    <div className="ld-layout">
      <section className="ld-panel ld-market">
        <div className="ld-row"><div className="ld-asset"><CircleDollarSign size={46} aria-hidden/><div><h2>Steakhouse USDC</h2><span>Kamino Earn</span></div></div>
          <button className="icon-button" aria-label="Refresh market data" onClick={refresh}><RefreshCw size={17}/></button></div>
        <dl className="ld-stats">
          <div><dt>Supply APY</dt><dd>{rate?percent.format(rate.baseRate):"—"}</dd></div>
          <div><dt>Vault TVL</dt><dd title={latest?date.format(latest.time)+" UTC":undefined}>{latest?compact.format(latest.tvl):"—"}</dd></div>
          <div><dt>Your deposits</dt><dd>{positions?.kamino?displayUsdc(positions.kamino.usdc):"—"}</dd></div>
        </dl>
        {(lookupError||rate===null)&&<p role="status">Kamino rate unavailable. Refresh to retry.</p>}
        <History points={history}/>
      </section>
      <Supply key={address} reload={refresh}/>
    </div>
    {legacy && Number(legacy.usdc)>0 && <section className="ld-panel">
      <div className="ld-row"><h2>Jupiter Lend</h2><strong>{displayUsdc(legacy.usdc)} USDC</strong></div>
      <p>Existing position · Withdrawal only</p>
      {withdraw!=="jupiter"?<button className="button outline" onClick={()=>openWithdrawal("jupiter")}>Withdraw</button>:
      <div className="ld-row"><input className="ld-input" aria-label="USDC to withdraw" inputMode="decimal" value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)}/>
        <button className="button outline" onClick={()=>setWithdraw(undefined)}>Cancel</button>
        <button className="button dark" disabled={!!working||pending} onClick={()=>submitWithdrawal("jupiter")}>Confirm in wallet</button></div>}
    </section>}
    <Link className="ld-row ld-test" href="/vault?asset=USDC"><span><ArrowDownToLine size={18}/> Devnet · USDC</span><span>Bunny Vault <ArrowUpRight size={16}/></span></Link>
  </main>;
}
