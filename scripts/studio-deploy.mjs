// Copy only confirmed Devnet data and public profile fields into a clean Postgres schema.
// No credentials, sessions, simulated ledgers, drafts, or private signer files.
import postgres from "postgres";
import { readFile } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import assert from "node:assert/strict";
import { Connection } from "@solana/web3.js";
const local = postgres({
  host: homedir() + "/.bunny-pg",
  port: 55437,
  user: userInfo().username,
  database: "bunny_wallet_social",
  max: 1,
  onnotice: () => {},
});
const dry = process.argv.includes("--dry-run");
if (!dry && !process.env.DATABASE_URL) throw Error("Missing production database");
const remote = dry
  ? local
  : postgres(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL, {
      ssl: "verify-full",
      prepare: false,
      max: 1,
      onnotice: () => {},
    });
const discard = Error("dry run");
try {
  const tickets =
    await local`select digest,owner_address,market,position,kind,copied_position,signature,confirmed_at,issued_at,share_micros,exit_cents
 from studio_tickets where signature is not null and post_id is null and market in (select market from studio_markets)`;
  assert(tickets.length > 0);
  const rpc = new Connection("https://api.devnet.solana.com", "confirmed");
  assert.equal(await rpc.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
  const markets = await local`select * from studio_markets`;
  const signatures = [...tickets.map((t) => t.signature), ...markets.map((m) => m.created_tx)];
  const statuses = (await rpc.getSignatureStatuses(signatures, { searchTransactionHistory: true })).value;
  assert(statuses.every((s) => s && !s.err && s.confirmationStatus === "finalized"));
  const members =
    await local`select id,auth_subject,handle,avatar,bio,website,location from members where auth_subject in ${local(tickets.map((t) => "solana:" + t.owner_address))}`;
  const ids = members.map((m) => m.id);
  const posts =
    await local`select p.* from posts p join studio_shares s on s.post_id=p.id where s.ticket in ${local(tickets.map((t) => t.digest))} and p.author in ${local(ids)} and p.strategy_id is null and p.prior_post is null`;
  const tables = {
    members,
    lead_registrations: await local`select * from lead_registrations where member in ${local(ids)}`,
    strategies:
      await local`select * from strategies where creator in (select member from lead_registrations) and creator in ${local(ids)}`,
    markets: await local`select * from markets where id in (select market from studio_markets)`,
    quotes: await local`select * from quotes where market in (select market from studio_markets)`,
    studio_markets: markets,
    studio_tickets: tickets,
    posts,
    studio_shares: posts.length
      ? await local`select * from studio_shares where post_id in ${local(posts.map((p) => p.id))}`
      : [],
  };
  await remote
    .begin(async (q) => {
      if (dry) {
        const schema = "deploy_test_" + crypto.randomUUID().replaceAll("-", "");
        await q`create schema ${q(schema)}`;
        await q`set local search_path to ${q(schema)}`;
      }
      await q`select pg_advisory_xact_lock(680117)`;
      const [existing] = await q`select to_regclass('members') as members`;
      if (!dry && existing.members) throw Error("Destination already initialized. Refusing to overwrite.");
      for (const file of ["bunny_social.sql", "scripts/social-local.sql"]) {
        const sql = (await readFile(file, "utf8")).replace(/^BEGIN;$/m, "").replace(/^COMMIT;$/m, "");
        await q.unsafe(sql);
      }
      for (const [table, rows] of Object.entries(tables)) {
        if (rows.length) await q`insert into ${q(table)} ${q(rows)}`;
        const [{ count }] = await q`select count(*)::int count from ${q(table)}`;
        assert.equal(count, rows.length);
        console.log(table, count);
      }
      if (dry) throw discard;
    })
    .catch((err) => {
      if (err !== discard) throw err;
    });
  console.log(dry ? "Dry run rolled back" : "Studio ready");
} finally {
  await local.end();
  if (!dry) await remote.end();
}
