import { readFile } from "node:fs/promises";
import { Keypair,PublicKey,TransactionInstruction,TransactionMessage,VersionedTransaction,SYSVAR_CLOCK_PUBKEY } from "@solana/web3.js";
import { programId,pda,devnetOracle,vaultMint } from "./bunny-pool-server.ts";
import { devnet,ata,meta,createAta,ROOT,TOKEN,discriminator } from "./smart-wallet-server.ts";
import { polyDetail } from "./polymarket.ts";
import { midpoint,sweep, type Books } from "./poly-fill.ts";
import { verifyDepth } from "./hosted-fill.ts";
import { runTrader } from "./pm-trader-server.ts";
import { oracleStatus } from "./oracle-status.ts";
import { fresh } from "./poly-risk.ts";
import { marginQuote, validLeverage } from "./paper-margin.ts";
import { vaultHealth } from "./vault-health.ts";

const canTrade=()=>process.env.VERCEL ?
  process.env.VERCEL_ENV==="production" && !!process.env.BUNNY_FAUCET_DEVNET_JSON :
  !!process.env.BUNNY_FAUCET_KEY_FILE;

async function counterparty(){
  if(!canTrade())throw Error("Counterparty unavailable");
  const json=process.env.VERCEL ? process.env.BUNNY_FAUCET_DEVNET_JSON! :
    await readFile(process.env.BUNNY_FAUCET_KEY_FILE!,"utf8");
  const maker=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(json)));
  if(process.env.VERCEL && maker.publicKey.toBase58()!=="DJJnAW5uQ4Voutaop72AkGqUNzZo7yctfan3jAhaonwf")
    throw Error("Unexpected Devnet maker");
  return maker;
}

export const genesis="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export function u64(value:number|bigint){
  const buf=Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(value));
  return buf;
}
export function instruction(name:string,keys:ReturnType<typeof meta>[],...args:Buffer[]){
  return new TransactionInstruction({programId,keys,data:Buffer.concat([discriminator("global:"+name),...args])});
}
export function addresses(condition:string){
  const mint=vaultMint("tUSD");
  if(!mint || !devnetOracle || !/^0x[a-f0-9]{64}$/i.test(condition))throw Error("Test pool unavailable");
  const oracle=new PublicKey(devnetOracle);
  const pool=pda("pool",mint,oracle);
  const event=new PublicKey(Buffer.from(condition.slice(2),"hex"));
  const market=pda("market",pool,event);
  return {oracle,mint,pool,event,market};
}
export function createMarket(condition:string,close:number){
  const {oracle,pool,market,event}=addresses(condition);
  return instruction("create_market",[meta(oracle,true,true),meta(pool),meta(market,true),meta(ROOT)],event.toBuffer(),u64(close));
}

type Request={ticker:string;conditionId:string;pool:string;side:"YES"|"NO";quantity:number;leverage:number;micros:number;closeAt:string};
export class QuoteError extends Error {}

// Only the connected wallet can spend its existing tUSD shares. No mainnet or Kalshi path.
export async function preparePoly(owner:PublicKey,input:Request){
  const {ticker,side,quantity,leverage,conditionId}=input;
  if(!canTrade() ||
    typeof ticker!=="string" || !/^PM-\d{1,18}$/.test(ticker) || !["YES","NO"].includes(side) ||
    !Number.isInteger(quantity)||quantity<1||quantity>10000||!validLeverage(leverage))throw Error("Invalid order");
  const {oracle,pool,mint,market}=addresses(conditionId);
  if(pool.toBase58()!==input.pool)throw Error("Pool mismatch");
  if(!await oracleStatus(input.pool))throw new QuoteError("Devnet oracle offline. No loan opened.");
  const wallet=pda("wallet",pool,owner), rpc=devnet();
  if(await rpc.getGenesisHash()!==genesis)throw Error("Not Devnet");
  const [[user,state,clock],response]=await Promise.all([
    rpc.getMultipleAccountsInfo([wallet,market,SYSVAR_CLOCK_PUBKEY]),polyDetail(ticker.slice(3),null)
  ]);
  if(!clock || !user?.owner.equals(programId))throw new QuoteError("Deposit tUSD into Bunny Vault first.");
  const now=Number(clock.data.readBigInt64LE(32));
  const m=await response.json();
  if(!response.ok || !m.books || !fresh(m.observed) || m.conditionId!==conditionId || m.closeAt!==input.closeAt)
    throw new QuoteError("Market changed or stale. Reopen this order.");
  const close=Math.floor(Date.parse(m.closeAt)/1000);
  if(!Number.isSafeInteger(close) || close<=now)throw new QuoteError("This market is closed or has an invalid closing time.");
  const book=(m.books as Books)[side];
  const fill=sweep(book.asks,quantity),exit=sweep(book.bids,quantity);
  if(!fill||fill.micros!==input.micros||(leverage>1&&!exit))throw new QuoteError("Depth changed. Review a fresh quote.");
  // Devnet's program charges vault interest only. Verify executable size and price
  // against the same simulator without adding an exchange fee to on-chain debt.
  const execution=process.env.VERCEL?verifyDepth(book,quantity):await runTrader(book,quantity,0);
  if(!execution.filled || Math.abs(execution.price-fill.avg)>1e-8 ||
    (exit ? execution.exitPrice==null || Math.abs(execution.exitPrice-exit.avg)>1e-8 : execution.exitPrice!==null))throw new QuoteError("Fill could not be verified.");
  const cost=fill.micros,face=quantity*1e6,{debt}=marginQuote(cost,leverage);
  const mark=midpoint(m.yesBid,m.yes,side);
  if(cost>=face||(leverage>1 && (mark==null||debt<100||vaultHealth(BigInt(face),BigInt(debt),true,Math.round(mark*10000))?.liquidatable)))
    throw new QuoteError("Insufficient margin or liquidity.");
  const instructions:TransactionInstruction[]=[];
  if(!state){
    if(!owner.equals(oracle))throw new QuoteError("The Devnet oracle has not enabled this market yet. Choose an enabled market.");
    instructions.push(createMarket(conditionId,close));
  }else if(!state.owner.equals(programId)||state.data[80]||state.data.readBigInt64LE(72)!==BigInt(close))throw Error("Market mismatch");
  const authority=await counterparty();
  if(owner.equals(authority.publicKey)||authority.publicKey.equals(oracle))throw Error("Invalid authority");
  // The test faucet funds only the opposite side. All instructions execute atomically.
  const maker=authority.publicKey, source=ata(maker,mint);
  const nonce=user.data.readBigUInt64LE(80);
  const position=PublicKey.findProgramAddressSync([Buffer.from("position"),wallet.toBuffer(),u64(nonce)],programId)[0];
  const deadline=Math.min(close-1,Math.floor(m.observed/1000)+30,now+25);
  if(deadline<=now+3)throw new QuoteError("Quote expires too soon. Try again.");
  instructions.push(createAta(owner,maker,source,mint),
    new TransactionInstruction({programId:TOKEN,keys:[meta(mint,true),meta(source,true),meta(maker,false,true)],
      data:Buffer.concat([Buffer.from([14]),u64(face-cost),Buffer.from([6])])}),
    instruction("open",[meta(owner,true,true),meta(maker,false,true),meta(mint),meta(pool,true),meta(wallet,true),
      meta(market),meta(pda("cash",pool),true),meta(source,true),meta(position,true),meta(pda("escrow",position),true),
      meta(TOKEN),meta(ROOT),meta(programId)],u64(nonce),Buffer.from([Number(side==="YES")]),u64(cost),u64(face),
      Buffer.from([leverage]),u64(deadline)));
  const tx=new VersionedTransaction(new TransactionMessage({payerKey:owner,
    recentBlockhash:(await rpc.getLatestBlockhash()).blockhash,instructions}).compileToLegacyMessage());
  const sim=await rpc.simulateTransaction(tx,{sigVerify:false});
  if(sim.value.err)throw Error("Devnet simulation failed: "+JSON.stringify(sim.value.err));
  tx.sign([authority]);
  return {transaction:Buffer.from(tx.serialize()).toString("base64"),version:"legacy",position:position.toBase58()};
}

