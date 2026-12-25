import { publishVaultSnapshot } from "../lib/share-portfolio.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import postgres from "postgres";
import { simulate } from "../lib/social-local.ts";
import { studioQuotes } from "../lib/portfolio-studio.ts";
import { condition, publishPosition } from "../lib/studio-chain.ts";
import { postTerms } from "../lib/post-order-server.ts";
import { postBill } from "../lib/post-order.ts";

const schema = "post_test_" + crypto.randomUUID().replaceAll("-", "");
const opts = {
  host: homedir() + "/.bunny-pg",
  port: 55437,
  user: userInfo().username,
  database: "bunny_social",
  onnotice: () => {},
};
const admin = postgres(opts),
  db = postgres({ ...opts, connection: { search_path: schema } });
const run = (user, action = "read", args = {}) =>
  simulate(db, { user, action, token: crypto.randomUUID(), ...args });
try {
  await admin`create schema ${admin(schema)}`;
  for (const file of ["bunny_social.sql", "scripts/social-local.sql", "scripts/social-fixtures.sql"])
    await db.unsafe(await readFile(file, "utf8"));
  // An independent buyer shares their own position. A third wallet follows the post, not the original creator.
  const first = await run("an", "buy", { id: "second", price: 65, qty: 12, side: "NO" });
  const lot = first.lots[0];
  const publication = await run("an", "post", {
    id: "space",
    body: "Share",
    shareLot: lot.id,
    side: "NO",
    price: 65,
  });
  const post = publication.posts.find((p) => p.author === "an");
  const history = (state) => state.markets.find(m => m.id === "space").marks.map(m => m.yes);
  assert.deepEqual(history(publication), [35], "sharing a position must not append a market price");
  await db`update quotes set yes=36 where market='space'`;
  await db`update quotes set yes=36 where market='space'`;
  await db`update quotes set yes=35 where market='space'`;
  assert.deepEqual(history(await run("an")), [35,36,35]);
  const ownerCash = publication.cash;
  const originalCash = (await run("minh")).cash;
  const purchase = { id: post.id, price: 65, qty: 100, side: "NO", token: crypto.randomUUID() };
  const [buyer] = await Promise.all([run("linh", "buy", purchase), run("linh", "buy", purchase)]);
  assert.equal(buyer.subscriptions.length, 0);
  assert.equal(buyer.lots.length, 1);
  assert.equal(buyer.cash, 100000 - 6500 - 65);
  const author = await run("an");
  assert.equal(author.cash, ownerCash + 13);
  assert.equal(author.earnings.find((e) => e.post === post.id).amount, 13);
  assert.equal((await run("minh")).cash, originalCash);
  await run("linh", "sell", { id: buyer.lots[0].id, price: 65 });
  await assert.rejects(run("linh", "buy", { ...purchase, price: 63, token: crypto.randomUUID() }));
  await assert.rejects(run("linh", "buy", { ...purchase, qty: 10000, token: crypto.randomUUID() }));
  assert.equal((await run("an")).cash, ownerCash + 13);
  await run("linh", "buy", { id: post.id, side: "YES", qty: 100, price: 35 });
  assert.equal((await run("an")).cash, ownerCash + 20);
  // Synthetic tickets exercise the DB boundary in a disposable schema only.
  await db`update members set auth_subject='solana:author' where id='an'`;
  await db`insert into studio_markets values('tech','dev-market','create-tx')`;
  await db`insert into studio_tickets(digest,owner_address,market,position,kind)
 values('ticket','author','tech','position','open')`;
  const held = { position: "position", market: "tech", owner: "author", qty: 80, side: "YES", entry: 55 };
  const intent = crypto.randomUUID();
  const publish = (user = "an", p = held) => publishPosition(db, user, p, "Devnet share", intent);
  await assert.rejects(publish(), /unavailable/);
  const holding = { id:"position",market:"dev-market",conditionId:condition("tech"),settled:false,debt:"0" };
  const quotesFor = (owner="author",p=holding) => studioQuotes(db,owner,[p]);
  assert.equal((await quotesFor()).size,0);
  await db`update studio_tickets set signature='test-open',confirmed_at=1 where digest='ticket'`;
  assert.equal((await quotesFor()).get("position").yes,58);
  assert.equal((await quotesFor("buyer")).size,0);
  for(const mismatch of [{market:"other"},{id:"other"},{conditionId:"wrong"},{debt:"1"}]){
    assert.equal((await quotesFor("author",{...holding,...mismatch})).size,0);
  }
  await assert.rejects(publish("minh"), /unavailable/);
  await assert.rejects(publish("an", { ...held, market: "space" }), /unavailable/);
  const [a, b] = await Promise.all([publish(), publish()]);
  assert.equal(a.id, b.id);
  assert.equal((await db`select from studio_shares`).length, 1);
  const tile = (await run("linh")).posts.find((p) => p.id === a.id);
  assert.equal(tile.devnet_tx, "test-open");
  assert.equal(tile.entry, 55);
  assert.equal(tile.qty, 80);
  assert.equal(tile.exit_price, null);
  const order = {
    intent: crypto.randomUUID(),
    postId: a.id,
    market: "tech",
    kind: "open",
    qty: 10,
    side: "YES",
    price: 58,
    totalMicros: 5858000,
    rewardMicros: 11600,
  };
  const terms = await postTerms(db, "buyer", order);
  assert.equal(terms.author, "author");
  assert.equal(terms.reward, 11600);
  assert.equal((await postTerms(db, "author", { ...order, rewardMicros: 0 })).reward, 0);
  await assert.rejects(postTerms(db, "buyer", { ...order, postId: "first" }));
  await assert.rejects(postTerms(db, "buyer", { ...order, postId: post.id }));
  await db`update posts set author='minh' where id=${a.id}`;
  await assert.rejects(postTerms(db, "buyer", order));
  await db`update posts set author='an' where id=${a.id}`;
  await db`update markets set state='closed' where id='tech'`;
  await assert.rejects(postTerms(db, "buyer", order));
  await db`update markets set state='open' where id='tech'`;
  await db`update quotes set yes=60 where market='tech'`;
  await assert.rejects(postTerms(db, "buyer", order));
  assert.equal((await quotesFor()).get("position").yes,60);
  const bill = postBill(10, 40, false);
  const opposite = await postTerms(db, "buyer", {
    ...order,
    price: 40,
    side: "NO",
    totalMicros: bill.total,
    rewardMicros: bill.reward,
  });
  assert.equal(opposite.author, "author");
  await db`insert into studio_tickets(digest,owner_address,market,position,kind,signature,confirmed_at,exit_cents)
 values('exit','author','tech','position','close','test-close',2,60)`;
  await assert.rejects(publish(), /unavailable/);
  assert.equal((await run("an")).posts.find((p) => p.id === a.id).exit_price, 60);
  const lead = await run("an","registerLead",{confirm:true});
  const settings = {id:lead.strategies.find(s=>s.creator==="an").id,cap:500,ratio:50};
  await assert.rejects(run("an","activateStudioCopy",settings),/Lead traders/);
  await assert.rejects(run("minh","activateStudioCopy",{...settings,ratio:501}));
  await assert.rejects(run("minh","activateStudioCopy",{...settings,cap:0}));
  const [plan]=(await run("minh","activateStudioCopy",settings)).studioPlans;
  assert.deepEqual(plan.pending,[]);
  assert.equal(plan.creator,"an");
  await assert.rejects(run("minh","registerLead",{confirm:true}),/Stop active/);
  await db`insert into studio_tickets(digest,owner_address,market,position,kind,signature,confirmed_at)
    values ('next','author','tech','next-position','open','new-tx',${Date.now()+1000})`;
  const changed=await run("minh","activateStudioCopy",{...settings,cap:600,ratio:null});
  assert.equal(changed.studioPlans.length,1);
  assert.equal(changed.studioPlans[0].started_ms,plan.started_ms);
  assert.equal(changed.studioPlans[0].cap_cents,600);
  assert.deepEqual(changed.studioPlans[0].pending,["next-position"]);
  assert.equal(changed.strategies.find(s=>s.id===settings.id).chain_copiers,1);
  await run("linh","stopStudioCopy",{id:"an"});
  assert.equal((await run("minh")).studioPlans.length,1);
  assert.equal((await run("minh","stopStudioCopy",{id:"an"})).studioPlans.length,0);
  await run("minh","activateStudioCopy",settings);
  await assert.rejects(run("minh","studioCopyStatus",{enabled:false}));
  const disabled=await run("an","studioCopyStatus",{enabled:false});
  assert.equal(disabled.isLead,false);
  assert.equal((await run("an")).isLead,false);
  assert.equal(disabled.strategies.find(s=>s.id===settings.id).registered,false);
  assert.equal(disabled.strategies.find(s=>s.id===settings.id).status,"paused");
  assert.equal((await run("minh")).studioPlans.length,0);
  await assert.rejects(run("minh","activateStudioCopy",settings),/unavailable/);
  assert.equal((await db`select from studio_tickets where kind='close'`).length,1);
  await assert.rejects(run("an","studioCopyStatus",{enabled:true}),/Only leads/);
  await db`update members set auth_subject='solana:second-lead' where id='linh'`;
  await run("linh","registerLead",{confirm:true});
  await db`insert into studio_tickets(digest,owner_address,market,position,kind,signature,confirmed_at)
    values ('other-lead-open','second-lead','tech','other-position','open','other-tx',1)`;
  const follower=await run("an","activateStudioCopy",{...settings,id:"launch"});
  assert.equal(follower.studioPlans[0].creator,"linh");
  assert.equal(follower.isLead,false);
  await assert.rejects(run("an","registerLead",{confirm:true}),/Stop active/);
  await run("minh","stopCopyTrader",{id:"linh"});
  assert.equal((await run("an")).studioPlans.length,1);
  const afterStop = await run("an","stopCopyTrader",{id:"linh"});
  assert.equal(afterStop.studioPlans.length,0);
  assert.equal((await db`select from studio_tickets where kind='close'`).length,1);
  const rejoined=await run("an","registerLead",{confirm:true});
  assert.equal(rejoined.isLead,true);
  assert.equal(rejoined.strategies.filter(s=>s.creator==="an").length,1);
  assert.equal(rejoined.strategies.find(s=>s.id===settings.id).status,"active");
  console.log("Former lead can copy another lead and re-register without restoring old plans.");
  assert.equal((await run("minh")).studioPlans.length,0);
  await run("minh","activateStudioCopy",settings);
  for (const invalid of [{budget_cents:499},{max_open:0},{max_open:101},{gap_cents:-1},{gap_cents:100},{copy_side:"X"}]) {
    await assert.rejects(run("minh","activateStudioCopy",{...settings,...invalid}));
  }
  const limits={budget_cents:3000,max_open:3,gap_cents:0,copy_side:"NO"};
  const withLimits=await run("minh","activateStudioCopy",{...settings,ratio:null,...limits});
  const cleared=await run("minh","activateStudioCopy",settings);
  for(const [name,value] of Object.entries(limits)){
    assert.equal(withLimits.studioPlans[0][name],value);
    assert.equal(cleared.studioPlans[0][name],null);
  }
  console.log("Studio copy activation, role guard, limits, new signals, settings and stop OK.");
  const vault = { id: "vault-position", market: "real-market", yes: false, settled: false,
    margin: "800000", debt: "1200000", face: "4000000", close: 1999999999 };
  const requestId = crypto.randomUUID();
  const shareVault = (user, position) => publishVaultSnapshot(db, user, "author", position, "Portfolio market", "My view", requestId);
  await assert.rejects(shareVault("minh", vault), /unavailable/);
  await assert.rejects(shareVault("an", { ...vault, settled: true }), /unavailable/);
  const vaultPost = await shareVault("an", vault);
  assert.deepEqual(await shareVault("an", vault), vaultPost);
  const afterShare = await run("an");
  const snapshots = afterShare.posts.filter(p => p.id === vaultPost.id);
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].vault_title, "Portfolio market");
  assert.match(snapshots[0].body, /4 NO · Entry 50¢/);
  assert(!afterShare.markets.some(m => m.id === snapshots[0].market_id));
  console.log("Portfolio snapshot, owner, entry, closed status and retry OK");
  console.log("Shared position DB checks passed. No duplicate order, creator spoof or copy subscription.");
} finally {
  await db.end();
  await admin`drop schema if exists ${admin(schema)} cascade`;
  await admin.end();
}
