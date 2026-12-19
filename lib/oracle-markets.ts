import {PublicKey} from "@solana/web3.js";
import {discriminator} from "./smart-wallet-server.ts";

import {midpoint} from "./poly-fill.ts";
import {MAX_AGE,vaultHealth} from "./vault-health.ts";

export function nextMark(quote:{observed?:number;yesBid?:number;yes?:number},chainTime:number,previous:number,wallTime=Date.now()){
  const {observed,yesBid,yes}=quote;
  if(typeof observed!=="number" || !Number.isSafeInteger(observed) || observed>wallTime ||
     wallTime-observed>MAX_AGE*1000 || !Number.isFinite(yesBid) || !Number.isFinite(yes))return null;
  const ts=Math.floor(observed/1000);
  const mid=midpoint(yesBid,yes,"YES");
  if(mid===null || ts<=previous || ts>chainTime || chainTime-ts>MAX_AGE)return null;
  return {ts,bps:Math.round(mid*10000)};
}

export function canLiquidate(data:Buffer,bps:number,observed:number,now:number){
  if(observed<=Number(data.readBigInt64LE(147)) || observed>now || now-observed>MAX_AGE)return false;
  return !!vaultHealth(data.readBigUInt64LE(113),data.readBigUInt64LE(129),!!data[112],bps)?.liquidatable;
}

type Row = {pubkey:PublicKey;account:{data:Buffer}};
export function groupOpenMarkets<T extends Row>(pool:PublicKey,markets:readonly Row[],positions:readonly T[]){
  const groups=new Map<string,{condition:string;positions:T[]}>();
  const marketTag=discriminator("account:Market"), positionTag=discriminator("account:Position");
  for(const {pubkey,account:{data}} of markets){
    if(data.length!==91 || !data.subarray(0,8).equals(marketTag) || !data.subarray(8,40).equals(pool.toBuffer()))continue;
    groups.set(pubkey.toBase58(),{condition:"0x"+data.subarray(40,72).toString("hex"),positions:[]});
  }
  for(const row of positions){
    const data=row.account.data;
    if(data.length!==159 || data[145]!==0 || !data.subarray(0,8).equals(positionTag))continue;
    groups.get(new PublicKey(data.subarray(40,72)).toBase58())?.positions.push(row);
  }
  return [...groups].filter(([,group])=>group.positions.length);
}

export async function eachMarket<T>(items:T[],run:(item:T)=>Promise<void>,failed:(item:T,error:unknown)=>void){
  const queue=items.values();
  await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{
    for(const item of queue){
      try{await run(item)}catch(error){failed(item,error)}
    }
  }));
}
