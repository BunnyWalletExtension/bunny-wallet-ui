import { PublicKey, VersionedTransaction, Connection } from "@solana/web3.js";
import { Buffer } from "buffer";
export type FeeAsset = "USDC" | "USDT" | "WSOL";
export type FeePolicy = { asset: FeeAsset; maxFeeUnits: string };
export type ActionSummary = {
  action: string;
  asset?: string;
  amount?: string;
  to?: string;
  protocol?: string;
  funding?: {
    fromEarn?: string;
    fromSmartWallet?: string;
    estimatedEarnFee?: string;
    asset?: string;
    earnFeeBps?: number;
    protocol?: string | null;
  };
  trade?: {
    inputAsset: string;
    outputAsset: string;
    inputAmount: string;
    outputAmount: string;
    minimumReceived: string;
    slippageBps: number;
    provider: string;
  };
  assets?: { asset: string; units: string; decimals: number }[];
  programs?: string[];
};
export type SponsoredQuote = {
  summary?: ActionSummary;
  revision?: number;
  hardExpiresAt?: number;
  id: string;
  owner: string;
  sponsor: string;
  feeAsset: FeeAsset;
  feeUnits: string;
  networkFeeLamports: string;
  rentLamports: string;
  expiresAt: number;
  transaction: string;
  blockhash: string;
  lastValidBlockHeight: number;
  request: Record<string, unknown>;
  network: string;
  feeFunding?: {
    fromEarn?: string;
    fromBank?: string;
    maxAdditionalEarnFee?: string;
    mergedWithAction?: boolean;
  };
  pricing: { source: string; solUsdMicros: string };
};
export const feeCap = (asset: FeeAsset) =>
  asset === "WSOL" ? "50000000" : "5000000";
export const feeText = (units: string, asset: FeeAsset) =>
  `${(Number(units) / 10 ** (asset === "WSOL" ? 9 : 6)).toLocaleString(
    "en-US",
    { maximumFractionDigits: asset === "WSOL" ? 9 : 6 }
  )} ${asset === "WSOL" ? "wSOL" : asset}`;
const tokenProgram = new PublicKey(
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
  ),
  associated = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const mints = {
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  WSOL: "So11111111111111111111111111111111111111112",
};
const canonical = (value: unknown): string =>
  JSON.stringify(
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => [k, JSON.parse(canonical(v))])
        )
      : value
  );
export async function validateSponsoredQuote(
  q: SponsoredQuote,
  owner: PublicKey,
  request: Record<string, unknown>,
  policy: FeePolicy,
  config: { enabled: boolean; sponsor: string },
  rpc: Connection
) {
  if (Date.now() >= q.expiresAt)
    throw Error("Fee quote expired. Review again.");
  if (
    !config.enabled ||
    q.network !== "local-surfpool" ||
    q.owner !== owner.toBase58() ||
    q.sponsor !== config.sponsor ||
    q.feeAsset !== policy.asset ||
    !/^\d{1,20}$/.test(q.feeUnits) ||
    BigInt(q.feeUnits) <= 0n ||
    BigInt(q.feeUnits) > BigInt(policy.maxFeeUnits) ||
    !Number.isFinite(q.expiresAt) ||
    Date.now() >= q.expiresAt ||
    canonical(q.request) !== canonical(request)
  )
    throw Error("Sponsored fee or action changed. Review again.");
  const tx = VersionedTransaction.deserialize(
      Buffer.from(q.transaction, "base64")
    ),
    msg = tx.message;
  if (
    msg.header.numRequiredSignatures !== 2 ||
    !msg.staticAccountKeys[0].equals(new PublicKey(config.sponsor)) ||
    !msg.staticAccountKeys[1].equals(owner) ||
    msg.recentBlockhash !== q.blockhash ||
    !(await rpc.isBlockhashValid(q.blockhash)).value
  )
    throw Error("Unexpected sponsor, signer or local blockhash");
  const tables = await Promise.all(
      msg.addressTableLookups.map(async (l) => {
        const t = (await rpc.getAddressLookupTable(l.accountKey)).value;
        if (!t) throw Error("Missing sponsored lookup table");
        return t;
      })
    ),
    keys = msg.getAccountKeys({ addressLookupTableAccounts: tables }),
    last = msg.compiledInstructions[msg.compiledInstructions.length - 1],
    mint = new PublicKey(mints[policy.asset]);
  const ata = (authority: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [authority.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()],
      associated
    )[0];
  if (
    !last ||
    !keys.get(last.programIdIndex)?.equals(tokenProgram) ||
    last.data.length !== 9 ||
    last.data[0] !== 3 ||
    Buffer.from(last.data).readBigUInt64LE(1) !== BigInt(q.feeUnits) ||
    !keys.get(last.accountKeyIndexes[0])?.equals(ata(owner)) ||
    !keys
      .get(last.accountKeyIndexes[1])
      ?.equals(ata(new PublicKey(config.sponsor))) ||
    !keys.get(last.accountKeyIndexes[2])?.equals(owner)
  )
    throw Error("Token fee recipient or amount does not match review");
  return tx;
}
