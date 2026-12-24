"use client";
import { positionsChanged } from "../lib/position-events";
import {useEffect,useRef,useState} from "react";
import type {PortfolioPosition} from "../lib/portfolio";
import {Modal} from "./dialogs";
import {OrderTicket} from "./order-ticket";
import {useLending} from "./live-lending";
import {sweep} from "../lib/poly-fill";
import {fresh} from "../lib/poly-risk";
import {decimalUsdc} from "../lib/lending";

type ExitQuote={bps:number;expires:number};
async function exitQuote(position:PortfolioPosition):Promise<ExitQuote>{
  const order=position.order!;
  const response=await fetch("/api/market-detail?ticker="+encodeURIComponent(order.ticker),{cache:"no-store",signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error("Quote unavailable");
  const q=await response.json();
  if(Date.parse(order.closeAt)<=Date.now() || Date.parse(q.closeAt)!==Date.parse(order.closeAt))throw Error("Market closed or changed");
  if(!fresh(q.observed)||q.conditionId!==order.conditionId || !q.books)throw Error("Refresh for a valid bid");
  const bids=q.books[order.side].bids;
  const fill=sweep(bids,order.quantity);
  if(!fill)throw Error("Not enough bids to close in full");
  const bps=Math.floor(fill.micros/(order.quantity*100));
  if(!bps)throw Error("Quote unavailable");
  return {bps,expires:q.observed+30000};
}

export function PositionAction({position,action,close,owner}:{position:PortfolioPosition;action:"add"|"exit";close:()=>void;owner?:string}){
  const {address,openWallet,signSmart}=useLending();
  const order=position.order!;
  const [quote,setQuote]=useState<ExitQuote>();
  const [revision,reload]=useState(0);
  const [problem,setProblem]=useState("");
  const [busy,setBusy]=useState(false);
  const [signature,setSignature]=useState("");
  const [now,setNow]=useState(Date.now);
  const lock=useRef(false);
  useEffect(()=>{
    if(action!=="exit")return;
    let stale=false;
    setQuote(undefined);setProblem("");
    const timer=setInterval(()=>setNow(Date.now()),1000);
    exitQuote(position).then(q=>{if(!stale)setQuote(q)}).catch(e=>{if(!stale)setProblem(e.message)});
    return ()=>{stale=true;clearInterval(timer)};
  },[action,revision,position.id]);
  if(!position.chain)return null;
  if(action==="add")return <Modal title="Add position" close={close}>
    <OrderTicket market={{ticker:order.ticker,title:order.title,closeAt:order.closeAt,yes:null,no:null,reason:"Portfolio"}}
      fromPortfolio initialLeverage={order.leverage} side={order.side} back={close} close={close}/>
  </Modal>;
  const debt=Number(position.chain.debt);
  const gross=quote?order.quantity*quote.bps*100:0;
  const payout=Math.max(0,gross-debt);
  const money=(n:number)=>decimalUsdc(BigInt(n))+" tUSD";
  async function submit(){
    if(!quote || lock.current || signature)return;
    if(quote.expires<=Date.now()){reload(n=>n+1);return}
    lock.current=true;setBusy(true);setProblem("");
    try{
      if(owner!==address || !address)throw Error("Connect the position owner");
      const sig=await signSmart({action:"poly-exit",asset:"tUSD",ticker:order.ticker,
        position:order.id,bps:quote.bps,expectedOwner:owner},"/api/bunny-vault");
      setSignature(sig);
      for(let i=0;i<18;i++){
        await new Promise(r=>setTimeout(r,1500));
        const result=await fetch("/api/smart-wallet?signature="+sig,{cache:"no-store"}).catch(()=>null);
        if(!result?.ok)continue;
        const {state}=await result.json();
        if(state==="confirmed"){positionsChanged();return}
        if(state==="failed"){setSignature("");throw Error("Transaction failed. Refresh the quote.")}
      }
      setProblem("Confirmation pending. Check Explorer.");
    }catch(e){setProblem(e instanceof Error?e.message:"Unable to close")}
    finally{lock.current=false;setBusy(false)}
  }
  return <Modal title="Close position" close={close}>
    <div className="trade-detail">
      <strong>{order.title}</strong>
      <dl>
        <div><dt>SolDevnet · {order.side}</dt><dd>{order.quantity} contracts</dd></div>
        <div><dt>Exit bid</dt><dd>{quote?quote.bps/100+"¢":"—"}</dd></div>
        <div><dt>Loan</dt><dd>{money(debt)}</dd></div>
        <div><dt>Return to Vault</dt><dd>{quote?money(payout):"—"}</dd></div>
      </dl>
      {quote && <p className="muted">Full exit · Devnet SOL fees apply</p>}
      {problem && <p role="alert">{problem}</p>}
      {signature?<a className="button outline" href={"https://explorer.solana.com/tx/"+signature+"?cluster=devnet"} target="_blank" rel="noreferrer">View transaction ↗</a>:
        <div className="position-actions">
          <button className="button outline" disabled={busy} onClick={close}>Cancel</button>
          {!address ? <button className="button dark" onClick={()=>{close();openWallet()}}>Connect Phantom</button> :
            problem || (quote && now>=quote.expires) ? <button className="button dark" disabled={busy} onClick={()=>reload(n=>n+1)}>Refresh quote</button> :
            <button className="button dark" disabled={!quote||busy} onClick={submit}>{busy?"Confirming…":"Confirm in wallet"}</button>}
        </div>}
    </div>
  </Modal>;
}
