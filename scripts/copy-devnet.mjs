// Explicit local CLI only. No signing keys are loaded by the web app.
import { createRequire } from "node:module";
import { createPrivateKey } from "node:crypto";
import { homedir } from "node:os";
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const vaultRequire = createRequire(new URL("../../bunny-vault/package.json", import.meta.url));
const { web3: w, Program, BN } = vaultRequire("@coral-xyz/anchor"),
  spl = vaultRequire("@solana/spl-token");
const rpc = new w.Connection(w.clusterApiUrl("devnet"), "confirmed");
const program = new Program(vaultRequire("./target/idl/bunny_vault.json"), { connection: rpc });
const step = process.argv[2];
assert(
  ["open", "close", "withdraw", "roundtrip", "verify"].includes(step),
  "Specify open, close, withdraw or roundtrip",
);
assert.equal(program.programId.toBase58(), "24kNVC7KhZeGbHXMB4JkDaw19EoCW6kNArDaoE4YzVZz");
assert.equal(await rpc.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const home = homedir(),
  dir = home + "/.bunny-pg/devnet-copy";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const lead = w.Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(home + "/.config/solana/id.json", "utf8"))),
);
const copy = w.Keypair.fromSeed(
  Buffer.from(
    createPrivateKey(readFileSync(home + "/.bunny-pg/paper-copier-9qi8.pem")).export({ format: "jwk" }).d,
    "base64url",
  ),
);
assert.equal(String(lead.publicKey), "F7j1mwrkEo2Ssysmmuv8cwy6WCwG9umyfCp8iXpQ9qi8");
assert.equal(String(copy.publicKey), "9fN7puHFjLVw9CdZncxxXPud3AHoNYqEQJSWqM6AVrke");
const file = fileURLToPath(new URL("../output/devnet-copy.json", import.meta.url));
mkdirSync(new URL("../output/", import.meta.url), { recursive: true });
let state = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
function save() {
  writeFileSync(file + ".tmp", JSON.stringify(state, null, 2));
  renameSync(file + ".tmp", file);
}
if (!state || (state.complete && step !== "verify")) {
  assert(step === "open" || step === "roundtrip", "No active run");
  const mint = w.Keypair.generate(),
    maker = w.Keypair.generate();
  writeFileSync(
    dir + "/" + mint.publicKey + ".json",
    JSON.stringify([[...mint.secretKey], [...maker.secretKey]]),
    { mode: 0o600, flag: "wx" },
  );
  state = {
    mint: String(mint.publicKey),
    lead: String(lead.publicKey),
    copier: String(copy.publicKey),
    transactions: [],
    complete: false,
  };
  save();
}
assert.match(state.mint, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
const [mintKey, maker] = JSON.parse(readFileSync(dir + "/" + state.mint + ".json", "utf8")).map((k) =>
  w.Keypair.fromSecretKey(Uint8Array.from(k)),
);
const mint = mintKey.publicKey;
assert.equal(String(mint), state.mint);
const pda = (name, ...parts) =>
  w.PublicKey.findProgramAddressSync(
    [Buffer.from(name), ...parts.map((p) => (p.toBuffer ? p.toBuffer() : p))],
    program.programId,
  )[0];
const pool = pda("pool", mint, lead.publicKey),
  cash = pda("cash", pool),
  event = mint.toBuffer(),
  market = pda("market", pool, event);
const tokenProgram = spl.TOKEN_PROGRAM_ID,
  systemProgram = w.SystemProgram.programId,
  base = { pool, mint, tokenProgram, systemProgram };
const ata = (k) => spl.getAssociatedTokenAddressSync(mint, k.publicKey);
const makerSource = ata(maker);
function trader(k) {
  const owner = k.publicKey,
    wallet = pda("wallet", pool, owner),
    vault = pda("vault", wallet),
    position = pda("position", wallet, Buffer.alloc(8)),
    escrow = pda("escrow", position);
  return { owner, wallet, vault, position, escrow, source: ata(k) };
}
const a = trader(lead),
  b = trader(copy),
  api = program.methods;
const done = (label) => state.transactions.some((t) => t.label === label);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function confirmPending() {
  const { label, signature, lastValidBlockHeight } = state.pending;
  for (;;) {
    const status = (await rpc.getSignatureStatus(signature, { searchTransactionHistory: true })).value;
    if (status?.err) {
      delete state.pending;
      save();
      throw Error(JSON.stringify(status.err));
    }
    if (["confirmed", "finalized"].includes(status?.confirmationStatus)) break;
    if (!status && (await rpc.getBlockHeight()) > lastValidBlockHeight)
      throw Error("Expired, check signature " + signature);
    await pause(2000);
  }
  state.transactions.push({ label, signature });
  delete state.pending;
  save();
  console.log("confirmed", label);
}
if (state.pending) await confirmPending();
if (step === "close") assert(done("Copy entry"), "Run open first");
if (step === "withdraw") assert(done("Copy exit"), "Run close first");
if (step === "verify") assert(done("Withdrawal + lead share"), "Incomplete run");
async function send(label, ix, signers = []) {
  if (done(label)) return;
  assert(step !== "verify");
  const tx = new w.Transaction().add(...ix);
  const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash();
  tx.feePayer = lead.publicKey;
  tx.recentBlockhash = blockhash;
  tx.sign(lead, ...signers);
  const signature = await rpc.sendRawTransaction(tx.serialize(), {
    preflightCommitment: "confirmed",
    maxRetries: 4,
  });
  console.log("sent", label, signature);
  state.pending = { label, signature, lastValidBlockHeight };
  save();
  await pause(1600);
  await confirmPending();
}
const ix = (builder, accounts) => builder.accountsStrict(accounts).instruction();
const now = async () => Number((await rpc.getAccountInfo(w.SYSVAR_CLOCK_PUBKEY)).data.readBigInt64LE(32));
if (!done("Test mint")) {
  const rent = await rpc.getMinimumBalanceForRentExemption(spl.MINT_SIZE);
  await send(
    "Test mint",
    [
      w.SystemProgram.createAccount({
        fromPubkey: a.owner,
        newAccountPubkey: mint,
        space: spl.MINT_SIZE,
        lamports: rent,
        programId: tokenProgram,
      }),
      spl.createInitializeMintInstruction(mint, 6, a.owner, null),
      ...[lead, copy, maker].flatMap((k, i) => [
        spl.createAssociatedTokenAccountInstruction(a.owner, ata(k), k.publicKey, mint),
        spl.createMintToInstruction(mint, ata(k), a.owner, [4000000, 4000000, 12000000][i]),
      ]),
      spl.createSetAuthorityInstruction(mint, a.owner, spl.AuthorityType.MintTokens, null),
      w.SystemProgram.transfer({ fromPubkey: a.owner, toPubkey: b.owner, lamports: 12500000 }),
    ],
    [mintKey],
  );
}
if (!done("Test market")) {
  await send("Test market", [
    await ix(api.createPool(), { ...base, cash, oracle: a.owner }),
    await ix(api.createMarket([...event], new BN((await now()) + 86400)), {
      pool,
      market,
      oracle: a.owner,
      systemProgram,
    }),
  ]);
}
async function open(t, label, keys, signal) {
  if (done(label)) return;
  const { owner, wallet, vault, position, escrow, source } = t;
  const face = signal?.face ?? new BN(10000000),
    cost = signal?.margin ?? new BN(4000000);
  assert.equal(face.toNumber(), 10000000);
  assert.equal(cost.toNumber(), 4000000);
  await send(
    label,
    [
      await ix(api.initTrader(), { ...base, owner, wallet, vault }),
      await ix(api.open(new BN(0), signal?.yes ?? true, cost, face, 1, new BN((await now()) + 120)), {
        ...base,
        cash,
        owner,
        wallet,
        position,
        market,
        escrow,
        marginSource: source,
        maker: maker.publicKey,
        makerSource,
      }),
    ],
    [maker, ...keys],
  );
}
await open(a, "Lead entry", []);
const signal = await program.account.position.fetch(a.position);
assert(signal.market.equals(market) && signal.wallet.equals(a.wallet) && signal.direct && signal.yes);
if (!done("Copy entry")) assert(!signal.settled);
await open(b, "Copy entry", [copy], signal);
const copyPos = await program.account.position.fetch(b.position);
assert(
  copyPos.market.equals(market) &&
    copyPos.yes === signal.yes &&
    copyPos.margin.eq(signal.margin) &&
    copyPos.face.eq(signal.face),
);
if (step === "open") process.exit(0);
async function close(t, label, keys, bps) {
  if (done(label)) return;
  const { owner, wallet, vault, position, escrow } = t;
  const settlement = {
    pool,
    wallet,
    vault,
    position,
    market,
    escrow,
    cash,
    makerDest: makerSource,
    tokenProgram,
  };
  await send(
    label,
    [
      await ix(api.exitPosition(bps, new BN((await now()) + 24)), {
        settlement,
        owner,
        maker: maker.publicKey,
      }),
    ],
    [maker, ...keys],
  );
}
await close(a, "Lead exit", [], 5000);
const exit = await program.account.position.fetch(a.position);
assert(exit.settled);
assert.equal(exit.liquidationPrice, 15001);
await close(b, "Copy exit", [copy], exit.liquidationPrice - 10001);
assert((await program.account.position.fetch(b.position)).settled);
if (step === "close") process.exit(0);
const balance = async (addr) => (await spl.getAccount(rpc, addr)).amount;
const withdraw = (t, n) =>
  ix(api.withdraw(new BN(String(n))), {
    owner: t.owner,
    wallet: t.wallet,
    vault: t.vault,
    pool,
    cash,
    destination: t.source,
    tokenProgram,
  });
if (!done("Withdrawal + lead share")) {
  const gross = await balance(b.vault),
    profit = gross - BigInt(copyPos.margin.toString()),
    fee = profit > 0n ? profit / 10n : 0n;
  assert.equal(gross, 5000000n);
  assert.equal(fee, 100000n);
  await send(
    "Withdrawal + lead share",
    [
      await withdraw(a, gross),
      await withdraw(b, gross),
      spl.createTransferCheckedInstruction(b.source, mint, a.source, b.owner, fee, 6),
    ],
    [copy],
  );
}
const balances = await Promise.all(
  [a.source, b.source, a.vault, b.vault, a.escrow, b.escrow, makerSource].map(balance),
);
assert.deepEqual(balances, [5100000n, 4900000n, 0n, 0n, 0n, 0n, 10000000n]);
const status = (
  await rpc.getSignatureStatuses(
    state.transactions.map((t) => t.signature),
    { searchTransactionHistory: true },
  )
).value;
assert(status.every((v) => v && !v.err && ["confirmed", "finalized"].includes(v.confirmationStatus)));
state.finalized = status.every((v) => v.confirmationStatus === "finalized");
state.balances = balances.slice(0, 2).map((n) => Number(n) / 1e6);
const withdrawalTx = await rpc.getParsedTransaction(state.transactions.at(-1).signature, {
  commitment: "confirmed",
  maxSupportedTransactionVersion: 0,
});
const transfer = withdrawalTx?.transaction.message.instructions.find(
  (i) => i.parsed?.type === "transferChecked",
)?.parsed.info;
assert(
  transfer?.source === String(b.source) &&
    transfer.destination === String(a.source) &&
    transfer.mint === String(mint) &&
    transfer.authority === String(b.owner),
);
assert.equal(transfer.tokenAmount.amount, "100000");
state.share = Number(transfer.tokenAmount.uiAmountString);
state.complete = true;
save();
console.log("Verified balances in base units", balances);
