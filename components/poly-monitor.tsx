"use client";

import { useEffect } from "react";
import { readPaperLedger,savePaperLedger,subscribePaperLedger } from "../lib/paper-ledger";
import { markPoly } from "../lib/poly-risk";

// Monitor while the app is active, including Discover and Vault.
export function PolyMonitor(){
  useEffect(()=>{
    const controller=new AbortController();
    let busy=false;
    async function refresh(){
      if(busy||document.hidden||controller.signal.aborted)return;
      busy=true;
      try{
        const saved=readPaperLedger();
        const tickers=new Set(saved.marketPositions?.filter(p=>!p.result && p.ticker.startsWith("PM-")).map(p=>p.ticker));
        await Promise.allSettled([...tickers].map(async ticker=>{
          const response=await fetch("/api/market-detail?ticker="+encodeURIComponent(ticker),{signal:controller.signal,cache:"no-store"});
          if(!response.ok)return;
          const quote=await response.json();
          if(!controller.signal.aborted && markPoly(saved,ticker,quote)!==saved)
            await savePaperLedger(current=>markPoly(current,ticker,quote));
        }));
      }catch{ /* Do not overwrite an unreadable portfolio. */ }
      finally{busy=false}
    }
    void refresh();
    const unsubscribe=subscribePaperLedger(refresh);
    const interval=setInterval(refresh,15000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{controller.abort();unsubscribe();clearInterval(interval);document.removeEventListener("visibilitychange",refresh)};
  },[]);
  return null;
}