// Both original parties approve an exact full exit. Never accept client-supplied account metas.
export async function prepareExit(owner:PublicKey,input:{ticker:string;position:string;bps:number}){
  if(!canTrade() || !/^PM-\d{1,18}$/.test(input.ticker) ||
     !Number.isInteger(input.bps) || input.bps<1 || input.bps>10000)throw Error("Invalid exit");
  const position=new PublicKey(input.position),rpc=devnet();
  if(await rpc.getGenesisHash()!==genesis)throw Error("Expected Devnet");
  const m=await (await polyDetail(input.ticker.slice(3),null)).json();
  if(!m.books || !fresh(m.observed))throw new QuoteError("No fresh bid. Refresh the quote.");
  const {pool,market,mint,oracle}=addresses(m.conditionId);
  const wallet=pda("wallet",pool,owner);
  const [pos,state,clock]=await rpc.getMultipleAccountsInfo([position,market,SYSVAR_CLOCK_PUBKEY]);
  if(!pos?.owner.equals(programId) || pos.data.length!==159 ||
    !pos.data.subarray(0,8).equals(discriminator("account:Position")) ||
    !pos.data.subarray(8,40).equals(wallet.toBuffer()) || !pos.data.subarray(40,72).equals(market.toBuffer()) ||
    pos.data[145] || !clock || !state?.owner.equals(programId) || state.data[80])throw new QuoteError("Position unavailable for this wallet.");
  const now=Number(clock.data.readBigInt64LE(32)),close=Number(state.data.readBigInt64LE(72));
  const deadline=Math.min(close-1,Math.floor(m.observed/1000)+30,now+25);
  const quantity=Number(pos.data.readBigUInt64LE(113))/1e6;
  const fill=sweep((m.books as Books)[pos.data[112]?"YES":"NO"].bids,quantity);
  if(!fill || Math.floor(fill.micros/(quantity*100))!==input.bps || deadline<=now+3)
    throw new QuoteError("Bid changed or expired. Refresh and review.");
  const authority=await counterparty();
  const maker=authority.publicKey;
  if(maker.equals(owner)||maker.equals(oracle)||!maker.toBuffer().equals(pos.data.subarray(72,104)))throw Error("Wrong counterparty");
  const price=Buffer.alloc(2);price.writeUInt16LE(input.bps);
  const ix=instruction("exit_position",[meta(pool,true),meta(wallet,true),meta(market),meta(position,true),
    meta(pda("escrow",position),true),meta(pda("cash",pool),true),meta(pda("vault",wallet),true),
    meta(ata(maker,mint),true),meta(TOKEN),meta(owner,false,true),meta(maker,false,true)],price,u64(deadline));
  const tx=new VersionedTransaction(new TransactionMessage({payerKey:owner,
    recentBlockhash:(await rpc.getLatestBlockhash()).blockhash,instructions:[ix]}).compileToLegacyMessage());
  const sim=await rpc.simulateTransaction(tx,{sigVerify:false});
  if(sim.value.err)throw new QuoteError("Exit simulation failed. Check position and wallet balance.");
  tx.sign([authority]);
  return {transaction:Buffer.from(tx.serialize()).toString("base64"),version:"legacy",position:input.position};
}
