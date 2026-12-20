import { createHash, createPublicKey, randomBytes, randomUUID, verify } from "node:crypto";
import bs58 from "bs58";
import type postgres from "postgres";

export class WalletError extends Error {}
function key(address: unknown) {
  if (typeof address !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address))
    throw new WalletError("Invalid Solana address.");
  const bytes = bs58.decode(address);
  if (bytes.length !== 32 || bs58.encode(bytes) !== address) throw new WalletError("Invalid Solana address.");
  return createPublicKey({
    format: "jwk",
    key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(bytes).toString("base64url") },
  });
}
function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export async function challenge(db: postgres.Sql, origin: string, address: string) {
  key(address);
  const nonce = randomBytes(32).toString("hex");
  const message = [
    new URL(origin).host + " wants you to sign in with your Solana account:",
    address,
    "",
    "Sign in to BunnyWallet Trader Studio. This does not authorize transactions or transfers.",
    "",
    "URI: " + origin,
    "Version: 1",
    "Nonce: " + nonce,
    "Issued At: " + new Date().toISOString(),
  ].join("\n");
  await db`delete from login_challenges where expires<=now()`;
  await db`delete from wallet_sessions where expires<=now()`;
  await db`insert into login_challenges values(${nonce},${address},${origin},${message},now()+interval '3 minutes')`;
  return { message, nonce };
}
export async function signIn(
  db: postgres.Sql,
  origin: string,
  address: string,
  nonce: string,
  signature: string,
) {
  const publicKey = key(address);
  if (
    typeof nonce !== "string" ||
    typeof signature !== "string" ||
    !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)
  )
    throw new WalletError("Invalid signature.");
  const [row] =
    await db`delete from login_challenges where nonce=${nonce} and address=${address} and origin=${origin} and expires>now() returning message`;
  if (!row || !verify(null, Buffer.from(row.message), publicKey, bs58.decode(signature)))
    throw new WalletError("Verification failed. Sign a new message.");
  const token = randomBytes(32).toString("hex");
  const session = await db.begin(async (q) => {
    const subject = "solana:" + address;
    const id = randomUUID();
    const [member] = await q`insert into members(id,auth_subject,handle)
    values(${id},${subject},${"trader_" + randomBytes(8).toString("hex")})
    on conflict(auth_subject) do update set auth_subject=excluded.auth_subject returning id`;
    const [created] =
      await q`insert into wallet_sessions values(${digest(token)},${member.id},${origin},now()+interval '24 hours') returning expires`;
    return { expires: new Date(created.expires).getTime() };
  });
  return { token, ...session };
}
export async function sessionDetails(
  db: postgres.Sql,
  origin: string,
  address: string,
  token: string,
  logout = false,
) {
  if (typeof address !== "string" || !token || !/^[a-f0-9]{64}$/.test(token))
    throw new WalletError("Verify your wallet to continue.");
  const hash = digest(token);
  const [session] = await db`select m.id,s.expires from wallet_sessions s join members m on m.id=s.member
 where s.digest=${hash} and s.origin=${origin} and s.expires>now() and m.auth_subject=${"solana:" + address}`;
  if (!session) throw new WalletError("Session expired or wallet changed.");
  if (logout) await db`delete from wallet_sessions where digest=${hash}`;
  return { user: session.id as string, expires: new Date(session.expires).getTime() };
}
export async function resolveSession(
  db: postgres.Sql,
  origin: string,
  address: string,
  token: string,
  logout = false,
) {
  return (await sessionDetails(db, origin, address, token, logout)).user;
}
