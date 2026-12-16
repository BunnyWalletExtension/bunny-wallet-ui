"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { DemoAccount, useDemo } from "./kalshi-demo";
import { useLending } from "./live-lending";
import { TEST_DEPOSIT, fillState, type DemoFill } from "../lib/demo-deposit";
import { demoRequest } from "../lib/kalshi-client";
import { ArrowLeft } from "lucide-react";
import { readPaperLedger, savePaperLedger, subscribePaperLedger } from "../lib/paper-ledger";
import { usd } from "../lib/strategies";
import { MAX_CONTRACTS, paperSizing, marginQuote, openPaperMarket } from "../lib/paper-margin";
import type { RelatedMarket } from "../lib/related-markets";

type Side = "YES" | "NO";
type Prices = {yes:number|null; no:number|null};
type Detail = Prices & {closeAt:string; start:number; end:number; bars: (Prices & {time:number})[]|null};
const cents = (n?: number|null) => n == null ? "—" : Number((n*100).toFixed(2))+"¢";

async function detail(ticker:string, range?:number):Promise<Detail> {
  const response = await fetch("/api/market-detail?ticker="+encodeURIComponent(ticker)+(range ? "&range="+range : ""),{cache:"no-store"});
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

function Chart({data,side}:{data:Detail; side:Side}) {
  const key = side === "YES" ? "yes" : "no";
  const [hover,setHover] = useState<number>();
  const points = [...(data.bars ?? []),{...data,time:data.end}].flatMap(b => {
    const v=b[key];
    return v===null ? [] : [{time:b.time,v,x:400*(b.time-data.start)/(data.end-data.start)}];
  });
  if (points.length<2) return <p className="muted">{data.bars ? "No price history in this period." : "Price history unavailable."}</p>;
  const values=points.map(p=>p.v);
  const low=Math.min(...values), high=Math.max(...values);
  const y=(v:number)=>high===low ? 70 : 126-112*(v-low)/(high-low);
  const focus=hover===undefined ? points[points.length-1] : points.reduce((a,b)=>Math.abs(a.x-hover)<Math.abs(b.x-hover)?a:b);
  const line=points.map(p=>p.x+","+y(p.v)).join(" ");
  const date=(time:number)=>new Date(time*1000).toLocaleString(undefined,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
  return <div className="ask-chart" data-side={side}>
    <div><b>{side} ask · {cents(focus.v)}</b><small>{date(focus.time)}</small></div>
    <svg role="img" aria-label={side+" ask history, low "+cents(low)+", high "+cents(high)} viewBox="0 0 400 140"
      onPointerLeave={()=>setHover(undefined)} onPointerMove={e=>{
        const box=e.currentTarget.getBoundingClientRect();
        setHover(400*(e.clientX-box.left)/box.width);
      }}>
      <defs><linearGradient id="price-fill" x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".28"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
      <path d="M0 14H400 M0 70H400 M0 126H400" stroke="#ffffff20" strokeDasharray="4 4"/>
      <polygon fill="url(#price-fill)" points={points[0].x+",140 "+line+" "+points.at(-1)!.x+",140"}/>
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={line}/>
      <path d={`M${focus.x} 0V140`} stroke="currentColor" strokeOpacity=".45"/>
      <circle cx={focus.x} cy={y(focus.v)} r="4" fill="currentColor"/>
    </svg>
    <div><small>Low {cents(low)}</small><small>High {cents(high)}</small></div>
    <div><small>{date(data.start)}</small><small>{date(data.end)}</small></div>
  </div>;
}

export function OrderTicket({market,side:initial,back,close}:{market:RelatedMarket;side:Side;back:()=>void;close:()=>void}) {
  const {auth,balance,refresh} = useDemo();
  const {address,openWallet,signSmart}=useLending();
  const [funding,setFunding]=useState<{owner:string;pool:string;available:string}>();
  const [vaultError,setVaultError]=useState(false);
  const [receipt,setReceipt]=useState("");
  const hosted=process.env.NEXT_PUBLIC_HOSTED_PREVIEW==="1";
  const [remote,setRemote]=useState(!hosted);
  const [side,setSide]=useState(initial);
  const [range,setRange]=useState(7);
  const [revision,reload]=useState(0);
  const [priceFailed,setPriceFailed]=useState(false);
  const [data,setData]=useState<Detail>();
  const [amount,setAmount]=useState("");
  const [inUsd,setInUsd]=useState(true);
  const [leverage,setLeverage]=useState(1);
  const [localCash,setCash]=useState<number>();
  const [message,setMessage]=useState("");
  const [pending,setPending]=useState(false);
  const [done,setDone]=useState(false);
  const lock=useRef(false);
  useEffect(()=>{
    function sync(){try{setCash(readPaperLedger().cash)}catch{setMessage("Paper balance unavailable.")}}
    sync();
    return subscribePaperLedger(sync);
  },[]);
  useEffect(()=>{
    let ignore=false;
    setData(undefined);
    setPriceFailed(false);
    detail(market.ticker,range).then(value=>{if(!ignore)setData(value)}).catch(()=>{if(!ignore)setPriceFailed(true)});
    return ()=>{ignore=true};
  },[market.ticker,range,revision]);
  useEffect(()=>{
    if(!remote || !address || pending)return;
    let stale=false;
    async function load(){
      try{
        const response=await fetch("/api/bunny-vault?asset=USDC&wallet="+address,{cache:"no-store"});
        const result=await response.json();
        if(!response.ok || result.owner!==address)throw Error();
        if(!stale){setFunding({owner:address,pool:result.pool,available:result.withdrawable});setVaultError(false)}
      }catch{if(!stale){setVaultError(true);setFunding(undefined)}}
    }
    void load();
    const timer=setInterval(load,15000);
    return ()=>{stale=true;clearInterval(timer)};
  },[remote,address,pending]);
  const vault=address && funding?.owner===address?funding:undefined;
  const funded=vault && Number(vault.available)>=Number(TEST_DEPOSIT);
  const cash=remote?balance:localCash;
  const ask=data?.[side==="YES"?"yes":"no"];
  const sizing=ask ? paperSizing(ask,leverage) : null;
  const valid=inUsd ? /^(?:\d+([.,]\d{0,2})?|[.,]\d{1,2})$/.test(amount) : /^\d+$/.test(amount);
  const value=valid ? Math.round(Number(amount.replace(",","."))*(inUsd?100:1)) : 0;
  const max=sizing && cash!==undefined ? (inUsd ? Math.min(cash,sizing.maxMargin) : sizing.contractsFor(cash)) : 0;
  const n=inUsd ? sizing?.contractsFor(value)??0 : value;
  const cost=sizing && n>0 && n<=MAX_CONTRACTS ? sizing.costFor(n) : 0;
  const quote=cost ? marginQuote(cost,leverage) : null;
  const error=done || !amount || !sizing || cash===undefined ? "" :
    !valid ? (inUsd?"Enter USD with up to two decimals.":"Enter a whole number of contracts.") :
    !n ? (inUsd?"Minimum margin is "+usd(sizing.minimum)+".":"Enter at least 1 contract.") :
    value>max ? (inUsd && value>sizing.maxMargin ? "Max "+usd(sizing.maxMargin)+" for 10,000 contracts." :
      !inUsd && value>MAX_CONTRACTS ? "Maximum 10,000 contracts." : remote?"Insufficient Demo balance.":"Insufficient paper balance.") : "";
  const percent=max ? Math.min(100,Math.round(value/max*100)) : 0;
  function allocate(pct:number){
    const size=Math.floor(max*pct/100);
    setAmount(pct===0?"":inUsd?(size/100).toFixed(2):String(size));
  }
  return <div className="order-ticket">
    <button disabled={pending} onClick={back}><ArrowLeft size={16}/> Back to markets</button>
    <h3>{market.title}</h3>
    <small>{market.ticker} · Closes {new Date(data?.closeAt??market.closeAt).toLocaleString()}</small>
    <div className="ticket-grid">
      <section>
        <div className="chart-toolbar">
          <strong>Price history</strong>
          <div className="ticket-options" role="group" aria-label="Chart period">
            {[1,7,30].map(d=><button key={d} disabled={pending||done} aria-pressed={range===d}
              onClick={()=>{
                setMessage("");
                if(range===d) reload(v=>v+1);
                else setRange(d);
              }}>{d}D</button>)}
          </div>
        </div>
        {data ? <Chart data={data} side={side}/> :
          <p role="status">{priceFailed?"Prices unavailable. Select a period to retry.":"Checking Kalshi prices…"}</p>}
        <p className="muted">Kalshi Demo · Test funds only. {remote ? "Fill or kill at the displayed limit. Fees may apply. No Vault borrowing." : "Local simulation with paper leverage. No orders sent."}</p>
      </section>
      <div className="execution-panel">
        <div className="ticket-options" role="group" aria-label="Execution mode">
          {[true,false].map(mode=><button key={String(mode)} type="button" disabled={pending || (hosted && mode)} aria-pressed={remote===mode}
            onClick={()=>{if(remote!==mode){setRemote(mode);setReceipt("");setLeverage(1);setMessage("");setAmount("");setDone(false)}}}>
            {mode?"Kalshi Demo":"Local paper"}</button>)}
        </div>
        {hosted && <small>Kalshi Demo orders require the local Vault service. Paper trading is available here.</small>}
        {remote && <div className="demo-deposit">
          <div className="ticket-row">USDC Vault · Devnet <strong>{vault?vault.available+" USDC":"—"}</strong></div>
          <small>Reserve {TEST_DEPOSIT} USDC per order until settlement. Kalshi Demo funds cover the trade. Your wallet pays Devnet SOL fees and refundable token account rent.</small>
          {!address ? <button type="button" onClick={openWallet}>Connect wallet</button> :
            !funded && !pending && !done && <Link onClick={close} href="/vault">{vaultError?"Check Vault":vault?"Deposit USDC into Vault ↗":"Checking Vault…"}</Link>}
          {receipt && <Link onClick={close} href="/vault">Manage reservation ↗</Link>}
        </div>}
        {remote && !pending && funded && <DemoAccount />}
        {(!remote || (auth && (funded || pending || done))) && <form onSubmit={async e=>{
        e.preventDefault();
        if(lock.current||done||!quote||!data||error||cash===undefined)return;
        lock.current=true;setPending(true);setMessage("");
        try{

          const latest=await detail(market.ticker);
          if(latest.yes!==data.yes||latest.no!==data.no||latest.closeAt!==data.closeAt){
            setData({...data,yes:latest.yes,no:latest.no,closeAt:latest.closeAt,end:latest.end});
            setMessage("Quote changed. Review the updated figures and confirm again.");return;
          }
          const id=crypto.randomUUID();
          if(remote){
            if(!auth || !ask || leverage!==1 || !funded) return;
            const order={id,ticker:market.ticker,side,quantity:n,price:ask};
            setMessage("Confirm the 0.01 USDC reservation from your Vault.");
            const signature=await signSmart({action:"reserve",asset:"USDC",pool:vault.pool,key:auth.id,order,expectedOwner:address},"/api/bunny-vault");
            setReceipt(signature);
            setDone(true);
            setMessage("Waiting for Devnet confirmation…");
            try {
              let confirmed=false;
              for(let i=0;i<20;i++){
                await new Promise(resolve=>setTimeout(resolve,1200));
                const response=await fetch("/api/smart-wallet?signature="+signature);
                const status=await response.json();
                if(status.state==="failed")throw Error("Reservation failed. No order sent.");
                if(status.state==="confirmed"){confirmed=true;break}
              }
              if(!confirmed)throw Error("No order sent. Check the reservation in Vault.");
              setMessage("Vault confirmed. Sending to Kalshi Demo…");
              const result=await demoRequest<DemoFill>(auth,"order",{order,signature});
              const state=fillState(result,n);
              setMessage(state==="filled" ? n+" filled · "+result.order_id :
                state==="refund" ? "No fill. Return the reservation in Vault." : "Check Kalshi Demo and Vault before retrying.");
            } catch(problem) {
              setMessage((problem instanceof Error?problem.message:"Check Kalshi Demo for order status.")+" · Reference "+id);
            } finally {refresh();}
            return;
          }
          await savePaperLedger(ledger=>openPaperMarket(ledger,{id,ticker:market.ticker,title:market.title,quantity:n,side,
            costCents:cost,leverage,closeAt:latest.closeAt}));
          setDone(true);setMessage("Paper order filled.");
        }catch(err){setMessage(err instanceof Error?err.message:"Unable to verify quote.")}
        finally{lock.current=false;setPending(false)}
      }}>
        <fieldset disabled={pending||done}>
          <div className="ticket-options">{(["YES","NO"] as const).map(s=><button type="button" key={s}
            data-side={s} aria-pressed={side===s} onClick={()=>{setSide(s);setMessage("")}}>{s} {cents(s==="YES"?data?.yes:data?.no)}</button>)}</div>
          {!remote && <div className="ticket-row">Isolated leverage
            <div className="ticket-options">{[1,2,3].map(l=><button type="button" key={l} aria-pressed={leverage===l} onClick={()=>setLeverage(l)}>{l}×</button>)}</div>
          </div>}
          <div className="ticket-row">{remote?"Demo balance":"Available paper balance"} <strong>{cash===undefined?"—":usd(cash)}</strong></div>
          <div>
            <label htmlFor="paper-size">{inUsd?(remote?"Budget before fees":"Initial margin"):"Order size"}</label>
            <div className="ticket-amount">
              <input id="paper-size" type="text" required inputMode={inUsd?"decimal":"numeric"} placeholder={inUsd?"0.00":"0"}
                value={amount} aria-invalid={!!error} aria-describedby="paper-preview" onChange={e=>setAmount(e.target.value)}/>
              <select aria-label="Order unit" value={inUsd?"USD":"Contracts"} onChange={e=>{
                setInUsd(e.target.value==="USD");
                setAmount(quote&&!error ? (inUsd?String(n):(quote.margin/100).toFixed(2)) : "");
              }}><option>USD</option><option>Contracts</option></select>
            </div>
          </div>
          {!done && <div className="ticket-allocation">
            <div className="allocation-rail" aria-hidden="true">
              <i style={{width:percent+"%"}}/>
              {[0,25,50,75,100].map(pct=><span key={pct} data-filled={pct<=percent}/>)}
            </div>
            <input type="range" aria-label="Percentage of maximum order" aria-valuetext={percent+"%"} min="0" max="100"
              disabled={!max} value={percent} onChange={e=>allocate(Number(e.target.value))}/>
            <div>{[0,25,50,75,100].map(pct=><button key={pct} type="button" disabled={!max}
              onClick={()=>allocate(pct)}>{pct}%</button>)}</div>
          </div>}
          <div className="ticket-row" id="paper-preview" aria-live="polite">
            {error ? <span role="alert">{error}</span> : <>
              <strong>{quote?n.toLocaleString("en-US"):"—"} {n===1?"contract":"contracts"} × {cents(ask)}</strong>
              {!done&&<span>Max {sizing&&cash!==undefined?sizing.contractsFor(cash).toLocaleString("en-US"):"—"}</span>}
            </>}
          </div>
          {remote ? <div className="ticket-row">Limit cost before fees <strong>{quote && !error ? usd(cost) : "—"}</strong></div> :
          <dl>{[["Margin required",quote?.margin],["Position cost",quote?cost:null],["Simulated loan",quote?.debt],
            ["Max loss",quote?.margin],["Payout after repayment",quote?n*100-quote.debt:null],["Net profit if correct",quote?n*100-cost:null]].map(([label,value])=>
              <div key={label}><dt>{label}</dt><dd>{!error&&typeof value==="number"?usd(value):"—"}</dd></div>)}</dl>}
          <button className="button dark" type="submit" data-side={side} disabled={(remote&&!funded)||!data||!quote||cash===undefined||!!error}>
            {pending?"Processing…":done?(remote?"Check status":"Filled"):data&&!ask?"No ask available":remote?"Buy "+side+" · Kalshi Demo":"Paper buy "+side+(quote&&!error?" · "+usd(quote.margin):"")}</button>
        </fieldset>
        {receipt && <a href={"https://explorer.solana.com/tx/"+receipt+"?cluster=devnet"} target="_blank" rel="noreferrer">View Vault reservation ↗</a>}
        {message&&<p role="status">{message} {done&&<Link onClick={close} href={remote?"/app#kalshi-demo":"/app#portfolio"}>Open Portfolio ↗</Link>}</p>}
      </form>}
      </div>
    </div>
  </div>;
}
