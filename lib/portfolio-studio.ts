import type postgres from "postgres";
import { condition } from "./studio-condition.ts";
import type { StudioQuote } from "./studio-mark.ts";

type Holding = { id: string; market: string; conditionId: string; settled: boolean; debt: string };

// Only enrich positions already verified by the vault RPC. Never append DB-only tickets.
export async function studioQuotes(db: postgres.Sql, owner: string, positions: Holding[]) {
  const result = new Map<string, StudioQuote>();
  const held = new Map(positions.filter(p => p.debt === "0").map(p => [p.id, p]));
  if (!held.size) return result;
  const rows = await db`
    select t.position,t.market,s.address,m.question,q.yes,t.copied_position is not null as copied,
           t.fee_micros,coalesce(c.share_micros,0) as share_micros
    from studio_tickets t join studio_markets s on s.market=t.market
    join markets m on m.id=t.market join quotes q on q.market=t.market
    left join studio_tickets c on c.position=t.position and c.owner_address=t.owner_address
      and c.market=t.market and c.kind='close' and c.signature is not null
    where t.owner_address=${owner} and t.kind='open' and t.signature is not null
      and t.position in ${db([...held.keys()])}`;
  for (const row of rows) {
    const p = held.get(row.position);
    if (!p || p.market !== row.address || p.conditionId !== condition(row.market)) continue;
    result.set(p.id, {
      title: row.question.replace(/^\[Test\] /, ""),
      yes: row.yes,
      copied: row.copied,
      feeMicros: String(row.fee_micros),
      shareMicros: p.settled ? String(row.share_micros) : "0",
    });
  }
  return result;
}
