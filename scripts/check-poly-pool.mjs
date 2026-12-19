// Non-broadcast integration check. Requires a running tUSD oracle and existing LP shares.
import assert from "node:assert/strict";
import {PublicKey,VersionedTransaction} from "@solana/web3.js";
import {preparePoly,addresses,genesis} from "../lib/poly-vault.ts";
import {pda} from "../lib/bunny-pool-server.ts";
import {devnet} from "../lib/smart-wallet-server.ts";
import {sweep} from "../lib/poly-fill.ts";
import {polyDetail} from "../lib/polymarket.ts";

const ticker=process.argv[2]??"PM-3215013",rpc=devnet();
assert.match(ticker,/^PM-\d+$/);
assert.equal(await rpc.getGenesisHash(),genesis);
const m=await (await polyDetail(ticker.slice(3),null)).json();
const {pool,oracle}=addresses(m.conditionId);
const owner=new PublicKey(process.env.TEST_LP??oracle);
const wallet=pda("wallet",pool,owner),cash=pda("cash",pool);
const quantity=10,side="YES",leverage=2;
const micros=sweep(m.books[side].asks,quantity).micros;
const data=await preparePoly(owner,{ticker,side,conditionId:m.conditionId,quantity,leverage,
  micros,closeAt:m.closeAt,pool:pool.toBase58()});
const tx=VersionedTransaction.deserialize(Buffer.from(data.transaction,"base64"));
assert.equal(tx.signatures[0].some(Boolean),false);
const position=new PublicKey(data.position),escrow=pda("escrow",position);
const [pre,lp,liquid]=await rpc.getMultipleAccountsInfo([pool,wallet,cash]);
const {value}=await rpc.simulateTransaction(tx,{sigVerify:false,accounts:{encoding:"base64",
  addresses:[pool,wallet,cash,position,escrow].map(k=>k.toBase58())}});
assert.equal(value.err,null);
const [post,remaining,balance,loan,locked]=value.accounts.map(a=>Buffer.from(a.data[0],"base64"));
const debt=BigInt(Math.floor(micros/2)),margin=BigInt(micros)-debt,interest=(debt+99n)/100n;
assert.equal(post.readBigUInt64LE(80)-pre.data.readBigUInt64LE(80),debt);
assert.equal(pre.data.readBigUInt64LE(72)-post.readBigUInt64LE(72),margin);
assert.equal(liquid.data.readBigUInt64LE(64)-balance.readBigUInt64LE(64),BigInt(micros));
assert.equal(loan.readBigUInt64LE(121),margin);
assert.equal(loan.readBigUInt64LE(137),interest);
const assets=pre.data.readBigUInt64LE(72),shares=pre.data.readBigUInt64LE(88);
assert.equal(lp.data.readBigUInt64LE(72)-remaining.readBigUInt64LE(72),((margin+interest)*shares+assets-1n)/assets);
assert.ok(post.readBigUInt64LE(72)*shares>assets*post.readBigUInt64LE(88));
assert.equal(locked.readBigUInt64LE(64),BigInt(quantity)*1000000n);
assert.equal(await rpc.getAccountInfo(position),null);
console.log("RPC simulation only. Pool, shares, cash, debt, escrow and interest verified.",{micros,margin,debt,interest});
