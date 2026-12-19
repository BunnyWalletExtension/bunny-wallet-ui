import { readFile } from "node:fs/promises";
import { PublicKey } from "@solana/web3.js";
import { devnet,discriminator } from "./smart-wallet-server.ts";
import { pda,programId } from "./bunny-pool-server.ts";
import { LIMIT,TEST_POOL } from "./oracle-limit.ts";

export type MarketLink={ticker:string;title:string;closeAt:string;market:string};
export type Session={delegate?:string;marksOnly?:boolean;pool:string;updated:number;expires:number;reserved:number;running:boolean;markets:MarketLink[]};

export function delegatedSession(data:Buffer,now:number):Session|null {
  if(data.length!==48 || !data.subarray(0,8).equals(discriminator("account:MarkPermission")))return null;
  const signer=new PublicKey(data.subarray(8,40));
  const updated=Number(data.readBigInt64LE(40))*1000;
  if(signer.equals(PublicKey.default) || !Number.isSafeInteger(updated) || updated<=0 ||
     updated>now+3000 || now-updated>=75000)return null;
  return {pool:TEST_POOL,delegate:signer.toBase58(),updated,expires:updated+75000,running:true,reserved:0,markets:[]};
}

export async function oracleStatus(pool:string):Promise<Session|null>{
  if(pool!==TEST_POOL)return null;
  try{
    const grant=await devnet().getAccountInfo(pda("mark-permission",new PublicKey(pool)));
    if(grant?.owner.equals(programId)){
      const remote=delegatedSession(grant.data,Date.now());
      if(remote)return remote;
    }
  }catch{ /* An independently active local oracle can still sign. */ }
  if(process.env.VERCEL)return null;
  try{
    const data:Session=JSON.parse(await readFile("output/poly-oracle.json","utf8"));
    const now=Date.now();
    if(data.pool!==pool || !data.running || data.updated>now || now-data.updated>60000 ||
      data.expires<=now || !(data.reserved<LIMIT))return null;
    return {...data,markets:data.markets.filter(m=>Date.parse(m.closeAt)>now)};
  }catch{return null}
}

// Market labels remain useful after signing expires. Never use this for order authorization.
export async function marketLabels(){
  if(process.env.VERCEL)return [];
  try{
    const file:Session=JSON.parse(await readFile("output/poly-oracle.json","utf8"));
    if(file.pool===TEST_POOL && Array.isArray(file.markets))return file.markets;
  }catch{}
  return [];
}

const catalog=new Map<string,MarketLink>();
export async function positionLabels(positions:{conditionId:string;market:string}[]){
  const labels=new Map((await marketLabels()).map(m=>[m.market,m]));
  const missing=new Map<string,string>();
  for(const p of positions){
    const known=catalog.get(p.conditionId);
    if(known && known.market===p.market)labels.set(p.market,known);
    if(!labels.has(p.market))missing.set(p.conditionId,p.market);
  }
  await Promise.allSettled([...missing].slice(0,6).map(async ([conditionId,market])=>{
    const r=await fetch("https://gamma-api.polymarket.com/markets?condition_ids="+conditionId,
      {cache:"no-store",signal:AbortSignal.timeout(2500)});
    if(!r.ok)return;
    const records:{conditionId:string;id:string;question:string;endDate:string}[]=await r.json();
    const m=records.find(row=>row.conditionId===conditionId && /^\d{1,18}$/.test(row.id));
    if(!m || typeof m.question!=="string")return;
    const link={ticker:"PM-"+m.id,title:m.question,market,closeAt:m.endDate};
    catalog.set(conditionId,link);
    labels.set(market,link);
  }));
  return labels;
}
