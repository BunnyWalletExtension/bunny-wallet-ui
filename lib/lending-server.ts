import { Connection, PublicKey, VersionedTransaction } from "@solana/web3.js";
import { decimalUsdc, KAMINO_VAULT, lenders, USDC_MINT, type Lender, type LendingAction, type LiveLending } from "./lending.ts";

const JUPITER_API = "https://api.jup.ag/lend/v1/earn";
const KAMINO_API = "https://api.kamino.finance";
const JUPITER_SHARES = "9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D";
const KAMINO_SHARES = "7D8C5pDFxug58L9zkwK7bCiDg4kD4AygzbcZUmf5usHS";
const ASSOCIATED_TOKEN = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const programs = {
  jupiter: "jup3YeL8QhtSx1e253b2FDvsMNC87fDrgQZivbrndc9",
  kamino: "KvauGMspG5k6rtzrqqn7WNn3oZdyKqLKwK2XWQ8FLjd",
};
const DEPOSIT_DISCRIMINATOR = "f223c68952e1f2b6";
const WITHDRAW_DISCRIMINATOR = "b712469c946da122";
const WITHDRAW_FROM_AVAILABLE_DISCRIMINATOR = "1383709baadc2239";
const REDEEM_ALL = decimalUsdc((1n << 64n) - 1n);

export function solana() {
  return new Connection(process.env.SOLANA_MAINNET_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com", {
    commitment: "confirmed", disableRetryOnRateLimit: true,
    fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(9500) }),
  });
}

export function mainnetWallet(input: unknown) {
  if (typeof input !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input)) return null;
  try {
    const key = new PublicKey(input);
    return PublicKey.isOnCurve(key.toBytes()) ? key : null;
  } catch {
    return null;
  }
}

