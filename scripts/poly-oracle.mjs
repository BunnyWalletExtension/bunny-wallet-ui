// Explicit operator process. Dry-run by default. Never load an oracle secret in Next.js.
import { readFile,mkdir,writeFile,rename } from "node:fs/promises";
import { Keypair,PublicKey,SYSVAR_CLOCK_PUBKEY,TransactionMessage,VersionedTransaction } from "@solana/web3.js";
import { addresses,createMarket,genesis,instruction,u64 } from "../lib/poly-vault.ts";
import { programId,pda } from "../lib/bunny-pool-server.ts";
import { devnet,meta,TOKEN,ata,discriminator } from "../lib/smart-wallet-server.ts";
import { polyDetail } from "../lib/polymarket.ts";
import { DURATION, LIMIT, TEST_POOL,reserveOracleCost } from "../lib/oracle-limit.ts";

import {groupOpenMarkets,eachMarket,nextMark,canLiquidate} from "../lib/oracle-markets.ts";

const targets=[...new Set(process.argv.slice(2).filter(a=>!a.startsWith("--")))];
const live=process.argv.includes("--send"), poolMode=process.argv.includes("--pool");
if((!targets.length && !poolMode)||targets.some(t=>!/^PM-\d+$/.test(t)))throw Error("Expected PM-<market id>");
const marksOnly=process.argv.includes("--marks-only");
const protect=process.argv.includes("--protect");
if(protect && (marksOnly || !poolMode || targets.length))throw Error("Use --protect with --pool only");
if(marksOnly && (!poolMode || targets.length))throw Error("Use --marks-only with --pool and no targets");
const previous=process.argv.includes("--resume-marks")?JSON.parse(await readFile("output/poly-oracle.json","utf8")):null;
if(previous && (!live || !(marksOnly || protect) || !(previous.marksOnly || previous.protect) || previous.pool!==TEST_POOL ||
  !Number.isSafeInteger(previous.started) || previous.started>Date.now() || previous.started+DURATION<=Date.now() ||
  !Number.isSafeInteger(previous.reserved) || previous.reserved<0))throw Error("Invalid price session");
const started=previous?.started??Date.now(), began=performance.now();
let reserved=previous ? previous.reserved+20000 : 0;
const active=()=>!live || Date.now()<started+DURATION && performance.now()-began<DURATION && reserved<LIMIT;
const ready=new Map();
if(live)setTimeout(()=>process.exit(),started+DURATION-Date.now()).unref();
const statusDir=process.env.POLY_STATUS_DIR || "output";
const statusPath=statusDir+"/poly-oracle.json";
async function publish(running){
  if(!live || !poolMode)return;
  await mkdir(statusDir,{recursive:true});
  await writeFile(statusPath+".tmp",JSON.stringify({running,marksOnly,protect,started,updated:Date.now(),expires:started+DURATION,
    reserved,limit:LIMIT,pool:TEST_POOL,markets:[...ready.values()]}));
  await rename(statusPath+".tmp",statusPath);
}
const rpc=devnet();
if(await rpc.getGenesisHash()!==genesis)throw Error("Expected Devnet");
const signer=live?Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(process.env.POLY_DEVNET_ORACLE_FILE,"utf8")))):null;

