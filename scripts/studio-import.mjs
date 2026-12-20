// Explicit local migration only. No user signer is imported into the web application.
import assert from "node:assert/strict";
import { createPrivateKey } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { Keypair, SystemProgram } from "@solana/web3.js";
import bs58 from "bs58";
import postgres from "postgres";
import { createMarket } from "../lib/poly-vault.ts";
import {
  condition,
  studioKeys,
  transaction,
  network,
  buildOpen,
  digest,
  confirmTicket,
} from "../lib/studio-chain.ts";
const root = homedir() + "/.bunny-pg";
const log = root + "/studio-receipts.json";
const journal = existsSync(log) ? JSON.parse(readFileSync(log)) : {};
function save() {
  writeFileSync(log + ".tmp", JSON.stringify(journal, null, 2), { mode: 0o600 });
  renameSync(log + ".tmp", log);
}
const rpc = await network();
const lead = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(homedir() + "/.config/solana/id.json"))),
);
assert.equal(String(lead.publicKey), "F7j1mwrkEo2Ssysmmuv8cwy6WCwG9umyfCp8iXpQ9qi8");
const owners = [
  lead,
  ...[
    "paper-copier-9qi8",
    ...["linh_macro", "bao_90", "mai_chip", "khoa_orbit"].map((n) => "community-demo/" + n + "_demo"),
  ].map((n) =>
    Keypair.fromSeed(
      Buffer.from(
        createPrivateKey(readFileSync(root + "/" + n + ".pem")).export({ format: "jwk" }).d,
        "base64url",
      ),
    ),
  ),
];
const db = postgres({
  host: root,
  port: 55437,
  database: "bunny_wallet_social",
  user: userInfo().username,
  max: 1,
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function execute(label, prepare) {
  if (!journal[label]) {
    const { tx, keys } = await prepare();
    tx.sign(keys);
    journal[label] = {
      signature: bs58.encode(tx.signatures[0]),
      raw: Buffer.from(tx.serialize()).toString("base64"),
    };
    save();
  }
  const row = journal[label];
  if (!row.done) {
    const status = (await rpc.getSignatureStatus(row.signature, { searchTransactionHistory: true })).value;
    if (!status)
      await rpc.sendRawTransaction(Buffer.from(row.raw, "base64"), {
        maxRetries: 4,
        preflightCommitment: "confirmed",
      });
    for (let i = 0; i < 45; i++) {
      await sleep(1400);
      const s = (await rpc.getSignatureStatus(row.signature, { searchTransactionHistory: true })).value;
      if (s?.err) throw Error(JSON.stringify(s.err));
      if (s?.confirmationStatus === "finalized" || s?.confirmationStatus === "confirmed") {
        row.done = true;
        delete row.raw;
        save();
        console.log(label, row.signature);
        break;
      }
    }
    assert(row.done, "Check pending signature " + row.signature);
  }
  return row.signature;
}
try {
  const ids = [
    "f402450f-461f-4541-8193-f9d6ae2eb3c9",
    "bd8a95e7-19fa-44ec-aed2-11304698f05b",
    "b00cecbd-9587-4aa2-b9a8-66d9612bf92c",
    "6f60c8c7-37b7-4b9f-a8ca-ee3ec7d3e154",
    "e875780e-47a0-4973-b064-0fea152edb96",
    "8933e2a5-661c-44a4-9a14-c4b6fa4cdb53",
    "77a227b2-f65f-4892-af5d-a4afa3a5f941",
    "d0b92443-b064-4887-9e52-e2c2ef195fde",
    "83c8991a-9620-4356-8055-2a39aded693d",
    "21b02929-18b1-400e-b777-0852dd66f690",
  ];
  const rows =
    await db`select l.id,l.qty,l.entry,p.side,p.market_id,m.auth_subject,l.subscription,f.id as origin
    from lots l join posts p on p.id=l.post join members m on m.id=l.owner_id
    join leader_fills f on f.post_id=p.id and f.action='BUY'
    left join subscriptions s on s.id=l.subscription
    where l.id in ${db(ids)} and l.closed is null and (l.subscription is null or s.mode in ('auto','confirm'))
    order by l.subscription nulls first,l.id`;
  assert.equal(rows.length, 10);
  const markets = [...new Set(rows.map((r) => r.market_id))];
  assert.equal(markets.length, 7);
  for (const r of rows) {
    assert(owners.some((k) => "solana:" + k.publicKey === r.auth_subject));
    assert(r.qty <= 120 && r.entry > 0 && r.entry < 100);
    studioKeys(r.market_id, lead.publicKey);
  }
  if (process.argv[2] !== "--execute") console.log("Validated. Supply --execute to submit.");
  else {
    const balances = await rpc.getMultipleAccountsInfo(owners.map((k) => k.publicKey));
    const transfers = owners.slice(1).flatMap((k, i) => {
      const amount = (i === 0 ? 24000000 : 12500000) - (balances[i + 1]?.lamports ?? 0);
      return amount > 0
        ? [SystemProgram.transfer({ fromPubkey: lead.publicKey, toPubkey: k.publicKey, lamports: amount })]
        : [];
    });
    if (transfers.length)
      await execute("rent", async () => ({
        ...(await transaction(rpc, lead.publicKey, transfers)),
        keys: [lead],
      }));
    for (const market of markets) {
      const addr = String(studioKeys(market, lead.publicKey).market);
      const sig = await execute("market-" + market, async () => ({
        ...(await transaction(rpc, lead.publicKey, [
          createMarket(condition(market), Math.floor(Date.now() / 1000) + 90 * 86400),
        ])),
        keys: [lead],
      }));
      await db`insert into studio_markets values(${market},${addr},${sig}) on conflict do nothing`;
    }
    for (const r of rows) {
      const k = owners.find((k) => "solana:" + k.publicKey === r.auth_subject);
      const owner = String(k.publicKey);
      if ((await db`select from studio_tickets where source_lot=${r.id} and signature is not null`).length)
        continue;
      const sig = await execute("open-" + r.id, async () => {
        const copied = r.subscription
          ? (
              await db`select position from studio_tickets where source_lot=${r.origin} and signature is not null`
            )[0].position
          : null;
        const { instructions, key, position } = await buildOpen(
          rpc,
          k.publicKey,
          r.market_id,
          r.side,
          r.qty,
          r.entry,
          true,
        );
        const { tx } = await transaction(rpc, k.publicKey, instructions);
        await db`insert into studio_tickets(digest,owner_address,market,position,kind,source_lot,copied_position)
          values(${digest(tx.message.serialize())},${owner},${r.market_id},${position},'open',${r.id},${copied})`;
        return { tx, keys: [k, key] };
      });
      for (let i = 0; i < 10; i++) {
        if (await confirmTicket(db, rpc, owner, sig)) break;
        await sleep(1500);
      }
      assert((await db`select from studio_tickets where signature=${sig}`).length);
    }
  }
} finally {
  await db.end();
}
