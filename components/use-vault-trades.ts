"use client";
import {useState,useEffect} from "react";
import {portfolioTrade,type ChainTrade,type Indicative} from "../lib/portfolio-vault";
import {markStatus} from "../lib/vault-health";

type Feed={wallet:string;at:number;rows:ChainTrade[]};
export function useVaultTrades(wallet?:string){
  const [feed,setFeed]=useState<Feed>();
  const [failure,setFailure]=useState<string>();
  const [quotes,setQuotes]=useState<Record<string,Indicative>>({});
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    const update=()=>refresh(n=>n+1);
    window.addEventListener("bunny:positions",update);
    return ()=>window.removeEventListener("bunny:positions",update);
  },[]);
  const [time,setTime]=useState(0);
  useEffect(()=>{
    if(!wallet)return;
    let timer:ReturnType<typeof setTimeout>;
    const controller=new AbortController();
    const interval=setInterval(()=>setTime(Date.now()),1000);
    const key="bunny:devnet:tUSD:"+wallet;
    try{
      const cached:Feed=JSON.parse(sessionStorage.getItem(key)??"null");
      if(cached?.wallet===wallet && Date.now()-cached.at<300000 && Array.isArray(cached.rows)){
        setTime(Date.now());setFeed(cached);
        const stored=JSON.parse(sessionStorage.getItem(key+":quotes")??"{}");
        if(stored && typeof stored==="object")setQuotes(stored);
      }
    }catch{}
    async function load(address:string){
      try{
        const request=await fetch("/api/bunny-vault?view=portfolio&asset=tUSD&wallet="+encodeURIComponent(address),
          {cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
        if(!request.ok)throw Error("Read failed");
        const rows:ChainTrade[]=await request.json();
        if(controller.signal.aborted)return;
        const at=Date.now(),snapshot={wallet:address,rows,at};
        setFeed(snapshot);setTime(at);setFailure(undefined);
        try{sessionStorage.setItem(key,JSON.stringify(snapshot))}catch{}
        const tickers=new Set(rows.filter(p=>!p.settled && !p.resolved && p.now<p.close && markStatus(p,p.now)).map(p=>p.ticker));
        await Promise.allSettled([...tickers].map(async ticker=>{
          if(!ticker?.match(/^PM-\d+$/))return;
          const r=await fetch("/api/market-detail?ticker="+ticker,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(7000)]),cache:"no-store"});
          if(!r.ok)return;
          const {conditionId,observed,yes,yesBid}=await r.json();
          if(controller.signal.aborted || ![observed,yes,yesBid].every(Number.isFinite))return;
          const quote={conditionId,observed,yes,yesBid};
          setQuotes(prev=>({...prev,[ticker]:quote}));
          try{
            const previous=JSON.parse(sessionStorage.getItem(key+":quotes")??"{}");
            sessionStorage.setItem(key+":quotes",JSON.stringify({...previous,[ticker]:quote}));
          }catch{}
        }));
      }catch{if(!controller.signal.aborted)setFailure(address)}
      if(!controller.signal.aborted)timer=setTimeout(()=>load(address),10000);
    }
    void load(wallet);
    return ()=>{controller.abort();clearInterval(interval);clearTimeout(timer)};
  },[wallet,revision]);
  const snapshot=feed?.wallet===wallet?feed:undefined;
  const elapsed=snapshot?Math.max(0,Math.floor((time-snapshot.at)/1000)):0;
  return {loading:!!wallet&&!snapshot,failed:!!wallet&&failure===wallet,
    trades:snapshot?.rows.map(p=>portfolioTrade(p,p.now+elapsed,quotes[p.ticker??""]))??[]};
}