async function tick(ticker,expected,open){
  const response=await polyDetail(ticker.slice(3),null);
  if(!response.ok && response.status!==409)throw Error("Market quote unavailable ("+response.status+")");
  const quote=await response.json();
  const {oracle,pool,market,mint}=addresses(quote.conditionId);
  if(expected && market.toBase58()!==expected)throw Error("Condition changed");
  if(pool.toBase58()!==TEST_POOL || (signer && !signer.publicKey.equals(oracle)))throw Error("Not the tUSD pool oracle");
  const [state,clock]=await rpc.getMultipleAccountsInfo([market,SYSVAR_CLOCK_PUBKEY]);
  const now=Number(clock.data.readBigInt64LE(32));
  async function submit(name,instructions){
    if(protect && instructions.some(ix=>!["update_mark","liquidate"].some(op=>
      ix.data.subarray(0,8).equals(discriminator("global:"+op)))))throw Error("Only marks and liquidations allowed");
    if(marksOnly && (name!=="oracle" || instructions.length!==1 ||
      !instructions[0].data.subarray(0,8).equals(discriminator("global:update_mark"))))throw Error("Price updates only");
    const latest=await rpc.getLatestBlockhash();
    const tx=new VersionedTransaction(new TransactionMessage({payerKey:oracle,recentBlockhash:latest.blockhash,instructions}).compileToLegacyMessage());
    const {value}=await rpc.simulateTransaction(tx,{sigVerify:false});
    if(value.err)throw Error(JSON.stringify(value.err));
    if(!signer)return console.log("Simulated",ticker,name,market.toBase58());
    if(!instructions.every(ix=>ix.programId.equals(programId) && ix.keys.some(k=>k.pubkey.equals(pool))))
      throw Error("Unexpected instruction");
    const fee=(await rpc.getFeeForMessage(tx.message)).value;
    const rent=name==="create"?await rpc.getMinimumBalanceForRentExemption(91):0;
    if(name==="create" && !(rent>0 && rent<=2000000))throw Error("Unexpected rent");
    if(!active())throw Error("Session expired");
    // Reserve even on ambiguous RPC failure. No retries of signed transactions.
    reserved=reserveOracleCost(pool.toBase58(),started,Date.now(),reserved,fee,rent);
    tx.sign([signer]);
    const signature=await rpc.sendTransaction(tx);
    console.log(ticker,name,signature);
    for(let attempt=0;attempt<12;attempt++){
      await new Promise(r=>setTimeout(r,1300));
      const {value}=await rpc.getSignatureStatus(signature);
      if(value?.err)throw Error(JSON.stringify(value.err));
      if(value && value.confirmationStatus!=="processed")return;
    }
    throw Error("Confirmation pending: "+signature);
  }
  if(!state){
    const close=Date.parse(quote.closeAt)/1000;
    if(!quote.books || !Number.isSafeInteger(close) || close<=now)throw Error("Not an eligible open market");
    if(expected || !targets.includes(ticker))throw Error("Unregistered market");
    await submit("create",[createMarket(quote.conditionId,close)]);
    if(signer)ready.set(ticker,{ticker,title:quote.title,closeAt:quote.closeAt,market:market.toBase58()});
    return;
  }
  if(!state.owner.equals(programId)||!state.data.subarray(0,8).equals(discriminator("account:Market")))throw Error("Wrong market");
  const close=Number(state.data.readBigInt64LE(72));
  if(protect && (now>=close || state.data[80]))return;
  if((expected || targets.includes(ticker)) && quote.title && now<close && !state.data[80])
    ready.set(ticker,{ticker,title:quote.title,closeAt:quote.closeAt,market:market.toBase58()});
  const positions=open ?? await rpc.getProgramAccounts(programId,{filters:[{dataSize:159},
    {memcmp:{offset:40,bytes:market.toBase58()}},{memcmp:{offset:145,bytes:"1"}}]});
  if(poolMode)console.log(ticker,market.toBase58(),"open positions",positions.length,"chain YES bps",state.data.readUInt16LE(81),"mark age (s)",now-Number(state.data.readBigInt64LE(83)));
  if(!positions.length)return;
  const keys=[meta(oracle,false,true),meta(pool),meta(market,true)];
  const pending=[];
  let bps=state.data.readUInt16LE(81), observed=Number(state.data.readBigInt64LE(83));
  if(now<close){
    const candidate=nextMark(quote,now,observed);
    if(candidate){
      const {ts}=candidate;
      bps=candidate.bps;
      observed=ts;
      const price=Buffer.alloc(2);
      price.writeUInt16LE(bps);
      pending.push(instruction("update_mark",keys,price,u64(ts)));
    }else if(now-observed>30 || observed>now){
      return console.warn(ticker,"No fresh mark, skipping liquidation");
    }
  }else if(!state.data[80] && now<close+86400){
    if(!["YES","NO"].includes(quote.result))return;
    pending.push(instruction("resolve",keys,Buffer.from([Number(quote.result==="YES")])));
  }
  if(marksOnly){
    if(now<close && pending.length)await submit("oracle",pending);
    return;
  }
  // A failing borrower must not prevent publishing the mark for all other borrowers.
  if(poolMode && signer && pending.length){
    await submit(state.data[80] || now<close ? "oracle" : "resolve",pending);
    pending.length=0;
  }
  for(const {pubkey,account:{data:p}} of positions){
    if(!p.subarray(0,8).equals(discriminator("account:Position")))continue;
    const early=now<close;
    const eligible=early && canLiquidate(p,bps,observed,now);
    if(protect)console.log(ticker,"risk",pubkey.toBase58(),eligible?"liquidatable":"skip","mark",bps,"observed",observed);
    if(early && !eligible)continue;
    const wallet=new PublicKey(p.subarray(8,40)),maker=new PublicKey(p.subarray(72,104));
    const name=early?"liquidate":"settle";
    const ix=instruction(name,[meta(pool,true),meta(wallet,true),meta(market),meta(pubkey,true),
      meta(pda("escrow",pubkey),true),meta(pda("cash",pool),true),meta(pda("vault",wallet),true),
      meta(ata(maker,mint),true),meta(TOKEN)]);
    try{
      await submit(name,[...pending,ix]);
      if(signer)pending.length=0;
    }catch(error){
      if(!poolMode)throw error;
      console.error(ticker,name,pubkey.toBase58(),error.message);
      if(!process.argv.includes("--watch"))process.exitCode=1;
    }
  }
  if(pending.length)await submit("oracle",pending);
}
// Discover the on-chain markets for this pool even after a browser disconnects.
const known=new Map();
async function identify(condition){
  if(known.has(condition))return known.get(condition);
  const response=await fetch("https://gamma-api.polymarket.com/markets?condition_ids="+condition,{signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error("Market lookup failed: "+response.status);
  const row=(await response.json()).find(m=>m.conditionId===condition && /^\d{1,18}$/.test(m.id));
  if(!row)throw Error("No matching Polymarket condition");
  const ticker="PM-"+row.id;
  known.set(condition,ticker);
  return ticker;
}

async function cycle(){
  if(!poolMode){
    for(const ticker of targets)if(active())await tick(ticker);
    return;
  }
  const [states,open]=await Promise.all([
    rpc.getProgramAccounts(programId,{filters:[{dataSize:91},{memcmp:{offset:8,bytes:TEST_POOL}}]}),
    rpc.getProgramAccounts(programId,{filters:[{dataSize:159},{memcmp:{offset:145,bytes:"1"}}]})
  ]);
  const groups=groupOpenMarkets(new PublicKey(TEST_POOL),states,open);
  console.log("Active markets",groups.length,"positions",groups.reduce((sum,[,g])=>sum+g.positions.length,0));
  const seen=new Set();
  const failed=(market,error)=>{
    console.error(market,error.message);
    if(!process.argv.includes("--watch"))process.exitCode=1;
  };
  await eachMarket(groups,async ([market,group])=>{
    if(!active())return;
    const ticker=await identify(group.condition);
    seen.add(ticker);
    await tick(ticker,market,group.positions);
  },([market],error)=>failed(market,error));
  for(const [ticker,info] of ready)if((!targets.includes(ticker) && !seen.has(ticker)) || Date.parse(info.closeAt)<=Date.now())ready.delete(ticker);
  // Explicit targets are only needed to bootstrap an empty market.
  for(const ticker of targets){
    if(!active() || seen.has(ticker) || ready.has(ticker))continue;
    try{await tick(ticker)}catch(error){failed(ticker,error)}
  }
  await publish(active());
}
if(process.argv.includes("--watch")){
  const terminate=()=>{process.exitCode=0;process.exit()};
  process.once("SIGTERM",terminate);
  while(active()){
    try{await cycle()}catch(err){console.error(err.message)}
    await new Promise(resolve=>setTimeout(resolve,live?Math.max(0,Math.min(11000,started+DURATION-Date.now())):11000));
  }
  await publish(false);
}else await cycle();
