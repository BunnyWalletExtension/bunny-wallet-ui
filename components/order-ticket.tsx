"use client";
import { positionsChanged } from "../lib/position-events";

import { useEffect, useId, useRef, useState } from "react";
import {TicketAllocation, TicketSides} from "./ticket-controls";
import {PriceHistory,detail,type Detail,cents} from "./ticket-chart";
import Link from "next/link";
import { useLending } from "./live-lending";
import { ArrowLeft } from "lucide-react";
import { depthSizing,midpoint,risk,sweep } from "../lib/poly-fill";
import { fresh } from "../lib/poly-risk";
import type { BunnyPool } from "../lib/bunny-pool";
import { reserveUnits } from "../lib/lending";
import { MAX_CONTRACTS, MAX_LEVERAGE, MIN_LEVERAGE, marginQuote, validLeverage } from "../lib/paper-margin";
import type { RelatedMarket } from "../lib/related-markets";

type Side = "YES" | "NO";
export function OrderTicket({market,side:initial,back,close,fromPortfolio,initialLeverage}:{fromPortfolio?:boolean;initialLeverage?:number;market:RelatedMarket;side:Side;back:()=>void;close:()=>void}) {
  const {address,openWallet,signSmart}=useLending();
  const [funding,setFunding]=useState<BunnyPool>();
  const [vaultError,setVaultError]=useState(false);
  const [receipt,setReceipt]=useState("");
  const poly=market.ticker.startsWith("PM-");
  const usePool=poly && process.env.NEXT_PUBLIC_POOL_TRADING==="1" && process.env.NEXT_PUBLIC_TEST_POOL==="1";
  const scale=1e6;
  const money=(amount:number)=>(amount/scale).toFixed(6)+" tUSD";
  const [side,setSide]=useState(initial);
  const [range,setRange]=useState(7);
  const [revision,reload]=useState(0);
  const [priceFailed,setPriceFailed]=useState(false);
  const [data,setData]=useState<Detail>();
  const [amount,setAmount]=useState("");
  const [inUsd,setInUsd]=useState(true);
  const leverageId=useId();
  const [leverage,setLeverage]=useState(validLeverage(initialLeverage) ? initialLeverage : MIN_LEVERAGE);
  function selectLeverageAt(input: HTMLInputElement, clientX: number) {
    const {left,width}=input.getBoundingClientRect();
    const thumbRadius=10;
    const progress=Math.min(1,Math.max(0,(clientX-left-thumbRadius)/Math.max(1,width-2*thumbRadius)));
    setLeverage(MIN_LEVERAGE+Math.round(progress*(MAX_LEVERAGE-MIN_LEVERAGE)));
  }
  const [message,setMessage]=useState("");
  const [pending,setPending]=useState(false);
  const [done,setDone]=useState(false);
  const lock=useRef(false);
  useEffect(()=>{
    let ignore=false;
    setData(undefined);
    setPriceFailed(false);
    detail(market.ticker,range).then(value=>{if(!ignore)setData(value)}).catch(()=>{if(!ignore)setPriceFailed(true)});
    return ()=>{ignore=true};
  },[market.ticker,range,revision]);
  useEffect(()=>{
    if(!usePool || !address || pending)return;
    let stale=false;
    async function load(){
      try{
        const response=await fetch("/api/bunny-vault?asset=tUSD&wallet="+address,{cache:"no-store"});
        const result=await response.json();
        if(!response.ok || result.owner!==address)throw Error();
        if(!stale){setFunding(result);setVaultError(false)}
      }catch{if(!stale){setVaultError(true);setFunding(undefined)}}
    }
    void load();
    const timer=setInterval(load,15000);
    return ()=>{stale=true;clearInterval(timer)};
  },[usePool,address,pending]);
  const vault=address && funding?.owner===address?funding:undefined;
  const liquid=vault?Number(reserveUnits(vault.liquid)??0n):Infinity;
  const cash=vault?Number(reserveUnits(vault.supplied)??0n):undefined;
  const ask=data?.[side==="YES"?"yes":"no"];
  const book=data?.books?.[side];
  const sizing=book && ask ? depthSizing(book.asks,leverage,true,data?.feeRate??0,liquid):null;
  const valid=inUsd ? /^(?:\d+([.,]\d{0,6})?|[.,]\d{1,6})$/.test(amount) : /^\d+$/.test(amount);
  const value=valid ? Math.round(Number(amount.replace(",","."))*(inUsd?scale:1)) : 0;
  const max=sizing && cash!==undefined ? (inUsd ? Math.min(cash,sizing.maxMargin) : sizing.contractsFor(cash)) : 0;
  const n=inUsd ? sizing?.contractsFor(value)??0 : value;
  const cost=sizing && n>0 && n<=MAX_CONTRACTS ? sizing.costFor(n) : 0;
  const quote=cost ? marginQuote(cost,leverage) : null;
  const fill=book?sweep(book.asks,n):null;
  const exit=book?sweep(book.bids,n):null;
  const health=quote && poly ? risk(n,quote.debt,midpoint(data?.yesBid,data?.yes,side),true):null;
  const interest=poly && quote?Math.ceil(quote.debt/100):0;
  const fee=interest;
  const debit=(quote?.margin??0)+fee;
  const error=done || !amount || !sizing || cash===undefined ? "" :
    !vault?.session ? "Devnet oracle offline. No loan can be opened." :
    !cash ? "Deposit tUSD into the shared pool before trading." :
    (cost+interest>liquid || !sizing.maxMargin) ? "Not enough liquid tUSD or book depth." :
    !valid ? (inUsd?"Enter tUSD with up to six decimals.":"Enter a whole number of contracts.") :
    data && Date.parse(data.closeAt)<=Date.now() ? "This market has closed." :
    !n ? "Minimum budget "+money(sizing.minimum)+". " :
    quote && leverage>1 && quote.debt<100 ? "Minimum loan is 0.0001 tUSD." :
    poly && !sizing.maxMargin ? "No whole contracts available." :
    poly && n>0 && !fill ? "Not enough order book depth for the full order." :
    poly && leverage>1 && quote && (!health||!exit) ? "No full exit quote for this leverage." :
    health?.liquidatable ? "Health factor too low. Reduce leverage or size." :
    value>max ? (inUsd && value>sizing.maxMargin ? "Max "+money(sizing.maxMargin)+" for available contracts." :
      !inUsd && value>MAX_CONTRACTS ? "Maximum 10,000 contracts." : "Insufficient tUSD in Vault.") : "";
  const percent=max ? Math.min(100,Math.round(value/max*100)) : 0;
  function allocate(pct:number){
    const size=Math.floor(max*pct/100);
    setAmount(pct===0?"":inUsd?(size/scale).toFixed(6):String(size));
  }
  return <div className="order-ticket">
    <button disabled={pending} onClick={back}><ArrowLeft size={16}/> {fromPortfolio?"Portfolio":"Back to markets"}</button>
    <h3>{market.title}</h3>
    <small>{market.ticker} · Closes {new Date(data?.closeAt??market.closeAt).toLocaleString()}</small>
    <div className="ticket-grid">
      <section>
        <PriceHistory data={data} failed={priceFailed} side={side} poly={poly} range={range} disabled={pending||done} change={d=>{
          setMessage("");
          if(range===d) reload(v=>v+1);
          else setRange(d);
        }}/>
        {poly && book && <section className="pm-depth">
          <strong>{side} order book</strong>
          <small>Top 4 levels · Shares</small>
          {(["bids","asks"] as const).map(key=><div key={key}>
            <b>{key==="bids"?"Bids":"Asks"}</b>
            {book[key].slice(0,4).map(([p,q],i)=><div key={i}><span>{cents(p/1e6)}</span>
              {(q/1e6).toLocaleString("en-US",{maximumFractionDigits:2})}</div>)}
          </div>)}
        </section>}
      </section>
      <div className="execution-panel">
        {!usePool && <p role="status">Trading unavailable for this market.</p>}
        {usePool && <div className="demo-deposit">
          {address && vault && <small>Liquidity · {vault.liquid} tUSD · {vault.session?.delegate?"Oracle online":vault.session?"Oracle · "+new Date(vault.session.expires).toLocaleTimeString():"Oracle offline"}</small>}
          {!address?<button type="button" onClick={()=>{close();openWallet()}}>Connect Phantom</button>:
            <Link onClick={close} href={cash||vaultError?"/app":"/app?fund=deposit"}>{vaultError?"Check balance ↗":cash?"Portfolio ↗":"Deposit tUSD ↗"}</Link>}
        </div>}
        {usePool && !!address && <form onSubmit={async e=>{
        e.preventDefault();
        if(lock.current||done||!quote||!data||error||cash===undefined)return;
        lock.current=true;setPending(true);setMessage("");
        try{

          const latest=await detail(market.ticker);
          if(poly && !fresh(latest.observed))throw Error("Order book is over 30s old. Retry or choose another market.");
          const current=latest.books?.[side];
          const newFill=current?sweep(current.asks,n):null;
          const newExit=current?sweep(current.bids,n):null;
          if(poly && (latest.feeRate!==data.feeRate || !current || !newFill || newFill.micros!==fill?.micros || latest.conditionId!==data.conditionId || latest.yesBid!==data.yesBid ||
            (leverage>1 && newExit?.micros!==exit?.micros)) ||
            (!poly && (latest.yes!==data.yes||latest.no!==data.no))||latest.closeAt!==data.closeAt){
            setData({...latest,bars:data.bars,start:data.start});
            setMessage("Quote changed. Review the updated figures and confirm again.");return;
          }
          if(!poly || !vault || !newFill || !address)return;
          const signature=await signSmart({action:"poly-open",asset:"tUSD",pool:vault.pool,expectedOwner:address,
            ticker:market.ticker,side,quantity:n,leverage,micros:newFill.micros,conditionId:latest.conditionId,
            closeAt:latest.closeAt},"/api/bunny-vault");
          setReceipt(signature);setDone(true);setMessage("Waiting for Devnet confirmation…");
          for(let i=0;i<18;i++){
            await new Promise(resolve=>setTimeout(resolve,1500));
            const r=await fetch("/api/smart-wallet?signature="+signature,{cache:"no-store"}).catch(()=>null);
            if(!r?.ok)continue;
            const {state}=await r.json();
            if(state==="confirmed"){positionsChanged();setMessage("Position opened from your tUSD Vault.");return}
            if(state==="failed"){setDone(false);setMessage("Devnet transaction failed. Review a fresh quote.");return}
          }
          setMessage("Confirmation pending. Check Explorer before retrying.");
        }catch(err){setMessage(err instanceof Error?err.message:"Unable to verify quote.")}
        finally{lock.current=false;setPending(false)}
      }}>
        <fieldset disabled={pending||done}>
          <TicketSides side={side} yes={cents(data?.yes)} no={cents(data?.no)} change={s=>{setSide(s);setMessage("")}}/>
          <div className="ticket-leverage">
            <label htmlFor={leverageId}>Isolated leverage <strong aria-hidden="true">{leverage}×</strong></label>
            <div className="ticket-leverage-control">
              <div className="ticket-leverage-track" data-leverage={leverage} aria-hidden="true"/>
              <input id={leverageId} type="range" min={MIN_LEVERAGE} max={MAX_LEVERAGE} step={1} value={leverage}
                aria-valuetext={leverage+"×"} onChange={event=>setLeverage(event.currentTarget.valueAsNumber)}
                onPointerDown={event=>{
                  if(!event.isPrimary || event.button!==0)return;
                  event.preventDefault();
                  event.currentTarget.focus({preventScroll:true});
                  event.currentTarget.setPointerCapture(event.pointerId);
                  selectLeverageAt(event.currentTarget,event.clientX);
                }}
                onPointerMove={event=>{
                  if(event.currentTarget.hasPointerCapture(event.pointerId))
                    selectLeverageAt(event.currentTarget,event.clientX);
                }}/>
            </div>
            <div className="ticket-leverage-marks" aria-hidden="true">{[1,2,3,4,5].map(value=><span key={value}>{value}×</span>)}</div>
          </div>
          <div className="ticket-row">Supplied tUSD <strong>{cash===undefined?"—":money(cash)}</strong></div>
          <div>
            <label htmlFor="order-size">{inUsd?(poly?"Budget incl. fees":"Initial margin"):"Order size"}</label>
            <div className="ticket-amount">
              <input id="order-size" type="text" required inputMode={inUsd?"decimal":"numeric"} placeholder={inUsd?"0.00":"0"}
                value={amount} aria-invalid={!!error} aria-describedby="order-preview" onChange={e=>setAmount(e.target.value)}/>
              <select aria-label="Order unit" value={inUsd?"USD":"Contracts"} onChange={e=>{
                setInUsd(e.target.value==="USD");
                setAmount(quote&&!error ? (inUsd?String(n):(debit/scale).toFixed(6)) : "");
              }}><option value="USD">tUSD</option><option>Contracts</option></select>
            </div>
          </div>
          {!done && <TicketAllocation max={max} percent={percent} allocate={allocate}/>}
          <div className="ticket-row" id="order-preview" aria-live="polite">
            {error ? <span role="alert">{error}</span> : <>
              <strong>{quote?n.toLocaleString("en-US"):"—"} {n===1?"contract":"contracts"} × {cents(fill?.avg??ask)}{poly?" avg":""}</strong>
              {!done&&<span>Max {sizing&&cash!==undefined?sizing.contractsFor(cash).toLocaleString("en-US"):"—"}</span>}
            </>}
          </div>
          {poly && leverage>1 && <div className="ticket-row">Health factor
            <strong>{health?health.hf.toFixed(3)+" · Liq. "+cents(health.trigger/10000):"—"}</strong>
          </div>}
          <dl>{[["Your funds",quote?.margin],["Position cost",quote?cost:null],
            ...(leverage>1?[["Vault loan",quote?.debt],["Interest · 1% of loan",interest]]:[]),
            ["Max loss",quote?debit:null],[leverage>1?"Payout after repayment":"Payout if correct",quote?n*scale-quote.debt:null],["Net profit if correct",quote?n*scale-cost-fee:null]].map(([label,value])=>
              <div key={label}><dt>{label}</dt><dd>{!error&&typeof value==="number"?money(value):"—"}</dd></div>)}</dl>
          <button className="button dark" type="submit" data-side={side} disabled={!data||!quote||cash===undefined||!!error}>
            {pending?"Processing…":done?"Submitted":data&&!ask?"No ask available":"Open "+side+(quote&&!error?" · "+money(debit):"")}</button>
        </fieldset>
        {receipt && <a href={"https://explorer.solana.com/tx/"+receipt+"?cluster=devnet"} target="_blank" rel="noreferrer">View transaction ↗</a>}
        {message&&<p role="status">{message}</p>}
      </form>}
      </div>
    </div>
  </div>;
}
