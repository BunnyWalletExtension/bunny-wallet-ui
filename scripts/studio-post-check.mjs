// Run with node --env-file=.env.local scripts/studio-post-check.mjs. Never broadcasts a transaction.
import { homedir, userInfo } from "node:os";
import assert from "node:assert/strict";
import postgres from "postgres";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { postRewards, prepareStudio, network, studioKeys, confirmTicket } from "../lib/studio-chain.ts";
import { postBill } from "../lib/post-order.ts";
import { postTerms } from "../lib/post-order-server.ts";
import { ata } from "../lib/smart-wallet-server.ts";

const db = postgres({
  host: homedir() + "/.bunny-pg",
  port: 55437,
  database: "bunny_wallet_social",
  user: userInfo().username,
  max: 1,
});
const address = process.env.BUNNY_VAULT_DEVNET_ORACLE;
const rpc = await network();
const rollback = new Error("test finished");
try {
  await db
    .begin(async (q) => {
      const [{ id }] = await q`select id from members where auth_subject=${"solana:" + address}`;
      const posts =
        await q`select p.id,p.market_id,p.side,q.yes,t.owner_address author from studio_shares s join studio_tickets t on t.digest=s.ticket join posts p on p.id=s.post_id join quotes q on q.market=p.market_id where t.signature is not null order by p.published_ms desc`;
      for (const own of [false, true]) {
        const p = posts.find((p) => (p.author === address) === own);
        assert(p, "Run the local Studio fixture import first");
        const side = own ? "YES" : p.side,
          price = side === "YES" ? p.yes : 100 - p.yes;
        const bill = postBill(12, price, own);
        const input = {
          kind: "open",
          market: p.market_id,
          postId: p.id,
          qty: 12,
          side,
          price,
          totalMicros: bill.total,
          rewardMicros: bill.reward,
          intent: crypto.randomUUID(),
        };
        for (const patch of [
          { author: address },
          { recipient: address },
          { postId: "missing" },
          { copied: "copy" },
          { kind: "close" },
          { market: "wrong" },
          { price: price + 1 },
          { side: "bad" },
          { side: ["NO"] },
          { qty: 0 },
          { totalMicros: 1 },
          { rewardMicros: 1 },
          { intent: "bad" },
        ])
          await assert.rejects(postTerms(q, address, { ...input, ...patch }));
        const { transaction } = await prepareStudio(q, address, id, input);
        const tx = VersionedTransaction.deserialize(Buffer.from(transaction, "base64"));
        const { mint, source } = studioKeys(p.market_id, new PublicKey(address));
        const dest = ata(new PublicKey(p.author), mint);
        const maker = ata(new PublicKey("DJJnAW5uQ4Voutaop72AkGqUNzZo7yctfan3jAhaonwf"), mint);
        const accounts = own ? [source, maker] : [source, dest, maker];
        const before = await rpc.getMultipleAccountsInfo(accounts);
        const result = await rpc.simulateTransaction(tx, {
          sigVerify: false,
          accounts: { encoding: "base64", addresses: accounts.map(String) },
        });
        assert.equal(result.value.err, null);
        const delta = (i) =>
          Number(
            Buffer.from(result.value.accounts[i].data[0], "base64").readBigUInt64LE(64) -
              (before[i]?.data.readBigUInt64LE(64) ?? 0n),
          );
        assert.equal(delta(0), -bill.total);
        assert.equal(delta(accounts.length - 1), bill.remaining);
        assert.equal(
          tx.signatures[0].every((n) => n === 0),
          true,
          "Test never signs for the buyer",
        );
        if (!own) assert.equal(delta(1), bill.reward);
        const receipt = { meta: { err: null }, transaction: tx, blockTime: Math.floor(Date.now() / 1000) };
        const fake = (r) => ({ getTransaction: async () => r });
        const sig = "test-only-" + crypto.randomUUID();
        assert.equal(await confirmTicket(q, fake(null), address, sig), false);
        await assert.rejects(
          confirmTicket(q, fake({ ...receipt, meta: { err: {} } }), address, sig),
          /failed/,
        );
        await assert.rejects(confirmTicket(q, fake(receipt), "wrong", sig), /Unrecognized/);
        const stats = async () =>
          (
            await q`select count(*)::int n, coalesce(sum(reward_micros),0)::int reward from studio_tickets where intent=${input.intent} and signature is not null`
          )[0];
        assert.equal((await stats()).n, 0);
        const earnings = async (wallet) =>
          (await postRewards(q, wallet)).filter((row) => row.signature === sig);
        assert.equal((await earnings(p.author)).length, 0);
        const altered = VersionedTransaction.deserialize(tx.serialize());
        altered.message.recentBlockhash = "11111111111111111111111111111111";
        await assert.rejects(
          confirmTicket(q, fake({ ...receipt, transaction: altered }), address, sig),
          /Unrecognized/,
        );
        await confirmTicket(q, fake(receipt), address, sig);
        await confirmTicket(q, fake(receipt), address, sig);
        const credited = await earnings(p.author);
        assert.equal(credited.length, own ? 0 : 1);
        if (!own) {
          assert.equal(Number(credited[0].reward_micros), bill.reward);
          assert.equal(credited[0].post_id, p.id);
          assert.equal((await earnings(address)).length, 0);
        }
        await assert.rejects(confirmTicket(q, fake(receipt), address, sig + "-other"), /Unrecognized/);
        assert.deepEqual({ ...(await stats()) }, { n: 1, reward: bill.reward });
        await q`delete from studio_tickets where intent=${input.intent} and signature=${sig}`;
        console.log({ own, side, price, qty: 12, debit: delta(0), authorReward: own ? 0 : delta(1) });
      }
      throw rollback;
    })
    .catch((e) => {
      if (e !== rollback) throw e;
    });
  console.log("Devnet RPC simulation and receipt replay checks passed. DB rolled back.");
} finally {
  await db.end();
}
