import { MAX_CONTRACTS, marginQuote } from "./paper-margin.ts";
import { vaultHealth } from "./vault-health.ts";

// Prices are in micro-dollars, depth in millionths of a share.
export type Level = [number, number];
export type Depth = { asks:Level[]; bids:Level[] };
export type Books = {YES:Depth; NO:Depth};

export function levels(input:{price:string;size:string}[],asks:boolean):Level[] {
  const rows:Level[]=[];
  for(const row of input){
    const price=Math.round(Number(row.price)*1e6), size=Math.round(Number(row.size)*1e6);
    if(price>0 && price<1e6 && Number.isSafeInteger(size) && size>0) rows.push([price,size]);
  }
  return rows.sort((a,b)=>asks?a[0]-b[0]:b[0]-a[0]);
}

// Fill the entire quantity or return no quote. Never extend the last level.
export function sweep(rows:Level[],quantity:number) {
  if(!Number.isInteger(quantity)||quantity<1||quantity>MAX_CONTRACTS)return null;
  let left=quantity*1e6, total=0n;
  for(const [price,size] of rows) {
    const take=Math.min(size,left);
    total+=BigInt(take)*BigInt(price);
    left-=take;
    if(!left)return {micros:Number((total+999999n)/1000000n),avg:Number(total)/1e12/quantity,
      cost:Number((total+9999999999n)/10000000000n),worst:price/1e6};
  }
  return null;
}

// Sizing preview only. The upstream Python engine verifies fees on the fresh snapshot.
export function takerCents(rows:Level[],quantity:number,rate:number) {
  let left=quantity*1e6, units=0;
  if(!rate)return 0;
  for(const [price,size] of rows){
    const take=Math.min(left,size),p=price/1e6;
    units+=Math.round(take/1e6*rate*(p*(1-p))*100000);
    left-=take;
    if(!left)break;
  }
  return Math.ceil(units/1000);
}

export function depthSizing(asks:Level[],leverage:number,micro=false,rate=0,liquid=Infinity) {
  const costFor=(q:number)=>sweep(asks,q)?.[micro?"micros":"cost"]??0;
  const debit=(q:number)=>{
    const cost=costFor(q);
    if(!cost)return Infinity;
    const {margin,debt}=marginQuote(cost,leverage);
    if(micro && cost+Math.ceil(debt/100)>liquid)return Infinity;
    return margin+Math.ceil(debt/100)+(micro?0:takerCents(asks,q,rate));
  };
  const contractsFor=(budget:number)=>{
    let low=0,high=MAX_CONTRACTS;
    while(low<high){
      const mid=Math.ceil((low+high)/2);
      if(debit(mid)<=budget)low=mid;
      else high=mid-1;
    }
    return low;
  };
  const capacity=contractsFor(Number.MAX_SAFE_INTEGER);
  return {costFor,contractsFor,maxMargin:capacity?debit(capacity):0,minimum:debit(1)};
}

export function risk(quantity:number,debtCents:number,bid:number|null|undefined,micro=false){
  if(!debtCents||bid==null||!Number.isFinite(bid)||bid<0||bid>1)return null;
  // The observed bid already corresponds to the selected outcome.
  return vaultHealth(BigInt(quantity)*1000000n,BigInt(debtCents)*(micro?1n:10000n),true,Math.round(bid*10000));
}

// Anchor stores a single YES mark for both sides of a market.
export function midpoint(yesBid:number|null|undefined,yesAsk:number|null|undefined,side:"YES"|"NO"){
  if(!yesBid || !yesAsk || yesBid>yesAsk || yesAsk>=1 || yesBid<=0)return null;
  const bps=Math.round((yesBid+yesAsk)*5000);
  return (side==="YES"?bps:10000-bps)/10000;
}
