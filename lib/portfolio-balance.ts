import type {PortfolioPosition} from "./portfolio.ts";
import {reserveUnits} from "./lending.ts";

// Position capital and P&L are in cents. Convert each row back to token
// micro-units before adding equity to the vault, which already includes fees.
export function portfolioBalance(claim:string|undefined,rows?:Pick<PortfolioPosition,"capital"|"pnl"|"closed">[]){
  const vault=claim===undefined?null:reserveUnits(claim);
  if(!rows)return {};
  let equity=0n;
  for(const row of rows){
    if(row.closed)continue;
    if(row.pnl===null)return {};
    const amount=Math.round((row.capital+row.pnl)*10000);
    if(!Number.isSafeInteger(amount) || amount<0)return {};
    equity+=BigInt(amount);
  }
  return {equity,total:vault==null?undefined:vault+equity};
}
