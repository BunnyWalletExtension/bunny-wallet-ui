// Only the local paper ledger. No wallet access, RPC calls or transfers.
import postgres from "postgres";
import { homedir, userInfo } from "node:os";
import { simulate } from "../lib/social-local.ts";
const db = postgres({
  host: homedir() + "/.bunny-pg",
  port: 55437,
  user: userInfo().username,
  database: "bunny_social",
});
const run = (user, action, key, fields = {}) =>
  simulate(db, { user, action, token: "seed-copy-v1-" + key, ...fields });
const trades = [
  [
    "chip",
    "Technology",
    "Will the prototype chip reach 100 orders?",
    "YES",
    40,
    50,
    100,
    "Orders picked up after the first demonstration.",
    true,
  ],
  [
    "cup",
    "Sports",
    "Will the city team reach the cup final?",
    "NO",
    50,
    52,
    100,
    "Two starters are still out of the lineup.",
    true,
  ],
  [
    "launch",
    "Science",
    "Will the research satellite reach orbit on its first attempt?",
    "YES",
    45,
    57,
    100,
    "The final systems test passed. Watching the launch window.",
  ],
  [
    "handset",
    "Technology",
    "Will the foldable phone ship before the summer expo?",
    "NO",
    42,
    47,
    80,
    "The delivery schedule leaves little time for certification.",
  ],
  [
    "match",
    "Sports",
    "Will the visitors score twice in the final?",
    "YES",
    32,
    39,
    120,
    "Their attack has improved since the lineup change.",
  ],
];
try {
  await db.begin(async (q) => {
    await q`insert into members(id,auth_subject,handle,paper_credit) values('copy-demo','local:copier','copier',100000) on conflict(id) do nothing`;
    await q`insert into strategies values('anna-sandbox','an','Event Picks','Paper positions across technology, science and sports. Simulated quotes for testing copy trades.',${Date.now()},'active') on conflict(id) do nothing`;
    for (const [key, topic, title, , price] of trades) {
      const mid = "demo-" + key;
      await q`insert into markets values(${mid},'sandbox',${mid},${title},'',4102444800000,'open') on conflict(id) do nothing`;
      await q`insert into quotes(market,yes,topic) values(${mid},${price},${topic}) on conflict(market) do nothing`;
    }
  });
  if (!(await simulate(db, { user: "an", action: "read" })).isLead)
    await run("an", "registerLead", "enroll", { confirm: true });
  await run("copy-demo", "subscribe", "auto", {
    id: "anna-sandbox",
    budget: 25000,
    cap: 5000,
    gap: 2,
    mode: "auto",
  });
  for (const [key, , , side, price, mark, qty, body, closed] of trades) {
    const id = "demo-" + key;
    const lead = await run("an", "post", "trade-" + key, {
      id,
      side,
      price: side === "YES" ? price : 100 - price,
      qty,
      body,
      strategy: "anna-sandbox",
    });
    await run("an", "quote", "mark-" + key, { id, price: mark });
    if (closed) {
      const pid = lead.posts.find((p) => p.market_id === id && p.strategy_id === "anna-sandbox").id;
      const lot = lead.lots.find((l) => l.post === pid && !l.trade_side);
      await run("an", "sell", "exit-" + key, { id: lot.id, price: side === "YES" ? mark : 100 - mark });
    }
  }
  for (const user of ["an", "copy-demo"]) {
    const state = await simulate(db, { user, action: "read" });
    console.log(user, {
      free: state.cash,
      open: state.lots.filter((l) => !l.closed).length,
      copiers: state.copiers.length,
      preview: state.subscriptions.map((s) => [s.gross, s.lead_fee]),
    });
  }
} finally {
  await db.end();
}
