import { risk, sweep, type Books } from "./poly-fill.ts";
import { marginQuote, settlePaperMarket } from "./paper-margin.ts";
import type { Ledger } from "./strategies.ts";
import { MAX_AGE } from "./vault-health.ts";

export type PolyQuote = {books?:Books; observed?:number; result?:"YES"|"NO"; conditionId?:string};

export function fresh(observed:number|undefined, now=Date.now()) {
  return typeof observed==="number" && observed<=now && now-observed<=MAX_AGE*1000;
}

// The lock holder always re-evaluates current positions to avoid duplicate credits across tabs.
export function markPoly(current:Ledger,ticker:string,quote:PolyQuote,now=Date.now()):Ledger {
  if(!/^PM-\d+$/.test(ticker))return current;
  if(quote.result==="YES"||quote.result==="NO"){
    const open=current.marketPositions?.filter(p=>!p.result && p.ticker===ticker);
    if(!open?.length || !quote.conditionId || open.some(p=>p.conditionId!==quote.conditionId))return current;
    return settlePaperMarket(current,ticker,quote.result,now);
  }
  if(!fresh(quote.observed,now)||!quote.books)return current;
  let cash=current.cash, changed=false;
  const marketPositions=current.marketPositions?.map(p=>{
    if(p.result || p.ticker!==ticker || !p.openedAt || p.openedAt>=quote.observed! ||
       Date.parse(p.closeAt)<=now || p.conditionId!==quote.conditionId)return p;
    const {debt}=marginQuote(p.costCents,p.leverage??1);
    const exit=sweep(quote.books![p.side].bids,p.quantity);
    if(!exit || !risk(p.quantity,debt,exit.avg)?.liquidatable)return p;
    const payout=Math.max(0,Math.floor(exit.micros/10000)-debt);
    cash+=payout;
    changed=true;
    return {...p,result:"Liquidated" as const,settledAt:now,exit:exit.avg,payout};
  });
  return changed?{...current,cash,marketPositions}:current;
}
