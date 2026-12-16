import { createHash } from "node:crypto";
import { Connection, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { decimalUsdc } from "./lending.ts";
import type { SmartAction } from "./smart-wallet.ts";

const PROGRAM = new PublicKey("2SA95A2LaKELTXoBTgsLc3cEcQ2ugfVwnTVhZmX7t4vL");
const USDC = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ASSOCIATED = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const pda = (seed: string, owner?: PublicKey) => PublicKey.findProgramAddressSync(
  [Buffer.from(seed), ...(owner ? [owner.toBuffer()] : [])], PROGRAM,
);
const [CONFIG] = pda("CONFIG");
const ROOT = SystemProgram.programId;
const discriminator = (name: string) => createHash("sha256").update(name).digest().subarray(0, 8);
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
const ata = (owner: PublicKey, mint = USDC) => PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN.toBuffer(), mint.toBuffer()], ASSOCIATED)[0];

export class SmartWalletError extends Error {}

export function devnet() {
  return new Connection(process.env.SOLANA_DEVNET_RPC_URL?.trim() || "https://api.devnet.solana.com", {
    commitment: "confirmed", disableRetryOnRateLimit: true,
    fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(9500) }),
  });
}

function units(account: Awaited<ReturnType<Connection["getAccountInfo"]>>, owner: PublicKey, mint = USDC) {
  if (!account) return 0n;
  if (!account.owner.equals(TOKEN) || account.data.length < 165 ||
    !account.data.subarray(0, 32).equals(mint.toBuffer()) ||
    !account.data.subarray(32, 64).equals(owner.toBuffer())) {
    throw new SmartWalletError("Unexpected Devnet USDC account.");
  }
  return account.data.readBigUInt64LE(64);
}

async function walletState(owner: PublicKey, rpc: Connection) {
  const [wallet] = pda("SMART_WALLET", owner);
  const [bank, bankBump] = pda("BANK_SMART_WALLET", owner);
  const ownerAta = ata(owner);
  const bankAta = ata(bank);
  const [program, config, state, bankAccount, funding, balance] =
    await rpc.getMultipleAccountsInfo([PROGRAM, CONFIG, wallet, bank, ownerAta, bankAta]);
  if (!program?.executable || !config?.owner.equals(PROGRAM) || config.data.length < 144 ||
      !config.data.subarray(0, 8).equals(discriminator("account:Config")) ||
      !config.data.subarray(104, 136).equals(USDC.toBuffer())) {
    throw new SmartWalletError("Smart Wallet Devnet configuration is unavailable.");
  }
  if (state && (!state.owner.equals(PROGRAM) || state.data.length < 74 ||
      !state.data.subarray(0, 8).equals(discriminator("account:SmartWallet")) ||
      !state.data.subarray(8, 40).equals(owner.toBuffer()) ||
      state.data[73] !== bankBump || !bankAccount?.owner.equals(ROOT))) {
    throw new SmartWalletError("Unexpected Smart Wallet account.");
  }
  const feeWallet = new PublicKey(config.data.subarray(72, 104));
  return { wallet, bank, ownerAta, bankAta, feeWallet, initialized: Boolean(state),
    funding: units(funding, owner), balance: units(balance, bank), fee: config.data.readBigUInt64LE(136) };
}

export async function readSmartWallet(owner: PublicKey) {
  const state = await walletState(owner, devnet());
  return { owner: owner.toBase58(), address: state.bank.toBase58(), initialized: state.initialized,
    usdc: decimalUsdc(state.balance), fundingUsdc: decimalUsdc(state.funding), setupFee: decimalUsdc(state.fee) };
}

function createAta(payer: PublicKey, owner: PublicKey, address = ata(owner), mint = USDC) {
  return new TransactionInstruction({ programId: ASSOCIATED, data: Buffer.from([1]),
    keys: [meta(payer, true, true), meta(address, true), meta(owner), meta(mint), meta(ROOT), meta(TOKEN)] });
}