function ata(owner: PublicKey, mint: string) {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN.toBuffer(), new PublicKey(mint).toBuffer()], ASSOCIATED_TOKEN)[0];
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8500) });
  if (!response.ok) throw new Error(`Lending API returned HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

function jupiterHeaders(post = false) {
  const headers: Record<string, string> = post ? { "content-type": "application/json" } : {};
  const key = process.env.JUPITER_API_KEY?.trim();
  if (key) headers["x-api-key"] = key;
  return headers;
}

type JupiterToken = { address: string; assetAddress: string; supplyRate: string };
type KaminoMetrics = { apyActual: string; tokensPerShare: string };

function cacheMarketData<T>(load: () => Promise<T>) {
  let recent: { request: Promise<T>; expires: number } | undefined;
  return () => {
    if (recent && recent.expires > Date.now()) return recent.request;
    const request = load().catch((error) => {
      if (recent?.request === request) recent = undefined;
      throw error;
    });
    recent = { request, expires: Date.now() + 30_000 };
    return request;
  };
}

function decimal(value: string) {
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Unexpected lending API amount");
  return value;
}

function baseRate(value: string, units: number) {
  const rate = Number(decimal(value)) / units;
  if (!Number.isFinite(rate)) throw new Error("Unexpected lending API rate");
  return { baseRate: rate, observedAt: Date.now() };
}

const jupiterRate = cacheMarketData(async () => {
  const tokens = await json<JupiterToken[]>(`${JUPITER_API}/tokens`, { headers: jupiterHeaders() });
  const pool = tokens.find(({ address, assetAddress }) => address === JUPITER_SHARES && assetAddress === USDC_MINT);
  if (!pool) throw new Error("Jupiter USDC pool unavailable");
  return baseRate(pool.supplyRate, 10_000);
});

const kaminoMetrics = cacheMarketData(async () => {
  const metrics = await json<KaminoMetrics>(`${KAMINO_API}/kvaults/vaults/${KAMINO_VAULT}/metrics`);
  return { ...metrics, rate: baseRate(metrics.apyActual, 1) };
});

async function jupiterPosition(wallet: PublicKey) {
  const owner = wallet.toBase58();
  const positions = await json<{ token: JupiterToken; ownerAddress: string; underlyingAssets: string }[]>(
    `${JUPITER_API}/positions?users=${owner}`, { headers: jupiterHeaders() },
  );
  const position = positions.find((item) => item.ownerAddress === owner &&
    item.token.address === JUPITER_SHARES && item.token.assetAddress === USDC_MINT);
  return { usdc: position ? decimalUsdc(BigInt(position.underlyingAssets)) : "0" };
}

async function kaminoPosition(wallet: PublicKey, metrics: Promise<KaminoMetrics>) {
  const [positions, pool] = await Promise.all([
    json<{ vaultAddress: string; unstakedShares: string; stakedShares: string }[]>(
      `${KAMINO_API}/kvaults/users/${wallet.toBase58()}/positions`,
    ), metrics,
  ]);
  const position = positions.find(({ vaultAddress }) => vaultAddress === KAMINO_VAULT);
  if (!position) return { usdc: "0", stakedShares: "0" };
  const [shares, price] = [decimal(position.unstakedShares), decimal(pool.tokensPerShare)];
  // This is an estimate for display. Kamino constructs the redeem-all instruction from shares.
  const value = Number(shares) * Number(price);
  if (!Number.isFinite(value)) throw new Error("Kamino position is unavailable");
  return { usdc: value.toFixed(6), stakedShares: decimal(position.stakedShares) };
}

async function walletBalance(wallet: PublicKey) {
  const { value } = await solana().getParsedAccountInfo(ata(wallet, USDC_MINT));
  if (!value) return "0";
  if (!("parsed" in value.data) || !value.owner.equals(TOKEN)) throw new Error("USDC account is unavailable");
  const info = value.data.parsed.info;
  if (info.mint !== USDC_MINT || info.owner !== wallet.toBase58()) throw new Error("Unexpected USDC account");
  return decimalUsdc(BigInt(info.tokenAmount.amount));
}

export async function liveLending(wallet?: PublicKey): Promise<LiveLending> {
  const metrics = kaminoMetrics();
  const optional = <T,>(value: Promise<T>) => value.catch(() => null);
  const [jupiter, kamino, available, jupiterUser, kaminoUser] = await Promise.all([
    optional(jupiterRate()), optional(metrics.then(({ rate }) => rate)),
    wallet ? optional(walletBalance(wallet)) : null,
    wallet ? optional(jupiterPosition(wallet)) : null,
    wallet ? optional(kaminoPosition(wallet, metrics)) : null,
  ]);
  const rates = { jupiter, kamino };
  return wallet ? { rates, wallet: wallet.toBase58(), available, positions: { jupiter: jupiterUser, kamino: kaminoUser } } : { rates };
}

export async function idleLendingSnapshot(wallet: PublicKey): Promise<LiveLending> {
  const [available, jupiter, kamino] = await Promise.all([
    walletBalance(wallet),
    jupiterRate().catch(() => null),
    kaminoMetrics().then(({ rate }) => rate).catch(() => null),
  ]);
  return { wallet: wallet.toBase58(), available, rates: { jupiter, kamino } };
}

export class LendingUnavailable extends Error {}

async function checkTransaction(transaction: VersionedTransaction, provider: Lender, action: LendingAction,
  wallet: PublicKey, amount: bigint | null, rpc: Connection) {
  const { message } = transaction;
  function reject(): never {
    throw new LendingUnavailable("The provider returned an unexpected transaction. Refresh and try again.");
  }
  if (message.header.numRequiredSignatures !== 1 || !message.staticAccountKeys[0]?.equals(wallet) ||
      transaction.signatures.some((signature) => signature.some(Boolean))) reject();

  const tables = await Promise.all(message.addressTableLookups.map(async ({ accountKey }) => {
    const { value } = await rpc.getAddressLookupTable(accountKey);
    return value ?? reject();
  }));
  const keys = message.getAccountKeys({ addressLookupTableAccounts: tables });
  const shareMint = provider === "jupiter" ? JUPITER_SHARES : KAMINO_SHARES;
  const usdcAccount = ata(wallet, USDC_MINT).toBase58();
  const shareAccount = ata(wallet, shareMint).toBase58();
  const deposit = action === "deposit";
  const redeemAll = provider === "kamino" && !deposit;
  const expectedAccounts = provider === "jupiter"
    ? deposit ? { 1: usdcAccount, 2: shareAccount, 3: USDC_MINT, 6: shareMint }
      : { 1: shareAccount, 2: usdcAccount, 5: USDC_MINT, 6: shareMint }
    : deposit ? { 1: KAMINO_VAULT, 3: USDC_MINT, 5: shareMint, 6: usdcAccount, 7: shareAccount }
      : { 1: KAMINO_VAULT, 5: usdcAccount, 6: USDC_MINT, 7: shareAccount, 8: shareMint };
  const operations = deposit ? [DEPOSIT_DISCRIMINATOR] : redeemAll
    ? [WITHDRAW_DISCRIMINATOR, WITHDRAW_FROM_AVAILABLE_DISCRIMINATOR] : [WITHDRAW_DISCRIMINATOR];
  let lendingInstructions = 0;
  for (const instruction of message.compiledInstructions) {
    const program = keys.get(instruction.programIdIndex)?.toBase58();
    const addresses = instruction.accountKeyIndexes.map((index) => keys.get(index)?.toBase58());
    const data = Buffer.from(instruction.data);
    if (program === ASSOCIATED_TOKEN.toBase58()) {
      const expected = addresses[3] === USDC_MINT ? usdcAccount : addresses[3] === shareMint ? shareAccount : null;
      if (addresses[0] !== wallet.toBase58() || addresses[2] !== wallet.toBase58() || !expected ||
          addresses[1] !== expected || addresses[5] !== TOKEN.toBase58() ||
          data.toString("hex") !== "01") reject();
      continue;
    }
    if (program === TOKEN.toBase58() && redeemAll && data.toString("hex") === "09") {
      // Kamino can close the empty share ATA and return its rent to the signer.
      if (addresses[0] !== shareAccount || addresses[1] !== wallet.toBase58() ||
          addresses[2] !== wallet.toBase58() || addresses.length !== 3) reject();
      continue;
    }
    if (program !== programs[provider] || addresses[0] !== wallet.toBase58() ||
        !Object.entries(expectedAccounts).every(([index, address]) => addresses[Number(index)] === address) ||
        data.length !== 16 || !operations.includes(data.subarray(0, 8).toString("hex"))) reject();
    const quantity = data.readBigUInt64LE(8);
    if (redeemAll ? quantity === 0n : quantity !== amount) reject();
    lendingInstructions++;
  }
  if (lendingInstructions < 1 || (!redeemAll && lendingInstructions !== 1)) reject();
}

export async function prepareLending(provider: Lender, action: LendingAction, wallet: PublicKey, amount: bigint | null) {
  const signer = wallet.toBase58();
  const redeemAll = action === "withdraw" && provider === "kamino";
  if (action === "deposit" && (amount ?? 0n) < lenders[provider].minimum) {
    throw new LendingUnavailable(`Enter at least ${decimalUsdc(lenders[provider].minimum)} USDC for this deposit.`);
  }
  if (redeemAll) {
    const position = await kaminoPosition(wallet, kaminoMetrics());
    if (Number(position.stakedShares) > 0 || Number(position.usdc) <= 0) {
      throw new LendingUnavailable("Redeem a wallet-held Kamino position here. Manage staked positions on Kamino.");
    }
  }
  const url = provider === "jupiter" ? `${JUPITER_API}/${action}` : `${KAMINO_API}/ktx/kvault/${action}`;
  const body = provider === "jupiter"
    ? { signer, asset: USDC_MINT, amount: amount?.toString() }
    : { wallet: signer, kvault: KAMINO_VAULT, amount: amount === null ? REDEEM_ALL : decimalUsdc(amount),
      ...(action === "deposit" ? { skipFarm: true } : {}) };
  const result = await json<{ transaction: string }>(url, { method: "POST",
    headers: provider === "jupiter" ? jupiterHeaders(true) : { "content-type": "application/json" },
    body: JSON.stringify(body) });
  const transaction = VersionedTransaction.deserialize(Buffer.from(result.transaction, "base64"));
  const rpc = solana();
  await checkTransaction(transaction, provider, action, wallet, amount, rpc);
  const simulation = await rpc.simulateTransaction(transaction, {
    sigVerify: false, commitment: "confirmed",
    accounts: redeemAll ? { encoding: "base64", addresses: [ata(wallet, KAMINO_SHARES).toBase58()] } : undefined,
  });
  if (simulation.value.err) {
    throw new LendingUnavailable("Solana could not simulate this transaction. Check your USDC, SOL for fees and the vault's withdrawal availability.");
  }
  if (redeemAll) {
    const [shares] = simulation.value.accounts ?? [];
    const accountData = shares && Buffer.from(shares.data[0], "base64");
    const closed = shares === null || shares?.lamports === 0;
    const redeemed = shares?.owner === TOKEN.toBase58() && accountData && accountData.length >= 72 &&
      accountData.readBigUInt64LE(64) === 0n;
    if (!closed && !redeemed) {
      throw new LendingUnavailable("The Kamino vault could not redeem the full wallet position in this transaction. Check available liquidity on Kamino.");
    }
  }
  return { transaction: result.transaction, version: transaction.version };
}
