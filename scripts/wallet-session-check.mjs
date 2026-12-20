import { readFile } from "node:fs/promises";
import { sign, generateKeyPairSync, randomUUID } from "node:crypto";
import { homedir, userInfo } from "node:os";
import assert from "node:assert/strict";
import postgres from "postgres";
import bs58 from "bs58";
import { challenge, signIn, resolveSession, sessionDetails } from "../lib/wallet-auth.ts";
import { simulate } from "../lib/social-local.ts";
const schema = "wallet_test_" + randomUUID().replaceAll("-", "");
const opts = {
  host: homedir() + "/.bunny-pg",
  port: 55437,
  user: userInfo().username,
  database: "bunny_wallet_social",
  onnotice: () => {},
};
const root = postgres(opts),
  db = postgres({ ...opts, connection: { search_path: schema } });
const origin = "http://127.0.0.1:3219";
function wallet() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    address: bs58.encode(Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url")),
    sign: (msg) => bs58.encode(sign(null, Buffer.from(msg), privateKey)),
  };
}
const a = wallet(),
  b = wallet();
async function login(w) {
  const c = await challenge(db, origin, w.address);
  const proof = w.sign(c.message);
  const { token } = await signIn(db, origin, w.address, c.nonce, proof);
  await assert.rejects(signIn(db, origin, w.address, c.nonce, proof));
  return { user: await resolveSession(db, origin, w.address, token), token };
}
try {
  await root`create schema ${root(schema)}`;
  for (const file of ["bunny_social.sql", "scripts/social-local.sql"])
    await db.unsafe(await readFile(file, "utf8"));
  const wrong = await challenge(db, origin, a.address);
  await assert.rejects(signIn(db, origin, a.address, wrong.nonce, b.sign(wrong.message)));
  const expired = await challenge(db, origin, a.address);
  await db`update login_challenges set expires=now() where nonce=${expired.nonce}`;
  await assert.rejects(signIn(db, origin, a.address, expired.nonce, a.sign(expired.message)));
  const first = await login(a),
    second = await login(b);
  assert.notEqual(first.user, second.user);
  const restored = await sessionDetails(db, origin, a.address, first.token);
  assert.equal(restored.user, first.user);
  assert(Math.abs(restored.expires - Date.now() - 86400000) < 60000);
  assert.deepEqual(await sessionDetails(db, origin, a.address, first.token), restored);
  await assert.rejects(resolveSession(db, origin, b.address, first.token));
  await assert.rejects(resolveSession(db, origin + "0", a.address, first.token));
  const run = (user, action, params = {}) => simulate(db, { user, action, token: randomUUID(), ...params });
  const state = await run(first.user, "read");
  assert.equal(state.cash, 0);
  for (const key of ["subscriptions", "payouts", "lots", "earnings", "copiers", "markets", "posts"])
    assert.equal(state[key].length, 0);
  await run(first.user, "paperCredit");
  await assert.rejects(run(first.user, "paperCredit"));
  const market = await run(first.user, "market", { title: "Test market", price: 50, topic: "Science" });
  assert.equal(state.strategies.length, 0);
  await assert.rejects(
    run(first.user, "post", { strategy: "first-trade", side: "YES", id: market.markets[0].id }),
    /Register/,
  );
  const lead = await run(first.user, "registerLead", { confirm: true });
  assert.equal(lead.isLead, true);
  const filled = await run(first.user, "post", {
    body: "Test trade",
    strategy: lead.strategies[0].id,
    id: market.markets[0].id,
    price: 50,
    side: "YES",
    qty: 10,
  });
  assert.equal(filled.lots.length, 1);
  const other = await run(second.user, "read");
  assert.equal(other.cash, 0);
  assert.equal(other.lots.length, 0);
  await resolveSession(db, origin, a.address, first.token, true);
  await assert.rejects(resolveSession(db, origin, a.address, first.token));
  const again = await login(a);
  assert.equal(again.user, first.user);
  assert.equal((await run(again.user, "read")).cash, 99500);
  await db`update wallet_sessions set expires=now()`;
  await assert.rejects(resolveSession(db, origin, a.address, again.token));
  console.log("Wallet sessions, expiry, replay, reconnection and isolated paper ledgers OK");
} finally {
  await db.end();
  await root`drop schema ${root(schema)} cascade`;
  await root.end();
}
