import { DatabaseSync } from "node:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { demoOrder,demoRoot,type DemoOrder } from "./kalshi-demo.ts";
import { TEST_DEPOSIT } from "./demo-deposit.ts";
import { bunnyPool,pda } from "./bunny-pool-server.ts";
import { devnet, USDC, TOKEN, ata, createAta, transfer, meta, units } from "./smart-wallet-server.ts";
import { usdcUnits } from "./lending.ts";

const amount=usdcUnits(TEST_DEPOSIT)!;
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
type Row={id:string;owner:string;binding:string;state:string;ticker:string;side:string;seed:Uint8Array;message:string;created:number;vault:string};
export function journal(filename?:string) {
  if(!filename){
    const dir=join(homedir(),".config","bunnywallet");
    mkdirSync(dir,{recursive:true,mode:0o700});
    filename=join(dir,"kalshi-devnet.sqlite");
  }
  const db=new DatabaseSync(filename);
  if(filename!==":memory:") chmodSync(filename,0o600);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY, owner TEXT, binding TEXT, state TEXT,
      ticker TEXT,side TEXT,seed BLOB,message TEXT,created INTEGER,vault TEXT,signature TEXT UNIQUE)`);
  return db;
}
function using<T>(f:(db:DatabaseSync)=>T){
  const db=journal();
  try{return f(db)}finally{db.close()}
}
function get(id:string){
  return using(db=>db.prepare("SELECT * FROM holds WHERE id=?").get(id)) as Row|undefined;
}
function binding(key:string,order:DemoOrder){return hash(JSON.stringify([key,demoOrder(order)]))}
function authority(row:Row){return Keypair.fromSeed(row.seed)}
async function chain(){
  const rpc=devnet();
  if(await rpc.getGenesisHash()!=="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") throw Error("Devnet required");
  return rpc;
}

// The program debits this owner's shares. The transfer into the dedicated hold is atomic with it.
export async function prepareHold(owner:PublicKey,pool:string,key:string,order:DemoOrder){
  if(typeof key!=="string" || !key || key.length>1024) throw Error("Missing Demo key");
  const digest=binding(key,order);
  const rpc=await chain();
  const result=await bunnyPool(owner,{action:"withdraw",amount,pool});
  if(!result.transaction) throw Error("Insufficient Vault funds");
  const original=VersionedTransaction.deserialize(Buffer.from(result.transaction,"base64"));
  const message=TransactionMessage.decompile(original.message);
  const account=Keypair.generate();
  const dest=ata(account.publicKey);
  message.instructions.push(createAta(owner,account.publicKey),transfer(ata(owner),dest,owner,amount));
  const tx=new VersionedTransaction(message.compileToLegacyMessage());
  if((await rpc.simulateTransaction(tx,{sigVerify:false})).value.err) throw Error("Hold simulation failed");
  const vault=pda("vault",pda("wallet",new PublicKey(pool),owner));
  using(db=>db.prepare("INSERT INTO holds VALUES(?,?,?,'prepared',?,?,?,?,?,?,NULL)").run(
    order.id,owner.toBase58(),digest,order.ticker,order.side,account.secretKey.slice(0,32),
    Buffer.from(tx.message.serialize()).toString("base64"),Date.now(),vault.toBase58()));
  return {transaction:Buffer.from(tx.serialize()).toString("base64"),version:"legacy"};
}

export function claimSubmission(db:DatabaseSync,id:string,signature:string){
  return db.prepare("UPDATE holds SET state='unknown',signature=? WHERE id=? AND state='prepared'").run(signature,id).changes===1;
}
export async function consumeHold(key:string,order:DemoOrder,signature:string){
  if(typeof signature!=="string" || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) return false;
  const row=get(order.id);
  if(!row || row.state!=="prepared" || row.binding!==binding(key,order) || Date.now()-row.created>180000) return false;
  const rpc=await chain();
  const tx=await rpc.getTransaction(signature,{commitment:"confirmed",maxSupportedTransactionVersion:0});
  if(!tx?.meta || tx.meta.err || Buffer.from(tx.transaction.message.serialize()).toString("base64")!==row.message) return false;
  const auth=authority(row).publicKey;
  if(units(await rpc.getAccountInfo(ata(auth)),auth)<amount)return false;
  return using(db=>claimSubmission(db,row.id,signature));
}
export function recordResult(id:string,state:"unknown"|"refund"|"filled"){
  using(db=>db.prepare("UPDATE holds SET state=? WHERE id=? AND state='unknown'").run(state,id));
}

export async function activeHolds(owner:PublicKey){
  const rows=using(db=>db.prepare("SELECT * FROM holds WHERE owner=? AND state!='released' ORDER BY created DESC").all(owner.toBase58())) as Row[];
  if(!rows.length)return [];
  const rpc=await chain();
  const holds=[];
  for(let start=0;start<rows.length;start+=80){
    const batch=rows.slice(start,start+80);
    const accounts=await rpc.getMultipleAccountsInfo(batch.map(row=>ata(authority(row).publicKey)));
    for(const [i,row] of batch.entries()){
      if(!accounts[i])continue;
      const {id,ticker,side,state}=row;
      holds.push({id,ticker,side,state,amount:TEST_DEPOSIT});
    }
  }
  return holds;
}

// A release can only send the token balance back to the original vault and rent to its owner.
export async function releaseHold(owner:PublicKey,id:string){
  const row=get(id);
  if(!row || row.owner!==owner.toBase58()) throw Error("Unknown hold");
  const rpc=await chain();
  const auth=authority(row);
  const src=ata(auth.publicKey);
  const balance=units(await rpc.getAccountInfo(src),auth.publicKey);
  if(balance<amount) throw Error("Hold unavailable");
  if(row.state==="filled" || row.state==="unknown"){
    const response=await fetch(demoRoot+"/markets/"+encodeURIComponent(row.ticker),{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(7000)});
    const m=(await response.json()).market;
    if(!response.ok || m?.ticker!==row.ticker || m.status!=="finalized") throw Error("Not settled");
  }
  // Cancel an abandoned preparation before issuing a release signature, excluding concurrent submits.
  if(!using(db=>db.prepare("UPDATE holds SET state='refund' WHERE id=? AND state=?").run(id,row.state).changes)) throw Error("State changed");
  const tx=new VersionedTransaction(new TransactionMessage({payerKey:owner,recentBlockhash:(await rpc.getLatestBlockhash()).blockhash,
    instructions:[transfer(src,new PublicKey(row.vault),auth.publicKey,balance),
      new TransactionInstruction({programId:TOKEN,data:Buffer.from([9]),keys:[meta(src,true),meta(owner,true),meta(auth.publicKey,false,true)]})]
  }).compileToLegacyMessage());
  tx.sign([auth]);
  if((await rpc.simulateTransaction(tx,{sigVerify:false})).value.err)throw Error("Release simulation failed");
  return {transaction:Buffer.from(tx.serialize()).toString("base64"),version:"legacy"};
}
