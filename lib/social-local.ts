import {ticketMarkets} from "./ticket-history-server.ts";
import { copyContracts, directCost } from "./community-price.ts";
import type postgres from "postgres";
import { eventCategories } from "./events.ts";
import { randomUUID as uid } from "node:crypto";
type Tx = postgres.TransactionSql;
export class Invalid extends Error {}
function check(ok: unknown, msg = "Invalid request"): asserts ok {
  if (!ok) throw new Invalid(msg);
}
function field(v: unknown, max = 500) {
  check(typeof v === "string" && v.trim() && v.length <= max, "Check required fields and length");
  return v.trim();
}
function amount(v: unknown, max = 100000) {
  check(typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max, "Amount outside limits");
  return v;
}
const week = 7 * 86400000;
async function cash(q: Tx, u: string) {
  // Copy cash stays isolated until withdrawal. Both wallets read the same settlement.
  const [r] = await q`select (select paper_credit from members where id=${u})
    +coalesce((select sum((coalesce(l.exit_price,0)-l.entry)*l.qty-coalesce(f.fee,0))
      from lots l left join post_fees f on f.lot=l.id where l.owner_id=${u} and l.subscription is null),0)
    +coalesce((select sum(reward) from post_fees where author=${u}),0)
    -coalesce((select sum(budget_cents) from subscriptions where follower=${u}),0)
    +coalesce((select sum(case when s.creator=${u} then w.lead_fee else w.gross-w.lead_fee end)
      from copy_withdrawals w join subscriptions s on s.id=w.subscription_id
      where s.creator=${u} or s.follower=${u}),0) as available`;
  return Number(r.available);
}
async function closeLot(q: Tx, id: string, now: number) {
  const [l] =
    await q`update lots l set closed=${now},exit_price=case when coalesce(l.trade_side,p.side)='YES' then yes else 100-yes end
 from posts p,quotes m where l.id=${id} and l.closed is null and l.post=p.id and p.market_id=m.market returning l.*,p.market_id,p.side`;
  check(l, "Already closed");
  if (l.subscription)
    await q`insert into paper_movements values(${l.subscription},${"sell:" + id},${l.market_id},${l.side},${l.qty * l.exit_price},${-l.qty},${now})`;
  else {
    const [f] = await q`select * from leader_fills where id=${id}`;
    if (f) {
      await q`insert into leader_fills values(${uid()},${uid()},${l.post},${f.strategy_id},${l.market_id},${l.side},'SELL',${l.qty},${l.exit_price * 100},0,${now},'sandbox')`;
      await q`update copy_attempts set status='expired',reason='Trader exited' where fill_id=${id} and status='pending'`;
      for (const row of await q`select l.id from lots l join subscriptions s on s.id=l.subscription where l.post=${l.post} and l.closed is null and s.mode='auto'`)
        await closeLot(q, row.id, now);
    }
  }
}
async function copy(q: Tx, sid: string, fid: string, now: number, expected?: unknown) {
  const [r] =
    await q`select s.*,r.subscription_id configured,r.ratio_pct,f.post_id,f.market_id,f.side,f.price_bp,f.quantity,m.yes from copy_balances s
 left join copy_limits r on r.subscription_id=s.id
 join copy_attempts a on a.subscription_id=s.id join leader_fills f on f.id=a.fill_id join quotes m on m.market=f.market_id
 where s.id=${sid} and f.id=${fid} and a.status='pending' and s.mode in ('auto','confirm')`;
  check(r, "This signal is no longer available");
  const [openMarket] = await q`select id from markets where id=${r.market_id} and closes_ms>${now}`;
  check(openMarket, "Market closed");
  const price = r.side === "YES" ? r.yes : 100 - r.yes;
  check(expected === undefined || expected === price, "Price changed. Review the latest quote.");
  const available = Math.min(Number(r.liquid), Number(r.budget_cents) - Number(r.invested));
  const cap = Number(r.per_order_cents);
  const qty = r.configured
    ? copyContracts((Number(r.quantity) * r.price_bp) / 100, price, r.ratio_pct, cap, available)
    : Math.min(Number(r.quantity), Math.floor(Math.min(cap, available) / price));
  const reason =
    price * 100 > r.price_bp + r.max_gap_bp ? "Price gap exceeded" : qty < 1 ? "Budget too small" : null;
  if (reason) {
    await q`update copy_attempts set status='skipped',reason=${reason},processed_ms=${now} where subscription_id=${sid} and fill_id=${fid}`;
    return;
  }
  await q`insert into lots values(${uid()},${r.follower},${r.post_id},${sid},${price},${qty},${now},null,null)`;
  await q`insert into paper_movements values(${sid},${"buy:" + fid},${r.market_id},${r.side},${-price * qty},${qty},${now})`;
  await q`update copy_attempts set status='filled',processed_ms=${now},quantity=${qty},price_bp=${price * 100},fee_cents=0,snapshot_ref='sandbox' where subscription_id=${sid} and fill_id=${fid}`;
}
async function leadFill(
  q: Tx,
  {
    u,
    token,
    fid,
    pid,
    sid,
    id,
    side,
    qty,
    price,
    now,
    fee,
  }: {
    u: string;
    token: string;
    fid: string;
    pid: string;
    sid: string;
    id: string;
    side: string;
    qty: number;
    price: number;
    now: number;
    fee: number;
  },
) {
  await q`insert into leader_fills values(${fid},${token},${pid},${sid},${id},${side},'BUY',${qty},${100 * price},${fee},${now},'sandbox')`;
  await q`insert into lots values(${fid},${u},${pid},null,${price},${qty},${now},null,null)`;
  for (const s of await q`select * from subscriptions where strategy_id=${sid} and mode in ('confirm','auto') and follower not in (select member from lead_registrations)`) {
    await q`insert into copy_attempts(subscription_id,fill_id,strategy_id,status) values(${s.id},${fid},${sid},'pending')`;
    if (s.mode === "auto") await copy(q, s.id, fid, now);
  }
}
// Close only this allocation's lots at the observed quotes. A price jump can overshoot the stop.
async function checkStops(q: Tx, now: number) {
  const hits = await q`select s.id from subscriptions s join copy_limits c on c.subscription_id=s.id
 join lots l on l.subscription=s.id join posts p on p.id=l.post join quotes m on m.market=p.market_id
 where c.stop_cents is not null and s.mode in ('confirm','auto')
 group by s.id,c.stop_cents having sum((coalesce(l.exit_price,case when p.side='YES' then m.yes else 100-m.yes end)-l.entry)*l.qty)<= -c.stop_cents`;
  for (const { id } of hits) {
    await q`update subscriptions set mode='stopped' where id=${id}`;
    await q`update copy_limits set triggered_ms=${now} where subscription_id=${id}`;
    await q`update copy_attempts set status='declined',reason='Loss limit reached' where subscription_id=${id} and status='pending'`;
    for (const lot of await q`select id from lots where subscription=${id} and closed is null`)
      await closeLot(q, lot.id, now);
  }
}
export async function simulate(
  db: postgres.Sql,
  b: Record<string, unknown>,
  selected?: { mid: string; title: string; price: number; close: number },
) {
  const u = field(b.user, 60),
    action = field(b.action, 30);
  return db.begin(async (q) => {
    // A single ordered stream for the small local simulator, including resets of expired trials.
    await q`select pg_advisory_xact_lock(680117)`;
    const now = Date.now();
    check((await q`select id from members where id=${u}`).length);
    for (const s of await q`select id from subscriptions where trial and mode='auto' and start_ms<=${now - week}`) {
      await q`update subscriptions set mode='stopped' where id=${s.id}`;
      for (const l of await q`select id from lots where subscription=${s.id} and closed is null`)
        await closeLot(q, l.id, now);
    }
    let isLead = (await q`select member from lead_registrations where member=${u}`).length > 0;
    if (
      action !== "read" &&
      (
        await q`insert into requests values(${u},${field(b.token, 64)}) on conflict do nothing returning token`
      ).length
    ) {
      const id = String(b.id || "");
      switch (action) {
        case "paperCredit":
          check(
            (await q`update members set paper_credit=100000 where id=${u} and paper_credit=0 returning id`)
              .length,
            "Test credit already claimed.",
          );
          break;
        case "profile": {
          const handle = field(b.handle, 32).toLowerCase();
          check(/^[a-z0-9_]{3,32}$/.test(handle), "Use 3–32 letters, numbers or underscores.");
          const optional = (value: unknown, max: number) =>
            typeof value === "string" && !value.trim() ? "" : field(value, max);
          const bio = optional(b.bio, 180),
            location = optional(b.location, 60),
            website = optional(b.website, 250),
            avatar = optional(b.avatar, 100000);
          check(
            !website || (/^https?:\/\//i.test(website) && URL.canParse(website)),
            "Enter an HTTP or HTTPS URL.",
          );
          check(!avatar || /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(avatar), "Invalid photo.");
          check(
            !(await q`select id from members where handle=${handle} and id<>${u}`).length,
            "That username is taken.",
          );
          await q`update members set handle=${handle},bio=${bio},location=${location},website=${website},avatar=${avatar} where id=${u}`;
          break;
        }
        case "follow":
          if (!(await q`delete from follows where follower=${u} and creator=${id} returning creator`).length)
            await q`insert into follows values(${u},${id})`;
          break;
        case "react": {
          const kind = field(b.kind);
          if (
            !(await q`delete from reactions where member=${u} and post=${id} and kind=${kind} returning kind`)
              .length
          )
            await q`insert into reactions values(${u},${id},${kind})`;
          break;
        }
        case "reply":
          await q`insert into replies values(${uid()},${id},${u},${field(b.body)},${now})`;
          break;
        case "activateStudioCopy": {
          check(!isLead, "Lead traders cannot copy other traders.");
          const cap = amount(b.cap);
          const ratio = b.ratio === null ? null : amount(b.ratio,500);
          const budget=b.budget_cents==null?null:amount(b.budget_cents,10000000);
          const maxOpen=b.max_open==null?null:amount(b.max_open,100);
          const gap=b.gap_cents??null, side=b.copy_side??null;
          check(budget===null || budget>=cap,"Per-order amount exceeds open budget.");
          check(gap===null || (typeof gap==="number" && Number.isInteger(gap) && gap>=0 && gap<=99));
          check(side===null || side==="YES" || side==="NO");
          const rows = await q`insert into studio_copy_plans(follower,creator,started_ms,cap_cents,ratio_pct,budget_cents,max_open,gap_cents,copy_side)
            select ${u},s.creator,${now},${cap},${ratio},${budget},${maxOpen},${gap},${side} from strategies s
            join lead_registrations l on l.member=s.creator join members m on m.id=s.creator
            where s.id=${id} and s.creator<>${u} and s.status='active'
              and exists(select from studio_tickets t where 'solana:'||t.owner_address=m.auth_subject
                and t.kind='open' and t.signature is not null and t.copied_position is null)
            on conflict(follower,creator) do update set cap_cents=excluded.cap_cents,ratio_pct=excluded.ratio_pct,
              budget_cents=excluded.budget_cents,max_open=excluded.max_open,gap_cents=excluded.gap_cents,copy_side=excluded.copy_side
            returning creator`;
          check(rows.length,"Lead unavailable.");
          break;
        }
        case "stopCopyTrader": {
          const creator = field(b.id, 60);
          await q`delete from studio_copy_plans where follower=${u} and creator=${creator}`;
          await q`with stopped as (
            update subscriptions set mode='stopped'
            where follower=${u} and creator=${creator} and mode<>'stopped' returning id
          ) update copy_attempts set status='declined'
          where status='pending' and subscription_id in (select id from stopped)`;
          break;
        }
        case "stopStudioCopy":
          await q`delete from studio_copy_plans where follower=${u} and creator=${id}`;
          break;
        case "registerLead": {
          check(!(await q`select from studio_copy_plans where follower=${u}`).length,"Stop active copy plans first.");
          check(b.confirm === true, "Confirm lead registration.");
          check(!isLead, "Already a lead trader.");
          check(
            !(await q`select id from subscriptions where follower=${u} and mode<>'stopped' limit 1`).length,
            "Stop all active copies before registering.",
          );
          await q`insert into lead_registrations values(${u},${now})`;
          if (!(await q`select id from strategies where creator=${u} and status<>'archived'`).length)
            await q`insert into strategies values(${uid()},${u},${b.title ? field(b.title, 50) : "Trade history"},${b.body ? field(b.body) : ""},${now},'active')`;
          else
            await q`update strategies set status='active' where creator=${u} and status='paused'`;
          isLead = true;
          break;
        }
        case "quote":
          await q`update quotes set yes=${amount(b.price, 99)} where market=${id} and snapshot_ms is null`;
          break;
        case "snapshot": {
          const mid = field(b.mid, 24);
          check(eventCategories.some((t) => t === b.topic));
          check(/^PM-\d+$/.test(mid) && typeof b.close === "number" && b.close > now);
          await q`insert into markets values(${mid},'snapshot',${mid},${field(b.title)},'',${b.close},'open') on conflict(id) do update set question=excluded.question,closes_ms=excluded.closes_ms`;
          await q`insert into quotes values(${mid},${amount(b.price, 99)},${field(b.topic)},${now}) on conflict(market) do update set yes=excluded.yes,snapshot_ms=excluded.snapshot_ms`;
          break;
        }
        case "market": {
          const mid = uid();
          check(eventCategories.some((t) => t === b.topic));
          await q`insert into markets values(${mid},'sandbox',${mid},${field(b.title, 140)},'',4102444800000,'open')`;
          await q`insert into quotes values(${mid},${amount(b.price, 99)},${field(b.topic)})`;
          break;
        }
        case "post": {
          const pid = uid(),
            side = field(b.side);
          check(side === "YES" || side === "NO", "Choose a prediction.");
          const sid = b.strategy ? field(b.strategy) : null;
          if (selected) {
            check(selected.mid === id && selected.close > now, "Market closed.");
            await q`insert into markets values(${id},'snapshot',${id},${selected.title},'',${selected.close},'open')
              on conflict(id) do update set question=excluded.question,closes_ms=excluded.closes_ms`;
            await q`insert into quotes values(${id},${amount(selected.price, 99)},'Polymarket',${now})
              on conflict(market) do update set yes=excluded.yes,snapshot_ms=excluded.snapshot_ms`;
          }
          check(!sid || !b.shareLot, "Share an existing position separately from a new trade.");
          if (!b.shareLot)
            check(
              (await q`select id from markets where id=${id} and state='open' and closes_ms>${now}`).length,
              "Market closed.",
            );
          if (sid) {
            check(isLead, "Register as a lead trader first.");
            check(
              (await q`select id from strategies where id=${sid} and creator=${u} and status<>'archived'`)
                .length,
              "Select your own strategy.",
            );
          }
          const source = b.source ? field(b.source) : null;
          check(!source || (/^https?:\/\//i.test(source) && URL.canParse(source)), "Enter an HTTP(S) link");
          await q`insert into posts values(${pid},${u},${sid},${id},${side},${field(b.body)},${source},${now},null)`;
          if (b.shareLot) {
            const [saved] = await q`insert into shared_positions
              select ${pid},l.id,v.mark,(v.mark-l.entry)*l.qty-coalesce(f.fee,0)
              from lots l join posts origin on origin.id=l.post join quotes m on m.market=origin.market_id
              left join post_fees f on f.lot=l.id
              cross join lateral (select case when ${side}='YES' then m.yes else 100-m.yes end as mark) v
              where l.id=${field(b.shareLot)} and l.owner_id=${u} and l.closed is null
              and origin.market_id=${id} and coalesce(l.trade_side,origin.side)=${side}
              and v.mark=${amount(b.price, 99)} returning post_id`;
            check(saved, "Position or price changed. Refresh and review before sharing.");
          }
          if (!sid) break;
          const [m] =
            await q`select yes from quotes join markets on market=id where market=${id} and closes_ms>${now}`;
          check(m, "Market closed");
          const price = side === "YES" ? m.yes : 100 - m.yes,
            qty = amount(b.qty),
            fid = uid();
          check(price === b.price, "Quote changed. Refresh and review again.");
          check((await cash(q, u)) >= qty * price, "Insufficient free simulation balance");
          await leadFill(q, { u, token: field(b.token), fid, pid, sid, id, side, qty, price, now, fee: 0 });
          break;
        }
        case "subscribe": {
          check(!isLead, "Lead traders cannot copy other traders.");
          const budget = amount(b.budget);
          check(budget <= (await cash(q, u)), "Insufficient free simulation balance");
          const mode = field(b.mode);
          check(["auto", "trial", "confirm"].includes(mode));
          check(typeof b.gap === "number" && Number.isInteger(b.gap) && b.gap >= 0 && b.gap <= 99);
          const subscription = uid();
          const sizing = field(b.sizing ?? "legacy");
          check(["legacy", "ratio", "fixed"].includes(sizing), "Invalid sizing");
          const ratio = sizing === "ratio" ? amount(b.ratio, 500) : null;
          const stop = b.stop == null ? null : amount(b.stop, budget);
          check(sizing !== "legacy" || (stop === null && b.ratio == null), "Select a sizing method");
          check(
            !(
              await q`select id from subscriptions where follower=${u} and strategy_id=${id} and mode<>'stopped'`
            ).length,
            "Already copying this trader.",
          );
          await q`insert into subscriptions select ${subscription},${u},id,creator,${now},${mode === "trial" ? "auto" : mode},${budget},${amount(b.cap, budget)},${b.gap * 100},${mode === "trial"} from strategies where id=${id} and creator<>${u} and status='active' and creator in (select member from lead_registrations) returning id`.then(
            (rows) => check(rows.length, "Trader not available."),
          );
          if (sizing !== "legacy")
            await q`insert into copy_limits(subscription_id,ratio_pct,stop_cents) values(${subscription},${ratio},${stop})`;
          break;
        }
        case "studioCopyStatus": {
          check(isLead && typeof b.enabled==="boolean","Only leads can change copy access.");
          const changed=await q`update strategies set status=${b.enabled?"active":"paused"}
            where creator=${u} and status<>'archived' returning id`;
          if (b.enabled) check(changed.length, "No lead strategy available.");
          if (!b.enabled) {
            await q`delete from studio_copy_plans where creator=${u}`;
            await q`update subscriptions set mode='stopped' where creator=${u} and mode<>'stopped'`;
            await q`update copy_attempts set status='declined',reason='Lead disabled copying'
              where status='pending' and subscription_id in (select id from subscriptions where creator=${u})`;
            // The registration gates both Studio orders and copy plans. Release it atomically.
            await q`delete from lead_registrations where member=${u}`;
            isLead = false;
          }
          break;
        }
        case "intake": {
          check(isLead, "Register as a lead trader first.");
          check(typeof b.paused === "boolean");
          const changed =
            await q`update strategies set status=${b.paused ? "paused" : "active"} where creator=${u} and id=${id} returning id`;
          check(changed.length);
          break;
        }
        case "removeCopier": {
          const changed =
            await q`update subscriptions set mode='stopped' where creator=${u} and id=${id} and mode<>'stopped' returning id`;
          check(changed.length);
          await q`update copy_attempts set status='declined',reason='Removed by creator' where subscription_id=${id} and status='pending'`;
          break;
        }
        case "withdraw": {
          const [preview] = await q`select * from copy_balances where id=${id} and follower=${u}`;
          check(preview && Number(preview.gross) > 0, "No copy cash available to withdraw.");
          check(
            Number(preview.gross) === b.gross &&
              Number(preview.lead_fee) === b.leadFee &&
              Number(preview.withdrawn) === b.previous,
            "Balance changed. Refresh and review withdrawal.",
          );
          await q`insert into copy_withdrawals values(${uid()},${id},${preview.gross},${preview.profit},${preview.lead_fee},${now})`;
          break;
        }
        case "stop":
          await q`update subscriptions set mode='stopped' where id=${id} and follower=${u}`;
          await q`update copy_attempts set status='declined' where status='pending' and subscription_id in (select id from subscriptions where id=${id} and follower=${u})`;
          break;
        case "accept":
        case "decline": {
          if (action === "accept") check(!isLead, "Lead traders cannot copy other traders.");
          const sid = field(b.sid);
          check((await q`select id from subscriptions where follower=${u} and id=${sid}`).length);
          if (action === "accept") await copy(q, sid, id, now, b.price);
          else
            await q`update copy_attempts set status='declined' where subscription_id=${sid} and fill_id=${id} and status='pending'`;
          break;
        }
        case "sell":
          check(
            (
              await q`select l.id from lots l join posts p on p.id=l.post join quotes m on m.market=p.market_id where l.owner_id=${u} and l.id=${id} and (case when coalesce(l.trade_side,p.side)='YES' then m.yes else 100-m.yes end)=${amount(b.price, 99)}`
            ).length,
            "Price changed. Refresh first.",
          );
          await closeLot(q, id, now);
          break;
        case "buy": {
          const [m] =
            await q`select yes,author,market_id from posts join quotes on market=market_id join markets m on m.id=market_id where posts.id=${id} and m.closes_ms>${now} and m.state='open'`;
          check(m);
          check(b.side === "YES" || b.side === "NO", "Select YES or NO");
          const price = b.side === "YES" ? m.yes : 100 - m.yes,
            qty = amount(b.qty);
          const { fee, reward, total } = directCost(qty, price, m.author === u);
          check(
            price === b.price && total <= (await cash(q, u)),
            "Price or balance changed. Refresh before placing this order.",
          );
          const lot = uid();
          if (b.broadcast === true) {
            check(isLead, "Register as a lead trader first.");
            const [strategy] =
              await q`select id from strategies where creator=${u} and status<>'archived' order by created_ms limit 1`;
            check(strategy, "No lead strategy available.");
            const sid = strategy.id,
              pid = uid();
            const body = "Opened " + qty + " " + b.side + " at " + price + "¢";
            await q`insert into posts values(${pid},${u},${sid},${m.market_id},${b.side},${body},null,${now},${id})`;
            await leadFill(q, {
              u,
              token: field(b.token),
              fid: lot,
              pid,
              sid,
              id: m.market_id,
              side: b.side,
              qty,
              price,
              now,
              fee,
            });
          } else
            await q`insert into lots values(${lot},${u},${id},null,${price},${qty},${now},null,null,${b.side})`;
          await q`insert into post_fees values(${lot},${m.author},${fee},${reward})`;
          break;
        }
        default:
          throw new Invalid("Unknown action");
      }
      if (selected || action === "quote" || action === "snapshot" || action === "accept")
        await checkStops(q, now);
      if (selected || ["post", "quote", "snapshot", "buy", "sell"].includes(action))
        await q`select record_lead_performance(${now})`;
    }
    return {
      viewer: u,
      studioPlans: await q`select p.creator,p.cap_cents,p.ratio_pct,p.started_ms,p.budget_cents,p.max_open,p.gap_cents,p.copy_side,
        array(select t.position from studio_tickets t where 'solana:'||t.owner_address=m.auth_subject
          and t.kind='open' and t.signature is not null and t.copied_position is null and t.confirmed_at>=p.started_ms
          and not exists(select from studio_tickets c where c.position=t.position and c.kind='close' and c.signature is not null)
          and not exists(select from studio_tickets c join members me on me.auth_subject='solana:'||c.owner_address
            where me.id=p.follower and c.copied_position=t.position and c.kind='open' and c.signature is not null)
          order by t.confirmed_at desc) as pending
        from studio_copy_plans p join members m on m.id=p.creator where p.follower=${u}`,
      isLead,
      credited: (await q`select paper_credit from members where id=${u}`)[0].paper_credit > 0,
      cash: await cash(q, u),
      earnings:
        await q`select case when l.trade_side is null then coalesce(p.prior_post,l.post) else l.post end as post,sum(f.reward)::int as amount,count(*)::int as orders from post_fees f join lots l on l.id=f.lot join posts p on p.id=l.post where f.author=${u} and l.owner_id<>${u} group by case when l.trade_side is null then coalesce(p.prior_post,l.post) else l.post end`,
      copiers: await q`select s.id,s.follower,s.strategy_id,s.mode,s.trial,s.start_ms,
          (select count(*)::int from lots where subscription=s.id and closed is null) open_count
          from subscriptions s where creator=${u} and mode<>'stopped' order by start_ms desc`,
      members:
        await q`select id,handle,bio,location,website,avatar,exists(select from follows where follower=${u} and creator=members.id) following from members order by handle`,
      strategies:
        await q`with leads as (
          select distinct m.id,o.owner_address from studio_tickets o
          join members m on m.auth_subject='solana:'||o.owner_address
          join lead_registrations r on r.member=m.id
          where o.kind='open' and o.signature is not null and o.copied_position is null
        ), copies as (
          select lead_subject,count(*)::int as n from studio_copy_pairs group by lead_subject
        )
        select t.*,l.owner_address lead_address,coalesce(c.n,0) chain_copiers,(select max(observed_ms) from lead_performance where strategy_id=t.id) performance_ms,exists(select from lead_registrations where member=t.creator) registered,(select count(*)::int from subscriptions s where s.strategy_id=t.id and s.mode<>'stopped') copier_count from strategies t left join leads l on l.id=t.creator left join copies c on c.lead_subject='solana:'||l.owner_address order by t.created_ms desc`,
      markets: await ticketMarkets(q),
      posts:
        await q`select p.*,f.id signal,dt.signature as devnet_tx,vm.question as vault_title,
          coalesce(dt.fee_micros/10000.0,f.fee_cents,fees.fee,0)::float8 fee_cents,coalesce(ds.qty,l.qty) qty,coalesce(ds.entry,l.entry) entry,
          case when ds.ticket is null then l.exit_price else dc.exit_cents end exit_price,
          case when sp.post_id is not null then json_build_object('qty',l.qty,'entry',l.entry,'mark',sp.mark,'pnl',sp.pnl_cents) end as snapshot
          from posts p left join markets vm on vm.id=p.market_id and vm.venue='vault'
          left join shared_positions sp on sp.post_id=p.id
          left join studio_shares ds on ds.post_id=p.id
          left join studio_tickets dt on dt.digest=ds.ticket and dt.signature is not null
          left join studio_tickets dc on dc.position=dt.position and dc.kind='close' and dc.signature is not null
          left join leader_fills f on f.post_id=p.id and f.action='BUY'
          left join lots l on l.id=coalesce(sp.lot_id,f.id)
          left join post_fees fees on fees.lot=l.id order by published_ms desc`,
      reactions: await q`select * from reactions where kind in ('share','like') or member=${u}`,
      replies: await q`select * from replies order by created_ms`,
      subscriptions:
        await q`select s.*,r.subscription_id configured,r.ratio_pct,r.stop_cents,r.triggered_ms from copy_balances s left join copy_limits r on r.subscription_id=s.id where follower=${u} order by start_ms desc`,
      payouts:
        await q`select w.id,s.strategy_id,w.paid_ms,w.lead_fee,s.follower from copy_withdrawals w join subscriptions s on s.id=w.subscription_id where s.creator=${u} and w.lead_fee>0 order by w.paid_ms desc`,
      withdrawals:
        await q`select w.*,s.strategy_id from copy_withdrawals w join subscriptions s on s.id=w.subscription_id where s.follower=${u} order by w.paid_ms desc`,
      attempts:
        await q`select a.*,f.post_id,f.price_bp/100 as entry from copy_attempts a join subscriptions s on s.id=a.subscription_id join leader_fills f on f.id=a.fill_id where s.follower=${u} order by f.filled_ms desc`,
      lots: await q`select l.*,coalesce(f.fee,0) fee,
            case when l.subscription is null and l.trade_side is null then
              (select count(*)::int from lots linked where linked.post=l.post and linked.subscription is not null)
              else 0 end as copy_count
            from lots l left join post_fees f on f.lot=l.id where owner_id=${u} order by opened desc`,
    };
  });
}