function transfer(from: PublicKey, to: PublicKey, signer: PublicKey, amount: bigint) {
  const data = Buffer.alloc(10);
  data[0] = 12; // SPL TransferChecked
  data.writeBigUInt64LE(amount, 1);
  data[9] = 6;
  return new TransactionInstruction({ programId: TOKEN, data,
    keys: [meta(from, true), meta(USDC), meta(to, true), meta(signer, false, true)] });
}

function withdrawThroughWallet(owner: PublicKey, wallet: PublicKey, transferIx: TransactionInstruction) {
  // The deployed wallet forwards its PDA signer with writable privileges.
  const accounts = transferIx.keys.map((key) => ({ ...key, isWritable: key.isWritable || key.isSigner }));
  const args = Buffer.alloc(4 + accounts.length * 34 + 4);
  args.writeUInt32LE(accounts.length);
  accounts.forEach((key, index) => {
    const offset = 4 + index * 34;
    key.pubkey.toBuffer().copy(args, offset);
    args[offset + 32] = Number(key.isSigner);
    args[offset + 33] = Number(key.isWritable);
  });
  args.writeUInt32LE(transferIx.data.length, args.length - 4);
  return new TransactionInstruction({ programId: PROGRAM,
    data: Buffer.concat([discriminator("global:execute_instruction"), TOKEN.toBuffer(), args, transferIx.data]),
    keys: [meta(wallet), meta(owner, true, true), ...accounts.map((key) => ({ ...key, isSigner: false })), meta(TOKEN)] });
}

export async function prepareSmartWallet(owner: PublicKey, action: SmartAction, amount: bigint | null, expectedFee: bigint | null) {
  const rpc = devnet();
  const state = await walletState(owner, rpc);
  const { wallet, bank, bankAta, ownerAta, feeWallet, fee } = state;
  const instructions: TransactionInstruction[] = [];
  if (action === "create") {
    if (state.initialized) throw new SmartWalletError("This Smart Wallet already exists.");
    if (fee !== expectedFee || fee > state.funding) throw new SmartWalletError("The setup fee or funding balance changed. Refresh and try again.");
    const feeAta = ata(feeWallet);
    instructions.push(createAta(owner, owner), createAta(owner, feeWallet), new TransactionInstruction({
      programId: PROGRAM, data: discriminator("global:init_smart_wallet"),
      keys: [meta(CONFIG), meta(wallet, true), meta(bank, true), meta(feeWallet), meta(feeAta, true), meta(ownerAta, true),
        meta(owner, true, true), meta(USDC, true), meta(TOKEN), meta(ROOT)],
    }));
  } else {
    if (!state.initialized || amount === null || amount <= 0n) throw new SmartWalletError("Create your Smart Wallet and enter a positive amount.");
    if (amount > (action === "fund" ? state.funding : state.balance)) throw new SmartWalletError("The amount exceeds the available Devnet balance.");
    if (action === "fund") {
      instructions.push(createAta(owner, bank, bankAta), transfer(ownerAta, bankAta, owner, amount));
    } else {
      instructions.push(createAta(owner, owner), withdrawThroughWallet(owner, wallet, transfer(bankAta, ownerAta, bank, amount)));
    }
  }
  const { blockhash } = await rpc.getLatestBlockhash();
  const transaction = new VersionedTransaction(new TransactionMessage({
    payerKey: owner, recentBlockhash: blockhash, instructions,
  }).compileToLegacyMessage());
  const { value } = await rpc.simulateTransaction(transaction, { sigVerify: false, commitment: "confirmed" });
  if (value.err) throw new SmartWalletError("Devnet could not simulate this transaction. Check your test SOL and Devnet USDC balances.");
  return { transaction: Buffer.from(transaction.serialize()).toString("base64"), version: "legacy" as const };
}

export { USDC, TOKEN, ROOT, ata, units, discriminator, meta, createAta, transfer };
