import { readFile } from "node:fs/promises";
import { Keypair, SYSVAR_CLOCK_PUBKEY, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { vaultIncome } from "./vault-income.ts";
import { poolBalances } from "./pool-balances.ts";
import { poolApr } from "./vault-apr.ts";
import { decimalUsdc, reserveUnits } from "./lending.ts";
import { devnet, USDC, TOKEN, ROOT, ata, units, discriminator, meta, createAta } from "./smart-wallet-server.ts";
import type { BunnyPool } from "./bunny-pool.ts";

export const devnetOracle = process.env.BUNNY_VAULT_DEVNET_ORACLE ||
  (process.env.VERCEL ? "F7j1mwrkEo2Ssysmmuv8cwy6WCwG9umyfCp8iXpQ9qi8" : undefined);
export const programId = new PublicKey("24kNVC7KhZeGbHXMB4JkDaw19EoCW6kNArDaoE4YzVZz");
export const pda = (prefix: string, ...keys: PublicKey[]) => PublicKey.findProgramAddressSync(
  [Buffer.from(prefix), ...keys.map(key => key.toBuffer())], programId)[0];

type PoolTransfer={ action:"deposit"|"withdraw";amount:bigint;pool:string };
export function bunnyPool(owner?:PublicKey,request?:undefined,mint?:PublicKey,withIncome?:boolean):Promise<BunnyPool>;
export function bunnyPool(owner:PublicKey,request:PoolTransfer,mint?:PublicKey):Promise<{transaction:string;version:string}>;
export async function bunnyPool(owner?: PublicKey, request?:PoolTransfer, mint = USDC, withIncome:boolean=false):Promise<BunnyPool | {transaction:string;version:string}> {
  const oracle = new PublicKey(devnetOracle!);
  const pool = pda("pool", mint, oracle);
  const cash = pda("cash", pool);
  const wallet = pda("wallet", pool, owner ?? ROOT);
  const vault = pda("vault", wallet);
  const rpc = devnet();
  const {context,value:[state, user, idle, funding, native]} = await rpc.getMultipleAccountsInfoAndContext(owner ? [pool, wallet, vault, ata(owner,mint), owner] : [pool]);
  if (!state?.owner.equals(programId) || state.data.length !== 833 ||
      !state.data.subarray(0, 8).equals(discriminator("account:Pool")) ||
      !state.data.subarray(8,40).equals(mint.toBuffer()) || !state.data.subarray(40,72).equals(oracle.toBuffer())) {
    throw new Error("Pool unavailable");
  }
  if (user && (!user.owner.equals(programId) || !user.data.subarray(0,8).equals(discriminator("account:Wallet")) ||
    !user.data.subarray(8,40).equals(owner!.toBuffer()) || !user.data.subarray(40,72).equals(pool.toBuffer()))) throw new Error("Wrong wallet");
  const assets = state.data.readBigUInt64LE(72);
  const loans = state.data.readBigUInt64LE(80);
  const shares = state.data.readBigUInt64LE(88);
  const owned=user?user.data.readBigUInt64LE(72):0n;
  const uninvested = idle ? units(idle, wallet,mint) : 0n;
  const balance = funding && owner ? units(funding, owner,mint) : 0n;
  const amounts=poolBalances(assets,loans,shares,owned,uninvested);
  if (!request) {
    const earnedMicros=withIncome && owner ? user ?
      await vaultIncome(wallet,cash,programId,context.slot,Number(user.data.readBigUInt64LE(80)),reserveUnits(amounts.supplied)!)
        .catch(()=>null) : "0" : undefined;
    const history = poolApr(state.data, Date.now());
    return { pool: pool.toBase58(), owner: owner?.toBase58() ?? "", assets: decimalUsdc(assets), loans: decimalUsdc(loans),
      ...amounts, earnedMicros, lamports: native?.lamports ?? 0, balance: decimalUsdc(balance), history } satisfies BunnyPool;
  }
  const deposit = request.action === "deposit";
  if (!owner || request.pool !== pool.toBase58() || request.amount <= 0n ||
    request.amount > (deposit ? balance : (reserveUnits(amounts.withdrawable)??0n))) throw new Error("Review balances");
  const data = Buffer.alloc(16);
  discriminator("global:" + request.action).copy(data);
  data.writeBigUInt64LE(request.amount,8);
  const keys = [meta(owner,true,true), ...(deposit ? [meta(mint)] : []), meta(pool,true), meta(wallet,true),
    meta(vault,true), meta(cash,true), meta(ata(owner,mint),true), meta(TOKEN), ...(deposit ? [meta(ROOT)] : [])];
  const instructions = [...(!deposit && !funding ? [createAta(owner, owner,ata(owner,mint),mint)] : []), new TransactionInstruction({ programId, data, keys })];
  const tx = new VersionedTransaction(new TransactionMessage({
    payerKey: owner, recentBlockhash: (await rpc.getLatestBlockhash()).blockhash, instructions,
  }).compileToLegacyMessage());
  if ((await rpc.simulateTransaction(tx, {sigVerify:false})).value.err) throw new Error("Simulation failed");
  return { transaction: Buffer.from(tx.serialize()).toString("base64"), version: "legacy" };
}

// The position has no settlement clock. Only date a close from its matching Anchor event.
const closeDates=new Map<string,number>();
const lookingUp=new Set<string>();
const retryAfter=new Map<string,number>();
async function loadCloseDate(position:PublicKey,pool:PublicKey){
  const id=position.toBase58();
  if(lookingUp.has(id) || lookingUp.size>=2 || closeDates.has(id) || (retryAfter.get(id)??0)>Date.now())return;
  lookingUp.add(id);
  retryAfter.set(id,Date.now()+60000);
  try{
    const rpc=devnet();
    const signatures=await rpc.getSignaturesForAddress(pda("escrow",position),{limit:4},"confirmed");
    const prefix=Buffer.concat([discriminator("event:LoanSettled"),pool.toBuffer(),position.toBuffer()]);
    for(const row of signatures){
      if(row.err || !row.blockTime)continue;
      const tx=await rpc.getTransaction(row.signature,{commitment:"confirmed",maxSupportedTransactionVersion:0});
      if(tx?.meta && !tx.meta.err && tx.meta.logMessages?.some(line=>line.startsWith("Program data: ") &&
        Buffer.from(line.slice(14),"base64").subarray(0,prefix.length).equals(prefix))){
        retryAfter.delete(id);
        closeDates.set(id,row.blockTime*1000);
        return;
      }
    }
  }catch{ /* Keep undated settlements visible if archival RPC is unavailable. */ }
  finally{lookingUp.delete(id)}
}

// Read this wallet's isolated borrows separately so a risk RPC failure cannot block withdrawals.
export async function bunnyHealth(owner: PublicKey, mint = USDC, includeClosed=false) {
  const rpc = devnet();
  const pool = pda("pool", mint, new PublicKey(devnetOracle!));
  const wallet = pda("wallet", pool, owner);
  // Wallet nonces are consecutive. Avoid a program-wide scan on shared RPCs.
  const accounts = await (async()=>{
    const walletState=await rpc.getAccountInfoAndContext(wallet);
    const state=walletState.value;
    if(!state)return {context:walletState.context,value:[]};
    if(!state.owner.equals(programId) || !state.data.subarray(0,8).equals(discriminator("account:Wallet")) ||
       !state.data.subarray(8,40).equals(owner.toBuffer()) || !state.data.subarray(40,72).equals(pool.toBuffer()))throw Error("Invalid wallet");
    const count=Number(state.data.readBigUInt64LE(80));
    if(count>99)throw Error("Use indexed lookup");
    const addresses=Array.from({length:count},(_,i)=>{
      const nonce=Buffer.alloc(8);
      nonce.writeBigUInt64LE(BigInt(i));
      return PublicKey.findProgramAddressSync([Buffer.from("position"),wallet.toBuffer(),nonce],programId)[0];
    });
    if(!addresses.length)return {context:walletState.context,value:[]};
    const batch=await rpc.getMultipleAccountsInfoAndContext(addresses,{minContextSlot:walletState.context.slot});
    return {context:batch.context,value:batch.value.map((account,i)=>{
      if(!account || !account.owner.equals(programId))throw Error("Missing position");
      return {pubkey:addresses[i],account};
    })};
  })().catch(()=>rpc.getProgramAccounts(programId,{
    filters:[{dataSize:159},{memcmp:{offset:8,bytes:wallet.toBase58()}}],withContext:true
  }));
  const keys = accounts.value.map(({pubkey,account:{data}}) => {
    if (!data.subarray(0,8).equals(discriminator("account:Position"))) throw new Error("Unknown position");
    return [pubkey,new PublicKey(data.subarray(40,72))];
  });
  const positions = [];
  const dates:Promise<void>[]=[];
  for (let start = 0; start < keys.length; start += 49) {
    // Re-read positions, markets and chain time together to avoid mixing slots during settlement.
    const batch = keys.slice(start,start+49);
    const [clock,...rows] = await rpc.getMultipleAccountsInfo([SYSVAR_CLOCK_PUBKEY,...batch.flat()], {
      minContextSlot:accounts.context.slot,
    });
    if (!clock) throw new Error("Missing chain time");
    const now = Number(clock.data.readBigInt64LE(32));
    for (const [i,[key,market]] of batch.entries()) {
      const pos = rows[2*i], mark = rows[2*i+1];
      if (!pos?.owner.equals(programId) || !mark?.owner.equals(programId)) throw new Error("Missing risk data");
      const p = pos.data, m = mark.data;
      if (p.length !== 159 || !p.subarray(0,8).equals(discriminator("account:Position")) ||
          !p.subarray(8,40).equals(wallet.toBuffer()) || !p.subarray(40,72).equals(market.toBuffer()) ||
          m.length !== 91 || !m.subarray(0,8).equals(discriminator("account:Market")) ||
          !m.subarray(8,40).equals(pool.toBuffer())) throw new Error("Invalid position data");
      if (p[145] && !includeClosed) continue;
      if(p[145] && !closeDates.has(key.toBase58()))dates.push(loadCloseDate(key,pool));
      positions.push({
        settledAt:closeDates.get(key.toBase58())||undefined,
        conditionId:"0x"+m.subarray(40,72).toString("hex"),settled:!!p[145],result:m[80],
        liquidationBps:p[155]===1?p.readUInt16LE(156):null,
        margin:p.readBigUInt64LE(121).toString(),fee:p.readBigUInt64LE(137).toString(),id:key.toBase58(), market:market.toBase58(), yes:!!p[112], face:p.readBigUInt64LE(113).toString(),
        debt:p.readBigUInt64LE(129).toString(), opened:Number(p.readBigInt64LE(147)),
        close:Number(m.readBigInt64LE(72)), resolved:!!m[80], yesBps:m.readUInt16LE(81),
        observed:Number(m.readBigInt64LE(83)), now,
      });
    }
  }
  if(dates.length){
    // Bound the initial wait so archival RPC delays never block live positions.
    await Promise.race([Promise.all(dates),new Promise(resolve=>setTimeout(resolve,1200))]);
    for(const position of positions)if(position.settled)position.settledAt=closeDates.get(position.id);
  }
  return positions;
}

export function vaultMint(asset: unknown) {
  if (asset === "USDC") return USDC;
  if (asset !== "tUSD" || !process.env.BUNNY_TEST_MINT) return null;
  const mint = new PublicKey(process.env.BUNNY_TEST_MINT);
  return mint.equals(USDC) ? null : mint;
}

// Only the dedicated test-mint authority signs here. The connected wallet pays all fees.
export async function testTokens(owner: PublicKey, mint: PublicKey) {
  if (!vaultMint("tUSD")?.equals(mint) || !process.env.BUNNY_FAUCET_KEY_FILE) throw new Error("Disabled");
  const rpc = devnet();
  if (await rpc.getGenesisHash() !== "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") throw new Error("Wrong network");
  const authority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(process.env.BUNNY_FAUCET_KEY_FILE,"utf8"))));
  if (owner.equals(authority.publicKey)) throw new Error("Invalid payer");
  const dest = ata(owner,mint);
  const data = Buffer.alloc(10);
  data[0] = 14; // SPL MintToChecked
  data.writeBigUInt64LE(1000_000000n,1);
  data[9] = 6;
  const tx = new VersionedTransaction(new TransactionMessage({
    payerKey:owner, recentBlockhash:(await rpc.getLatestBlockhash()).blockhash,
    instructions:[createAta(owner,owner,dest,mint), new TransactionInstruction({
      programId:TOKEN, keys:[meta(mint,true),meta(dest,true),meta(authority.publicKey,false,true)],data,
    })],
  }).compileToLegacyMessage());
  tx.sign([authority]);
  if ((await rpc.simulateTransaction(tx,{sigVerify:false})).value.err) throw new Error("Simulation failed");
  return {transaction:Buffer.from(tx.serialize()).toString("base64"),version:"legacy"};
}
