// Offline operator command. Defaults to simulation. No key material is sent to the keeper.
import {readFile} from "node:fs/promises";
import {Keypair,PublicKey,SystemProgram,TransactionMessage,VersionedTransaction} from "@solana/web3.js";
import {pda,programId,devnetOracle,vaultMint} from "../lib/bunny-pool-server.ts";
import {devnet,meta,ROOT,discriminator} from "../lib/smart-wallet-server.ts";
import {instruction,genesis} from "../lib/poly-vault.ts";
import {TEST_POOL} from "../lib/oracle-limit.ts";
const rpc=devnet(), oracle=new PublicKey(devnetOracle), mint=vaultMint("tUSD");
if(!mint || await rpc.getGenesisHash()!==genesis)throw Error("Expected tUSD Devnet");
const pool=pda("pool",mint,oracle),permission=pda("mark-permission",pool);
if(pool.toBase58()!==TEST_POOL)throw Error("Wrong pool");
const key=process.argv[2], delegate=key==="revoke"?PublicKey.default:new PublicKey(key);
const funding=process.argv.includes("--fund-new");
if(delegate.equals(oracle)||(!delegate.equals(PublicKey.default)&&!PublicKey.isOnCurve(delegate.toBytes())))throw Error("Bad delegate");
const [state,current,bot]=await rpc.getMultipleAccountsInfo([pool,permission,delegate]);
if(!state?.owner.equals(programId)||!state.data.subarray(40,72).equals(oracle.toBuffer()))throw Error("Wrong authority");
if(current && (!current.owner.equals(programId)||!current.data.subarray(0,8).equals(discriminator("account:MarkPermission"))))throw Error("Invalid permission");
if(funding && (bot||delegate.equals(PublicKey.default)))throw Error("Only fund a new delegate once");
if(current && !current.data.subarray(8,40).equals(PublicKey.default.toBuffer()) && !delegate.equals(PublicKey.default))throw Error("Revoke active signer first");
const instructions=[instruction("set_mark_delegate",[meta(oracle,true,true),meta(pool),meta(permission,true),meta(ROOT)],delegate.toBuffer())];
if(funding)instructions.push(SystemProgram.transfer({fromPubkey:oracle,toPubkey:delegate,lamports:100000000}));
const tx=new VersionedTransaction(new TransactionMessage({payerKey:oracle,recentBlockhash:(await rpc.getLatestBlockhash()).blockhash,instructions}).compileToLegacyMessage());
const sim=await rpc.simulateTransaction(tx,{sigVerify:false});
if(sim.value.err)throw Error(JSON.stringify(sim.value.err));
console.log("Simulated",permission.toBase58(),key,funding?"0.1 SOL":"no transfer");
if(process.argv.includes("--send")){
  const auth=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(process.env.POLY_DEVNET_ORACLE_FILE,"utf8"))));
  if(!auth.publicKey.equals(oracle))throw Error("Wrong signer");
  tx.sign([auth]);
  const sig=await rpc.sendTransaction(tx,{maxRetries:3,preflightCommitment:"confirmed"});
  console.log("Sent",sig);
  for(let i=0;i<45;i++){
    await new Promise(done=>setTimeout(done,1500));
    const {value}=await rpc.getSignatureStatus(sig).catch(()=>({value:null}));
    if(value?.err)throw Error(JSON.stringify(value.err));
    if(value?.confirmationStatus==="finalized"){console.log("Finalized",sig);process.exit(0)}
  }
  throw Error("Check signature before retry");
}
