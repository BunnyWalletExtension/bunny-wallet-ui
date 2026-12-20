import type postgres from "postgres";
import type { Mark } from "./ticket-history.ts";

// All posts for a market use the same independent quote history.
export async function ticketMarkets(q: postgres.Sql | postgres.TransactionSql, studioOnly = false) {
  return q<
    {
      id: string;
      question: string;
      yes: number;
      topic: string;
      closes_ms: string;
      snapshot_ms: string | null;
      observed_ms: number;
      marks: Mark[];
    }[]
  >`
  with history as (
    select market,json_agg(json_build_object('at',at_ms,'yes',yes) order by seq) marks
    from market_prices group by market
  )
  select m.id,case when left(m.question,7)='[Test] ' then substr(m.question,8) else m.question end as question,q.yes,q.topic,m.closes_ms,q.snapshot_ms,
    (extract(epoch from statement_timestamp())*1000)::float8 observed_ms,coalesce(h.marks,'[]'::json) marks
  from markets m join quotes q on q.market=m.id left join history h on h.market=m.id
  where not ${studioOnly}::boolean or exists(select from studio_markets s where s.market=m.id)
  order by m.question`;
}
