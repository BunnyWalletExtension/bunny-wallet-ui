import { PublicKey } from "@solana/web3.js";
import type postgres from "postgres";
import { bunnyHealth, vaultMint } from "./bunny-pool-server.ts";
import { positionLabels } from "./oracle-status.ts";
import { Invalid } from "./social-local.ts";
import { shareStudioPosition } from "./studio-chain.ts";
import type { ChainTrade } from "./portfolio-vault.ts";

export async function sharePortfolio(db: postgres.Sql, address: string, user: string, b: Record<string, unknown>) {
  if (typeof b.position !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(b.position) ||
      typeof b.intent !== "string" || !/^[0-9a-f-]{36}$/i.test(b.intent) ||
      typeof b.body !== "string" || !b.body.trim() || b.body.length > 500) throw new Invalid("Invalid position post.");

  // The server determines the type. Studio tickets retain their live P&L and order links.
  const [ticket] = await db`select from studio_tickets where position=${b.position}
    and owner_address=${address} and kind='open' and signature is not null`;
  if (ticket) return shareStudioPosition(db, address, user, b);

  const mint = vaultMint("tUSD");
  if (!mint) throw new Invalid("Devnet is unavailable.");
  const held = (await bunnyHealth(new PublicKey(address), mint)).find(p => p.id === b.position && !p.settled);
  if (!held) throw new Invalid("Position closed or unavailable. Choose another position.");
  const label = (await positionLabels([held])).get(held.market);
  return publishVaultSnapshot(db, user, address, held, label?.title, b.body.trim(), b.intent);
}

// A vault snapshot is read-only. It must not create a simulated holding or an executable quote.
export async function publishVaultSnapshot(db: postgres.Sql, user: string, address: string, held: ChainTrade,
  title: string | undefined, body: string, intent: string) {
  if (held.settled || BigInt(held.face) <= 0n) throw new Invalid("Position unavailable.");
  const market = "vault-" + held.market;
  const id = "vault-" + intent;
  const side = held.yes ? "YES" : "NO";
  const qty = Number(held.face) / 1e6;
  const cost = BigInt(held.margin) + BigInt(held.debt);
  const entry = Number(cost) / 10000 / qty;
  const summary = qty + " " + side + " · Entry " + Number(entry.toFixed(4)) + "¢ · Margin " +
    Number(held.margin) / 1e6 + " tUSD · Debt " + Number(held.debt) / 1e6 + " tUSD";
  const source = "https://explorer.solana.com/address/" + held.id + "?cluster=devnet";
  return db.begin(async q => {
    await q`insert into markets values(${market},'vault',${held.market},${title || held.market},'',${held.close * 1000},'closed')
      on conflict(id) do nothing`;
    const [created] = await q`insert into posts (id,author,market_id,side,body,source_url,published_ms)
      select ${id},id,${market},${side},${summary + "\n" + body},${source},${Date.now()}
      from members where id=${user} and auth_subject=${"solana:" + address}
      on conflict(id) do nothing returning id`;
    if (!created && !(await q`select from posts where id=${id} and author=${user} and source_url=${source}`).length)
      throw new Invalid("Position unavailable.");
    return { id };
  });
}
