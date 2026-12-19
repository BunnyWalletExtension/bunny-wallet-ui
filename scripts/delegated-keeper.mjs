// Devnet only. No custody, market creation, arbitrary transaction input or resolution.
import {readFile} from "node:fs/promises";
import {Keypair,PublicKey,SYSVAR_CLOCK_PUBKEY,TransactionMessage,VersionedTransaction} from "@solana/web3.js";
import {devnet,meta,ata,TOKEN,discriminator} from "../lib/smart-wallet-server.ts";
import {pda,programId,vaultMint} from "../lib/bunny-pool-server.ts";
import {addresses,genesis,instruction,u64} from "../lib/poly-vault.ts";
import {TEST_POOL} from "../lib/oracle-limit.ts";
import {polyDetail} from "../lib/polymarket.ts";
import {canLiquidate,eachMarket,groupOpenMarkets,nextMark} from "../lib/oracle-markets.ts";

const rpc=devnet(), pool=new PublicKey(TEST_POOL), permission=pda("mark-permission",pool);
const mint=vaultMint("tUSD"), enabled=process.argv.includes("--send");
if(!mint || await rpc.getGenesisHash()!==genesis)throw Error("Expected Devnet");
const signer=enabled?Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(process.env.POLY_DEVNET_ORACLE_FILE,"utf8")))):null;
const payer=new PublicKey(process.env.MARK_DELEGATE);
if(signer && !signer.publicKey.equals(payer))throw Error("Wrong bot wallet");
const tickers=new Map(), wait=ms=>new Promise(done=>setTimeout(done,ms));
async function lookup(condition){
  if(tickers.has(condition))return tickers.get(condition);
  const response=await fetch("https://gamma-api.polymarket.com/markets?condition_ids="+condition,{signal:AbortSignal.timeout(4500)});
  if(!response.ok)throw Error("Gamma "+response.status);
  const match=(await response.json()).find(m=>m.conditionId===condition && /^\d{1,18}$/.test(m.id));
  if(!match)throw Error("No matching condition");
  tickers.set(condition,match.id);
  return match.id;
}
async function send(ixs){
  const {blockhash}=await rpc.getLatestBlockhash();
  const message=new TransactionMessage({payerKey:payer,recentBlockhash:blockhash,instructions:ixs}).compileToLegacyMessage();
  const tx=new VersionedTransaction(message);
  const sim=await rpc.simulateTransaction(tx,{sigVerify:false});
  if(sim.value.err)throw Error(JSON.stringify(sim.value.err));
  if(!signer)return;
  if(!ixs.every(ix=>ix.programId.equals(programId)&&ix.keys.some(k=>k.pubkey.equals(pool))&&
    ["delegated_mark","mark_heartbeat","liquidate"].some(name=>ix.data.subarray(0,8).equals(discriminator("global:"+name)))))throw Error("Invalid action");
  const fee=(await rpc.getFeeForMessage(message)).value;
  if(!fee || fee>10000 || message.header.numRequiredSignatures!==1)throw Error("Unexpected fee");
  tx.sign([signer]);
  const sig=await rpc.sendTransaction(tx,{maxRetries:2,preflightCommitment:"confirmed"});
  console.log("sent",sig);
  for(let i=0;i<10;i++){
    await wait(1050);
    const {value}=await rpc.getSignatureStatus(sig);
    if(value?.err)throw Error(JSON.stringify(value.err));
    if(value?.confirmationStatus==="confirmed"||value?.confirmationStatus==="finalized")return;
  }
  throw Error("Unconfirmed "+sig);
}
async function cycle(){
  const [markets,positions,[clock,grant,balance]]=await Promise.all([
    rpc.getProgramAccounts(programId,{filters:[{dataSize:91},{memcmp:{offset:8,bytes:TEST_POOL}}]}),
    rpc.getProgramAccounts(programId,{filters:[{dataSize:159},{memcmp:{offset:145,bytes:"1"}}]}),
    rpc.getMultipleAccountsInfo([SYSVAR_CLOCK_PUBKEY,permission,payer])
  ]);
  const now=Number(clock.data.readBigInt64LE(32));
  if(enabled && (!grant?.owner.equals(programId)||!grant.data.subarray(8,40).equals(payer.toBuffer())))throw Error("Delegation inactive");
  if(enabled && !(balance?.lamports>=10000))throw Error("Refill bot Devnet fees");
  const groups=groupOpenMarkets(pool,markets,positions);
  const states=new Map(markets.map(m=>[m.pubkey.toBase58(),m.account.data]));
  const jobs=[];
  console.log("markets",groups.length,"positions",groups.reduce((n,[,g])=>n+g.positions.length,0),"lamports",balance?.lamports);
  await eachMarket(groups,async ([id,group])=>{
    const state=states.get(id),close=Number(state.readBigInt64LE(72));
    if(state[80]||now>=close)return;
    const ticker=await lookup(group.condition);
    const res=await polyDetail(ticker,null);
    if(!res.ok)throw Error("No live book");
    const quote=await res.json();
    const {market,pool:matched}=addresses(quote.conditionId);
    if(!matched.equals(pool)||market.toBase58()!==id||Math.floor(Date.parse(quote.closeAt)/1000)!==close)throw Error("Market changed");
    jobs.push({group,market,ticker,quote,state});
  },([id],err)=>console.warn(id,err.message));
  if(!enabled){console.log("verified quotes",jobs.map(j=>j.ticker));return}
  const chain=async()=>Number((await rpc.getAccountInfo(SYSVAR_CLOCK_PUBKEY)).data.readBigInt64LE(32));
  const time=await chain();
  const updates=[];
  for(const job of jobs){
    const prev=Number(job.state.readBigInt64LE(83));
    const mark=nextMark(job.quote,time,prev);
    if(!mark)continue;
    const price=Buffer.alloc(2);price.writeUInt16LE(mark.bps);
    updates.push(instruction("delegated_mark",[meta(payer,false,true),meta(pool),meta(job.market,true),meta(permission,true)],price,u64(mark.ts)));
    console.log("PM-"+job.ticker,"YES bps",mark.bps,"age",time-mark.ts);
  }
  for(let i=0;i<updates.length;i+=6){
    const batch=updates.slice(i,i+6);
    try{await send(batch)}catch(err){
      console.warn("mark batch",err.message);
      if(batch.length>1 && err.message.includes("InstructionError"))for(const ix of batch)
        await send([ix]).catch(e=>console.warn("mark",e.message));
    }
  }
  if(!groups.length && time-Number(grant.data.readBigInt64LE(40))>=35)
    await send([instruction("mark_heartbeat",[meta(payer,false,true),meta(pool),meta(permission,true)])]);
  // Re-read confirmed marks. Never liquidate against a speculative or failed update.
  let checked=0,eligible=0;
  for(let i=0;i<groups.length;i+=90){
    const batch=groups.slice(i,i+90);
    const [slot,...marks]=await rpc.getMultipleAccountsInfo([SYSVAR_CLOCK_PUBKEY,...batch.map(([id])=>new PublicKey(id))]);
    const now=Number(slot.data.readBigInt64LE(32));
    for(const [j,[id,g]] of batch.entries()){
      const m=marks[j]?.data;
      if(!m || m[80] || now>=Number(m.readBigInt64LE(72)))continue;
      for(const {pubkey,account:{data:p}} of g.positions){
        checked++;
        if(!canLiquidate(p,m.readUInt16LE(81),Number(m.readBigInt64LE(83)),now))continue;
        eligible++;
        const wallet=new PublicKey(p.subarray(8,40)),maker=new PublicKey(p.subarray(72,104));
        const ix=instruction("liquidate",[meta(pool,true),meta(wallet,true),meta(new PublicKey(id)),meta(pubkey,true),
          meta(pda("escrow",pubkey),true),meta(pda("cash",pool),true),meta(pda("vault",wallet),true),meta(ata(maker,mint),true),meta(TOKEN)]);
        console.log("liquidate",pubkey.toBase58());
        await send([ix]).catch(e=>console.warn("liquidation skipped",e.message));
      }
    }
  }
  console.log("checked",checked,"eligible",eligible);
}
do{
  const start=Date.now();
  try{await cycle()}catch(e){console.error(e.message);if(!process.argv.includes("--watch"))throw e}
  if(!process.argv.includes("--watch"))break;
  await wait(Math.max(2500,15000-(Date.now()-start)));
}while(true);
