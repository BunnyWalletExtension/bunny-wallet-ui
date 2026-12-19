"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Wallet, ArrowDownLeft, ArrowUpFromLine } from "lucide-react";
import type { BunnyPool } from "../lib/bunny-pool";

import { Modal } from "./dialogs";
import { PoolView } from "./lending-vault";
import type { PortfolioPosition } from "../lib/portfolio";
import { portfolioBalance } from "../lib/portfolio-balance";

const format=new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:6});
const sol=new Intl.NumberFormat("en-US",{maximumFractionDigits:9});

export function WalletBalances({wallet,rows}:{wallet:string;rows?:PortfolioPosition[]}) {
  const [action,setAction]=useState<"deposit"|"withdraw">();
  useEffect(()=>{
    const url=new URL(window.location.href);
    if(url.searchParams.get("fund")==="deposit"){
      setAction("deposit");
      url.searchParams.delete("fund");
      window.history.replaceState(window.history.state,"",url);
    }
  },[]);
  const [pool,setPool]=useState<BunnyPool>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    let timer:number;
    let revision=0;
    async function load(){
      const current=++revision;
      window.clearTimeout(timer);
      try {
        const response=await fetch("/api/bunny-vault?view=balances&asset=tUSD&wallet="+encodeURIComponent(wallet),{
          cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])
        });
        if(!response.ok)throw Error();
        const data:BunnyPool=await response.json();
        if(data.owner!==wallet || !Number.isFinite(data.lamports))throw Error();
        if(controller.signal.aborted || current!==revision)return;
        setPool(data);
        setFailed(false);
      } catch {
        if(!controller.signal.aborted && current===revision)setFailed(true);
      }
      if(!controller.signal.aborted && current===revision)timer=window.setTimeout(load,30000);
    }
    void load();
    window.addEventListener("bunny:positions",load);
    return ()=>{
      window.removeEventListener("bunny:positions",load);
      controller.abort();
      window.clearTimeout(timer);
    };
  },[wallet]);
  const snapshot=pool?.owner===wallet?pool:undefined;
  const amount=(value?:string)=>value===undefined?"—":format.format(Number(value));
  const {total,equity}=portfolioBalance(snapshot?.claim,rows);
  const micros=(n?:bigint|string|null)=>n==null?"—":format.format(Number(n)/1e6);
  const estimated=rows?.some(row=>row.chain?.source!=="Oracle");
  return <>
    <section className="trade-panel wallet-balances" aria-label="Balances" aria-busy={!snapshot&&!failed}>
      <header>
        <div>
          <h2>Portfolio balance{estimated && " · Estimated"}</h2>
          <strong className="account-total">{micros(total)} <small>tUSD</small></strong>
        </div>
        <div className="balance-actions">
          <button className="button dark" type="button" onClick={()=>setAction("deposit")}><ArrowDownLeft size={17}/>Deposit</button>
          <button className="button outline" type="button" onClick={()=>setAction("withdraw")}><ArrowUpFromLine size={16}/>Withdraw</button>
          <Link className="button outline" href="/?venue=polymarket">Trade <ArrowUpRight size={17}/></Link>
        </div>
      </header>
      <dl>
        <div><dt>In pool</dt><dd>{amount(snapshot?.supplied)} <small>tUSD</small></dd></div>
        <div><dt>In positions</dt><dd>{micros(equity)} <small>tUSD</small></dd></div>
        <div><dt>Withdrawable</dt><dd>{amount(snapshot?.withdrawable)} <small>tUSD</small></dd></div>
        <div><dt>Interest earned</dt><dd data-sign={Math.sign(Number(snapshot?.earnedMicros??0))}>{micros(snapshot?.earnedMicros)} <small>tUSD</small></dd></div>
      </dl>
      <div className="wallet-source">
        <span><Wallet size={16} aria-hidden="true"/> Wallet · {wallet.slice(0,5)}…{wallet.slice(-4)}</span>
        <span>{amount(snapshot?.balance)} tUSD</span>
        <span>{snapshot?sol.format(snapshot.lamports/1e9):"—"} SOL</span>
        <Link href="/vault?asset=tUSD">Pool details <ArrowUpRight size={15}/></Link>
      </div>
      {snapshot && Number(snapshot.idle)>0 && <p>Uninvested · {amount(snapshot.idle)} tUSD</p>}
      {snapshot?.earnedMicros===null && <p role="status">Interest history unavailable · Retrying…</p>}
      {failed && <p role="status">{snapshot?"Last known balances":"Balances unavailable"} · Retrying…</p>}
    </section>
    {action && <Modal title={action==="deposit"?"Deposit tUSD":"Withdraw tUSD"} close={()=>setAction(undefined)}>
      <PoolView key={wallet+action} asset="tUSD" transfer={action}/>
    </Modal>}
  </>;
}
