import bs58 from "bs58";
import type {ParsedTransactionWithMeta, PublicKey} from "@solana/web3.js";
import {devnet, discriminator, TOKEN} from "./smart-wallet-server.ts";
import {validLeverage} from "./paper-margin.ts";

// Signed changes to the holder's supplied principal, in mint units. Idle tokens
// never earn. Principal repaid by escrow belongs to the pool, not the trader.
export function supplyFlow(name:string, transfers:bigint[], data:Buffer, repaidPrincipal?:bigint) {
  if(name==="init_trader")return 0n;
  if(name==="deposit" && transfers.length===1 && transfers[0]>0n)return transfers[0];
  if(name==="withdraw" && transfers.length<=1 && (transfers[0]??0n)<=0n)return transfers[0]??0n;
  if(name==="open" && data.length===42){
    const cost=data.readBigUInt64LE(17), leverage=BigInt(data[33]);
    if(!validLeverage(Number(leverage)))throw Error("Unknown loan terms");
    const margin=(cost+leverage-1n)/leverage, debt=cost-margin, fee=(debt+99n)/100n;
    if(transfers.length===1 && transfers[0]===-cost)return -margin-fee;
    if(debt===0n && transfers.length===0)return 0n;
    if(transfers.length===2 && transfers[0]===fee && transfers[1]===-debt)return 0n;
  }
  if(settlementOperations.includes(name) && transfers.every(n=>n>0n)){
    if(repaidPrincipal===0n && transfers.length<=1)return transfers[0]??0n;
    if(transfers.length>=1 && transfers.length<=2 &&
        (repaidPrincipal===undefined || transfers[0]===repaidPrincipal))return transfers[1]??0n;
  }
  throw Error("Unrecognized vault movement");
}

const settlementOperations=["exit_position","settle","liquidate"];
const operations=["init_trader","deposit","withdraw","open",...settlementOperations];

function settledPrincipal(logs:string[]|null|undefined,pool:PublicKey,position:PublicKey) {
  const prefix=Buffer.concat([discriminator("event:LoanSettled"),pool.toBuffer(),position.toBuffer()]);
  const events=(logs??[]).flatMap(line=>{
    if(!line.startsWith("Program data: "))return [];
    const event=Buffer.from(line.slice(14),"base64");
    return event.length===97 && event.subarray(0,72).equals(prefix)?[event.readBigUInt64LE(73)]:[];
  });
  if(events.length!==1)throw Error("Settlement event unavailable");
  return events[0];
}
const cache=new Map<string,{flow:bigint;created:boolean;opens:number}>();
function movement(tx:ParsedTransactionWithMeta, wallet:PublicKey, cash:PublicKey, program:PublicKey) {
  const meta=tx.meta;
  if(!meta || meta.err || !meta.innerInstructions)throw Error("Incomplete receipt");
  const keys=tx.transaction.message.accountKeys;
  const index=keys.findIndex(k=>k.pubkey.equals(wallet));
  if(index<0 || meta.innerInstructions.some(group=>group.instructions.some(i=>i.programId.equals(program))))
    throw Error("Unsupported receipt");
  let flow=0n, opens=0;
  for(const [i,ix] of tx.transaction.message.instructions.entries()){
    if(!ix.programId.equals(program) || !("accounts" in ix) || !ix.accounts.some(a=>a.equals(wallet)))continue;
    const data=Buffer.from(bs58.decode(ix.data));
    const name=operations.find(op=>data.subarray(0,8).equals(discriminator("global:"+op)));
    if(!name)throw Error("Unknown wallet operation");
    const transfers:bigint[]=[];
    for(const token of meta.innerInstructions.find(g=>g.index===i)?.instructions??[]){
      if(!token.programId.equals(TOKEN))continue;
      if(!("parsed" in token))throw Error("Missing token data");
      if(token.parsed.type!=="transfer")continue;
      const {source,destination,amount}=token.parsed.info;
      if(source===cash.toBase58())transfers.push(-BigInt(amount));
      if(destination===cash.toBase58())transfers.push(BigInt(amount));
    }
    const principal=settlementOperations.includes(name)?settledPrincipal(meta.logMessages,ix.accounts[0],ix.accounts[3]):undefined;
    flow+=supplyFlow(name,transfers,data,principal);
    if(name==="open")opens++;
  }
  return {flow,opens,created:meta.preBalances[index]===0 && meta.postBalances[index]>0};
}

// Stop at creation. Never count missing history as zero cost basis.
export async function vaultIncome(wallet:PublicKey,cash:PublicKey,program:PublicKey,slot:number,nonce:number,supplied:bigint){
  const rpc=devnet();
  let net=0n,opens=0,before:string|undefined;
  for(let page=0;page<10;page++){
    const rows=await rpc.getSignaturesForAddress(wallet,{limit:100,before,minContextSlot:slot},"confirmed");
    for(const row of rows){
      if(row.err || row.slot>slot)continue;
      const key=wallet.toBase58()+":"+row.signature;
      let entry=cache.get(key);
      if(!entry){
        const tx=await rpc.getParsedTransaction(row.signature,{commitment:"confirmed",maxSupportedTransactionVersion:0});
        if(!tx)throw Error("Receipt unavailable");
        entry=movement(tx,wallet,cash,program);
        if(cache.size>=5000)cache.delete(cache.keys().next().value!);
        cache.set(key,entry);
      }
      net+=entry.flow;
      opens+=entry.opens;
      if(entry.created){
        if(opens!==nonce)throw Error("Position count changed");
        return (supplied-net).toString();
      }
    }
    if(rows.length<100)break;
    before=rows.at(-1)!.signature;
  }
  throw Error("Incomplete history");
}
