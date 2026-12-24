import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { userInfo, homedir } from "node:os";
import postgres from "postgres";
import { simulate } from "../lib/social-local.ts";
const schema = "social_test_" + crypto.randomUUID().replaceAll("-", "");
const opts = {
  host: homedir() + "/.bunny-pg",
  port: 55437,
  user: userInfo().username,
  database: "bunny_social",
  onnotice: () => {},
};
const admin = postgres(opts);
const db = postgres({ ...opts, connection: { search_path: schema } });
const run = (user, action = "read", args = {}) =>
  simulate(db, { user, action, token: crypto.randomUUID(), ...args });
try {
  await admin`create schema ${admin(schema)}`;
  for (const path of ["bunny_social.sql", "scripts/social-local.sql", "scripts/social-fixtures.sql"])
    await db.unsafe(await readFile(path, "utf8"));
  const sub = { id: "launch", budget: 10000, cap: 500, gap: 2 };
  await assert.rejects(run("an", "subscribe", { ...sub, mode: "auto" }), /not available/);
  await assert.rejects(run("linh", "registerLead"), /Confirm/);
  const registered = await run("linh", "registerLead", { confirm: true });
  assert.equal(registered.isLead, true);
  assert.equal(registered.strategies.filter((s) => s.creator === "linh").length, 1);
  await assert.rejects(run("linh", "registerLead", { confirm: true }), /Already/);
  await run("an", "subscribe", { ...sub, mode: "confirm" });
  await assert.rejects(run("an", "registerLead", { confirm: true }), /Stop all/);
  await assert.rejects(db`insert into lead_registrations values('an',1)`, /Stop all/);
  await run("minh", "subscribe", { ...sub, mode: "auto" });
  const buy = {
    body: "Test",
    id: "tech",
    strategy: "launch",
    side: "NO",
    price: 42,
    qty: 100,
    token: crypto.randomUUID(),
  };
  const [leader] = await Promise.all([run("linh", "post", buy), run("linh", "post", buy)]);
  assert.equal(leader.lots.length, 1);
  assert.equal(leader.lots[0].copy_count, 1);
  assert.equal((await run("minh")).lots[0].copy_count, 0);
  assert.equal((await run("minh")).lots[0].qty, 11);
  await assert.rejects(run("an", "post", { ...buy, token: crypto.randomUUID() }), /Register as a lead/);
  await assert.rejects(
    run("linh", "post", { ...buy, token: crypto.randomUUID(), shareLot: leader.lots[0].id }),
    /separately/,
  );
  await assert.rejects(
    run("linh", "post", { ...buy, token: crypto.randomUUID(), price: 41 }),
    /Quote changed/,
  );
  await run("linh", "post", { id: "tech", side: "NO", body: "Opinion" });
  await run("linh", "post", {
    id: "tech",
    side: "NO",
    body: "Update",
    shareLot: leader.lots[0].id,
    price: 42,
  });
  assert.equal((await run("linh")).lots.length, 1);
  assert.equal((await run("minh")).lots.length, 1);
  assert.equal((await run("an")).attempts.length, 1);
  const signal = async () => {
    const [a] = (await run("an")).attempts;
    return { id: a.fill_id, sid: a.subscription_id };
  };
  await run("an", "quote", { id: "tech", price: 55 });
  assert.equal((await run("an", "accept", await signal())).attempts[0].status, "skipped");
  await run("linh", "sell", { id: leader.lots[0].id, price: 45 });
  assert.equal((await run("minh")).lots[0].exit_price, 45);
  const marks = await db`select total,realized from lead_performance where strategy_id='launch' order by observed_ms`;
  assert.deepEqual(marks.map(m => [+m.total,+m.realized]), [[0,0],[300,0],[300,300]]);
  await run("linh", "post", { ...buy, price: 45, token: crypto.randomUUID() });
  const data = await signal();
  const confirms = await Promise.allSettled([run("an", "accept", data), run("an", "accept", data)]);
  assert.equal(confirms.filter((x) => x.status === "fulfilled").length, 1);
  const account = await run("an", "stop", { id: data.sid });
  assert.equal(account.cash, 90000);
  assert.equal(account.lots[0].exit_price, null);
  await assert.rejects(run("minh", "sell", { id: account.lots[0].id, price: 45 }));
  await run("an", "sell", { id: account.lots[0].id, price: 45 });
  const principal = await run("an", "withdraw", { id: data.sid, gross: 10000, leadFee: 0, previous: 0 });
  assert.equal(principal.cash, 100000);
  const autoId = leader.copiers.find((c) => c.follower === "minh").id;
  const receipt = { id: autoId, gross: 33, leadFee: 3, previous: 0 };
  const initialLead = (await run("linh")).cash,
    initialFollower = (await run("minh")).cash;
  await assert.rejects(run("an", "withdraw", receipt));
  await assert.rejects(run("minh", "withdraw", { ...receipt, leadFee: 0 }));
  const transfers = await Promise.allSettled([
    run("minh", "withdraw", receipt),
    run("minh", "withdraw", receipt),
  ]);
  assert.equal(transfers.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await run("linh")).cash, initialLead + 3);
  assert.equal((await run("minh")).cash, initialFollower + 30);
  assert.equal((await run("linh")).payouts.length, 1);
  await run("an", "follow", { id: "linh" });
  assert(
    (await run("an", "reply", { id: "first", body: "Hello" })).members.find((m) => m.id === "linh").following,
  );
  const order = { id: "second", side: "NO", qty: 12, price: 65 };
  await assert.rejects(run("an", "buy", { ...order, price: 35 }));
  await assert.rejects(run("an", "buy", { ...order, side: "invalid" }));
  const before = (await run("minh")).cash;
  const purchase = { ...order, token: crypto.randomUUID() };
  const opened = await run("an", "buy", purchase);
  await run("an", "buy", purchase);
  assert.equal((await run("minh")).cash, before + 2);
  assert.equal((await run("minh")).earnings[0].amount, 2);
  const lot = opened.lots.find((l) => l.post === "second");
  assert.equal(lot.trade_side, "NO");
  assert.equal(opened.cash, 100000 - 12 * 65 - 8);
  const sharing = { id: "space", side: "NO", body: "My position", shareLot: lot.id, price: 65 };
  await assert.rejects(run("minh", "post", sharing));
  await assert.rejects(run("an", "post", { ...sharing, id: "tech" }));
  await assert.rejects(run("an", "post", { ...sharing, side: "YES" }));
  const published = await run("an", "post", sharing);
  assert.equal(published.cash, opened.cash);
  assert.equal(published.lots.length, opened.lots.length);
  assert.deepEqual(published.posts[0].snapshot, { qty: 12, entry: 65, mark: 65, pnl: -8 });
  const plain = await run("an", "post", { ...sharing, shareLot: "" });
  assert.equal(plain.posts[0].snapshot, null);
  await run("an", "quote", { id: "space", price: 30 });
  const sharedPost = async () => (await run("minh")).posts.find((p) => p.id === published.posts[0].id);
  const live = await sharedPost();
  assert.equal(live.entry, 65);
  assert.equal(live.qty, 12);
  assert.equal(live.fee_cents, 8);
  assert.equal(live.exit_price, null);
  await assert.rejects(run("an", "post", sharing));
  await assert.rejects(run("an", "sell", { id: lot.id, price: 30 }));
  assert.equal((await run("an", "sell", { id: lot.id, price: 70 })).cash, 100052);
  await assert.rejects(run("an", "post", { ...sharing, price: 70 }));
  assert.equal((await sharedPost()).exit_price, 70);
  assert.equal((await sharedPost()).snapshot.pnl, -8);
  const studio = await run("linh");
  const auto = studio.copiers.find((c) => c.follower === "minh");
  assert.equal(auto.open_count, 1);
  assert.equal(auto.budget_cents, undefined);
  await assert.rejects(run("an", "removeCopier", { id: auto.id }));
  await assert.rejects(run("an", "intake", { id: "launch", paused: true }));
  await run("linh", "intake", { id: "launch", paused: true });
  await assert.rejects(run("an", "subscribe", { ...sub, mode: "confirm" }));
  await run("linh", "intake", { id: "launch", paused: false });
  await run("an", "subscribe", { ...sub, mode: "confirm" });
  const newFill = await run("linh", "post", { ...buy, price: 45, token: crypto.randomUUID() });
  const manual = newFill.copiers.find((c) => c.follower === "an");
  await run("linh", "removeCopier", { id: manual.id });
  assert.equal((await run("an")).attempts[0].status, "declined");
  await run("linh", "removeCopier", { id: auto.id });
  await run("linh", "sell", { id: newFill.lots[0].id, price: 45 });
  assert.equal((await run("minh")).lots[0].exit_price, null);
  assert.equal((await run("linh")).copiers.length, 0);
  const self = await run("minh", "buy", { id: "second", side: "YES", price: 30, qty: 100 });
  assert.equal(self.earnings[0].amount, 2);
  assert.equal(self.lots[0].fee, 30);
  await run("an", "snapshot", {
    mid: "PM-1234",
    title: "Sample market?",
    topic: "Crypto",
    close: Date.now() + 60000,
    price: 31,
  });
  const imported = await run("an", "post", { id: "PM-1234", body: "Test snapshot", side: "NO" });
  assert.equal(imported.posts[0].market_id, "PM-1234");
  // Fresh copy allocation: a loss must be recovered before sharing more profit.
  const follower = await run("an", "subscribe", { ...sub, mode: "auto" });
  const sid = follower.subscriptions[0].id;
  async function roundTrip(entry, exit) {
    await run("linh", "quote", { id: "tech", price: 100 - entry });
    const state = await run("linh", "post", { ...buy, qty: 10, price: entry, token: crypto.randomUUID() });
    await run("linh", "quote", { id: "tech", price: 100 - exit });
    await run("linh", "sell", { id: state.lots[0].id, price: exit });
    return (await run("an")).subscriptions.find((s) => s.id === sid);
  }
  assert.equal(+(await roundTrip(30, 50)).gross, 200);
  await run("an", "withdraw", { id: sid, gross: 200, leadFee: 20, previous: 0 });
  assert.equal(+(await roundTrip(40, 20)).gross, 0);
  assert.equal(+(await roundTrip(25, 45)).gross, 0);
  assert.equal(+(await roundTrip(25, 35)).gross, 100);
  const stopped = await run("an", "stopCopyTrader", { id: "linh" });
  assert.equal(stopped.subscriptions.find((s) => s.id === sid).mode, "stopped");
  assert.equal(+stopped.subscriptions[0].gross, 10100);
  const final = await run("an", "withdraw", { id: sid, gross: 10100, leadFee: 10, previous: 200 });
  assert.equal(final.cash, follower.cash + 10000 + 270);
  assert.equal(+final.subscriptions[0].gross, 0);
  const profile = {
    handle: "Luna_7",
    bio: "Space researcher",
    location: "Hanoi",
    website: "https://example.org",
    avatar: "",
    id: "linh",
  };
  const changed = await run("an", "profile", profile);
  assert.equal(changed.viewer, "an");
  assert.equal(changed.members.find((m) => m.id === "linh").handle, "linh");
  const saved = (await run("minh")).members.find((m) => m.id === "an");
  assert.equal(saved.handle, "luna_7");
  assert.equal(saved.bio, profile.bio);
  assert.equal(changed.cash, final.cash);
  await assert.rejects(run("an", "profile", { ...profile, handle: "MINH" }));
  await assert.rejects(run("an", "profile", { ...profile, website: "javascript:alert(1)" }));
  const risk = { ...sub, mode: "auto", budget: 3000, cap: 1200, sizing: "ratio", ratio: 50, stop: 100 };
  await assert.rejects(run("linh", "subscribe", risk));
  for (const bad of [
    { ratio: 501 },
    { ratio: 0 },
    { cap: 3001 },
    { stop: 3001 },
    { gap: -1 },
    { sizing: "unknown" },
  ])
    await assert.rejects(run("an", "subscribe", { ...risk, ...bad }));
  const base = await run("an", "subscribe", risk);
  const allocation = base.subscriptions.find((s) => s.mode === "auto" && s.strategy_id === "launch").id;
  await assert.rejects(run("an", "subscribe", risk));
  const fixed = await run("minh", "subscribe", {
    ...risk,
    sizing: "fixed",
    cap: 500,
    stop: null,
    ratio: null,
  });
  const fixedId = fixed.subscriptions.find((s) => s.mode === "auto" && s.strategy_id === "launch").id;
  const paper = { id: "second", qty: 40, side: "YES", price: 30 };
  await run("linh", "buy", paper);
  assert.equal((await run("an")).lots.filter((l) => l.subscription === allocation).length, 0);
  const sent = await run("linh", "buy", { ...paper, broadcast: true });
  assert.equal(sent.lots[0].fee, 12);
  assert.equal((await run("an")).lots.find((l) => l.subscription === allocation).qty, 20);
  assert.equal((await run("minh")).lots.find((l) => l.subscription === fixedId).qty, 16);
  await run("linh", "quote", { id: "space", price: 25 });
  const hit = await run("an");
  assert.equal(hit.subscriptions.find((s) => s.id === allocation).mode, "stopped");
  assert.equal(hit.lots.find((l) => l.subscription === allocation).exit_price, 25);
  assert.equal((await run("minh")).lots.find((l) => l.subscription === fixedId).exit_price, null);
  await run("linh", "sell", { id: sent.lots[0].id, price: 25 });
  assert.equal((await run("minh")).lots.find((l) => l.subscription === fixedId).exit_price, 25);
  await assert.rejects(run("minh", "buy", { ...paper, price: 25, broadcast: true }), /Register as a lead/);
  await run("minh", "stop", { id: fixedId });
  await run("minh", "registerLead", { confirm: true });
  for (const mode of ["confirm", "trial", "auto"])
    await assert.rejects(run("linh", "subscribe", { ...sub, id: "orbit", mode }), /cannot copy/);
  await assert.rejects(db`update subscriptions set mode='confirm' where id=${fixedId}`, /cannot copy/);
  await assert.rejects(run("minh", "accept", { sid: fixedId, id: "unused" }), /cannot copy/);
  const race = await Promise.allSettled([
    run("an", "registerLead", { confirm: true }),
    run("an", "subscribe", { ...sub, mode: "auto" }),
  ]);
  assert.equal(race.filter((v) => v.status === "fulfilled").length, 1);
  console.log("Social integration OK");
} finally {
  await db.end();
  await admin`drop schema ${admin(schema)} cascade`;
  await admin.end();
}
