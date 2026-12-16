import { readFile } from "node:fs/promises";
import { Keypair, SYSVAR_CLOCK_PUBKEY, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { poolApr } from "./vault-apr.ts";
import { decimalUsdc } from "./lending.ts";
import { devnet, USDC, TOKEN, ROOT, ata, units, discriminator, meta, createAta } from "./smart-wallet-server.ts";
import type { BunnyPool } from "./bunny-pool.ts";

export const devnetOracle = process.env.BUNNY_VAULT_DEVNET_ORACLE ||
  (process.env.VERCEL ? "F7j1mwrkEo2Ssysmmuv8cwy6WCwG9umyfCp8iXpQ9qi8" : undefined);
const programId = new PublicKey("24kNVC7KhZeGbHXMB4JkDaw19EoCW6kNArDaoE4YzVZz");
export const pda = (prefix: string, ...keys: PublicKey[]) => PublicKey.findProgramAddressSync(
  [Buffer.from(prefix), ...keys.map(key => key.toBuffer())], programId)[0];

export async function bunnyPool(owner?: PublicKey, request?: { action: "deposit" | "withdraw"; amount: bigint; pool: string }, mint = USDC) {
  const oracle = new PublicKey(devnetOracle!);
  const pool = pda("pool", mint, oracle);
  const cash = pda("cash", pool);
  const wallet = pda("wallet", pool, owner ?? ROOT);
  const vault = pda("vault", wallet);
  const rpc = devnet();
  const [state, user, idle, funding] = await rpc.getMultipleAccountsInfo(owner ? [pool, wallet, vault, ata(owner,mint)] : [pool]);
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
  const free = assets - loans;
  const lp = user && shares ? user.data.readBigUInt64LE(72) * assets / shares : 0n;
  const uninvested = idle ? units(idle, wallet,mint) : 0n;
  const balance = funding && owner ? units(funding, owner,mint) : 0n;
  const withdrawable = uninvested + (lp < free ? lp : free);
  if (!request) {
    const history = poolApr(state.data, Date.now());
    return { pool: pool.toBase58(), owner: owner?.toBase58() ?? "", assets: decimalUsdc(assets), loans: decimalUsdc(loans),
      liquid: decimalUsdc(free), balance: decimalUsdc(balance), claim: decimalUsdc(uninvested + lp),
      withdrawable: decimalUsdc(withdrawable), history } satisfies BunnyPool;
  }
  const deposit = request.action === "deposit";
  if (!owner || request.pool !== pool.toBase58() || request.amount <= 0n ||
    request.amount > (deposit ? balance : withdrawable)) throw new Error("Review balances");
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

// Read this wallet's isolated borrows separately so a risk RPC failure cannot block withdrawals.
export async function bunnyHealth(owner: PublicKey, mint = USDC) {
  const rpc = devnet();
  const pool = pda("pool", mint, new PublicKey(devnetOracle!));
  const wallet = pda("wallet", pool, owner);
  const accounts = await rpc.getProgramAccounts(programId, {
    filters: [{dataSize:159}, {memcmp:{offset:8, bytes:wallet.toBase58()}}, {memcmp:{offset:145, bytes:"1"}}],
    withContext:true,
  });
  const keys = accounts.value.map(({pubkey,account:{data}}) => {
    if (!data.subarray(0,8).equals(discriminator("account:Position"))) throw new Error("Unknown position");
    return [pubkey,new PublicKey(data.subarray(40,72))];
  });
  const positions = [];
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
      if (p[145]) continue;
      positions.push({
        id:key.toBase58(), market:market.toBase58(), yes:!!p[112], face:p.readBigUInt64LE(113).toString(),
        debt:p.readBigUInt64LE(129).toString(), opened:Number(p.readBigInt64LE(147)),
        close:Number(m.readBigInt64LE(72)), resolved:!!m[80], yesBps:m.readUInt16LE(81),
        observed:Number(m.readBigInt64LE(83)), now,
      });
    }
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
