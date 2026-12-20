BEGIN;
CREATE TABLE IF NOT EXISTS reactions (
 member text references members, post text references posts,
 kind text check(kind in ('like','save','share','report')), primary key(member,post,kind)
);
CREATE TABLE IF NOT EXISTS quotes (
 market text primary key references markets, yes integer not null check(yes between 1 and 99)
);
CREATE TABLE IF NOT EXISTS lots (
 id text primary key, owner_id text not null references members, post text not null references posts,
 subscription text references subscriptions, entry integer not null check(entry between 1 and 99),
 qty integer not null check(qty>0), opened bigint not null,
 exit_price integer check(exit_price between 0 and 100), closed bigint,
 unique(subscription,post)
);
CREATE TABLE IF NOT EXISTS requests (member text references members, token text, primary key(member,token));
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS trial boolean not null default false;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS topic text;
UPDATE quotes SET topic=case market when 'sport' then 'Sports' when 'space' then 'Science' else 'Technology' end WHERE topic IS NULL;
-- Independent trades may take the opposite side to the source post.
ALTER TABLE lots ADD COLUMN IF NOT EXISTS trade_side text CHECK(trade_side IN ('YES','NO'));
CREATE TABLE IF NOT EXISTS post_fees (
 lot text primary key references lots, author text not null references members,
 fee int not null check(fee>=0), reward int not null check(reward between 0 and fee)
);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS snapshot_ms bigint;
CREATE TABLE IF NOT EXISTS shared_positions (
 post_id text PRIMARY KEY REFERENCES posts, lot_id text NOT NULL REFERENCES lots,
 mark integer NOT NULL CHECK(mark between 1 and 99), pnl_cents bigint NOT NULL
);
-- Withdrawals are immutable settlements. Never charge a share on the return of principal.
CREATE TABLE IF NOT EXISTS copy_withdrawals (
 id text PRIMARY KEY, subscription_id text NOT NULL REFERENCES subscriptions,
 gross bigint NOT NULL CHECK(gross>0), profit bigint NOT NULL CHECK(profit BETWEEN 0 AND gross),
 lead_fee bigint NOT NULL CHECK(lead_fee BETWEEN 0 AND profit), paid_ms bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS copy_withdrawals_by_subscription ON copy_withdrawals(subscription_id);
CREATE TABLE IF NOT EXISTS copy_limits (
 subscription_id text PRIMARY KEY REFERENCES subscriptions,
 ratio_pct integer CHECK (ratio_pct between 1 and 500),
 stop_cents integer CHECK (stop_cents > 0),
 triggered_ms bigint
);
CREATE OR REPLACE VIEW copy_balances AS
WITH flows AS (
 SELECT subscription, sum((exit_price-entry)*qty) AS realized,
 sum(entry*qty) FILTER (WHERE closed IS NULL) AS invested FROM lots GROUP BY subscription
), paid AS (
 SELECT subscription_id,sum(gross) AS returned,sum(profit) AS shared,sum(lead_fee) AS fees
 FROM copy_withdrawals GROUP BY subscription_id
), balances AS (
 SELECT s.*,coalesce(f.realized,0)::bigint AS realized,
 coalesce(f.invested,0)::bigint AS invested,coalesce(w.returned,0)::bigint AS withdrawn,
 coalesce(w.shared,0)::bigint AS shared,coalesce(w.fees,0)::bigint AS fees
 FROM subscriptions s LEFT JOIN flows f ON f.subscription=s.id LEFT JOIN paid w ON w.subscription_id=s.id
), available AS (
 SELECT *,budget_cents+realized-invested-withdrawn AS liquid,
 greatest(realized-shared,0) AS unpaid FROM balances
), preview AS (
 SELECT *,least(unpaid,liquid) AS profit,
 CASE WHEN mode='stopped' THEN liquid ELSE least(unpaid,liquid) END AS gross FROM available
)
SELECT *,CASE WHEN trial THEN 0 ELSE greatest(0,((shared+profit+5)/10)-fees) END AS lead_fee FROM preview;
ALTER TABLE members ADD COLUMN IF NOT EXISTS bio text NOT NULL DEFAULT '';
ALTER TABLE members ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '';
ALTER TABLE members ADD COLUMN IF NOT EXISTS website text NOT NULL DEFAULT '';
ALTER TABLE members ADD COLUMN IF NOT EXISTS avatar text NOT NULL DEFAULT '';
ALTER TABLE members ADD COLUMN IF NOT EXISTS paper_credit integer NOT NULL DEFAULT 0 CHECK(paper_credit IN (0,100000));
CREATE TABLE IF NOT EXISTS login_challenges (
 nonce text PRIMARY KEY, address text NOT NULL, origin text NOT NULL,
 message text NOT NULL, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS lead_registrations (
 member text PRIMARY KEY REFERENCES members,
 registered_ms bigint NOT NULL
);
-- Enforce the same role rules for imports and seed scripts as for API writes.
CREATE OR REPLACE FUNCTION guard_copy_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(680117);
  IF TG_TABLE_NAME = 'lead_registrations' THEN
    IF EXISTS (SELECT FROM subscriptions WHERE follower=NEW.member AND mode<>'stopped') THEN
      RAISE EXCEPTION 'Stop all active copies before registering.';
    END IF;
  ELSIF NEW.mode<>'stopped' THEN
    IF EXISTS (SELECT FROM lead_registrations WHERE member=NEW.follower) THEN
      RAISE EXCEPTION 'Lead traders cannot copy other traders.';
    END IF;
    IF NOT EXISTS (SELECT FROM lead_registrations WHERE member=NEW.creator) THEN
      RAISE EXCEPTION 'Trader not available.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER guard_lead BEFORE INSERT OR UPDATE OF member ON lead_registrations
 FOR EACH ROW EXECUTE FUNCTION guard_copy_role();
CREATE OR REPLACE TRIGGER guard_copy BEFORE INSERT OR UPDATE OF follower,creator,mode ON subscriptions
 FOR EACH ROW EXECUTE FUNCTION guard_copy_role();
CREATE TABLE IF NOT EXISTS wallet_sessions (
 digest text PRIMARY KEY, member text NOT NULL REFERENCES members,
 origin text NOT NULL, expires timestamptz NOT NULL
);
-- A total can be recovered from old fills only when no earlier lot remains unpriced.
CREATE TABLE IF NOT EXISTS lead_performance (
 strategy_id text REFERENCES strategies ON DELETE CASCADE,
 observed_ms bigint NOT NULL, total bigint NOT NULL, realized bigint NOT NULL,
 PRIMARY KEY(strategy_id,observed_ms)
);
WITH events AS (
 SELECT f.strategy_id,l.opened AS at_ms,1 AS change,-f.fee_cents AS delta,0 AS settled
 FROM leader_fills f JOIN lots l ON l.id=f.id WHERE f.action='BUY'
 UNION ALL
 SELECT f.strategy_id,l.closed,-1,(l.exit_price-l.entry)*l.qty::bigint,
        (l.exit_price-l.entry)*l.qty::bigint-f.fee_cents
 FROM leader_fills f JOIN lots l ON l.id=f.id WHERE f.action='BUY' AND l.closed IS NOT NULL
), balances AS (
 SELECT strategy_id,at_ms,sum(sum(change)) OVER w AS held,
        sum(sum(delta)) OVER w AS net,sum(sum(settled)) OVER w AS realized,
        count(*) FILTER (WHERE change=1) AS opened
 FROM events GROUP BY strategy_id,at_ms
 WINDOW w AS (PARTITION BY strategy_id ORDER BY at_ms)
)
INSERT INTO lead_performance SELECT strategy_id,at_ms,net,realized FROM balances
 WHERE held=opened ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION record_lead_performance(stamp bigint) RETURNS void LANGUAGE sql AS $$
 WITH marks AS (
   SELECT f.strategy_id,l.closed,
     (coalesce(l.exit_price,case when f.side='YES' then q.yes else 100-q.yes end)-l.entry)*l.qty::bigint-f.fee_cents AS pnl
   FROM leader_fills f JOIN lots l ON l.id=f.id JOIN quotes q ON q.market=f.market_id
   WHERE f.action='BUY'
 ), totals AS (
   SELECT strategy_id,sum(pnl) AS total,coalesce(sum(pnl) FILTER (WHERE closed IS NOT NULL),0) AS realized
   FROM marks GROUP BY strategy_id
 )
 INSERT INTO lead_performance
 SELECT t.strategy_id,stamp,t.total,t.realized FROM totals t
 LEFT JOIN LATERAL (SELECT total,realized FROM lead_performance p WHERE p.strategy_id=t.strategy_id
                    ORDER BY observed_ms DESC LIMIT 1) prev ON true
 WHERE (t.total,t.realized) IS DISTINCT FROM (prev.total,prev.realized)
 ON CONFLICT (strategy_id,observed_ms) DO UPDATE SET total=excluded.total,realized=excluded.realized;
$$;
SELECT record_lead_performance((extract(epoch FROM clock_timestamp())*1000)::bigint);
CREATE TABLE IF NOT EXISTS studio_markets (
  market text PRIMARY KEY REFERENCES markets,
  address text UNIQUE NOT NULL,
  created_tx text UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_tickets (
  digest text PRIMARY KEY,
  owner_address text NOT NULL,
  market text NOT NULL REFERENCES studio_markets,
  position text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('open','close','withdraw')),
  source_lot text REFERENCES lots,
  copied_position text,
  signature text UNIQUE,
  confirmed_at bigint,
  issued_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((signature IS NULL) = (confirmed_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS studio_done ON studio_tickets(position,kind) WHERE signature IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS studio_imported ON studio_tickets(source_lot) WHERE signature IS NOT NULL;
ALTER TABLE studio_tickets ADD COLUMN IF NOT EXISTS share_micros bigint NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS studio_history (
 owner_address text NOT NULL, at_ms bigint NOT NULL, total bigint NOT NULL, realized bigint NOT NULL,
 PRIMARY KEY(owner_address, at_ms)
);
UPDATE strategies SET title='Trade history' WHERE title='Paper trades';
CREATE OR REPLACE FUNCTION guard_studio_roles() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(680117);
  IF TG_TABLE_NAME='lead_registrations' THEN
    IF EXISTS (
      SELECT FROM studio_tickets t JOIN members m ON m.auth_subject='solana:'||t.owner_address
      WHERE m.id=NEW.member AND t.copied_position IS NOT NULL AND t.kind='open'
        AND (t.signature IS NOT NULL OR t.issued_at>now()-interval '2 minutes')
        AND NOT EXISTS(SELECT FROM studio_tickets c WHERE c.position=t.position AND c.kind='close' AND c.signature IS NOT NULL)
    ) THEN RAISE EXCEPTION 'Close Devnet copies before registering.'; END IF;
  ELSIF NEW.copied_position IS NOT NULL AND EXISTS (
    SELECT FROM members m JOIN lead_registrations r ON r.member=m.id
    WHERE m.auth_subject='solana:'||NEW.owner_address
  ) THEN RAISE EXCEPTION 'Lead traders cannot copy other traders.';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER guard_studio_lead BEFORE INSERT ON lead_registrations
 FOR EACH ROW EXECUTE FUNCTION guard_studio_roles();
CREATE OR REPLACE TRIGGER guard_studio_copy BEFORE INSERT ON studio_tickets
 FOR EACH ROW EXECUTE FUNCTION guard_studio_roles();
ALTER TABLE studio_tickets ADD COLUMN IF NOT EXISTS post_id text REFERENCES posts;
ALTER TABLE studio_tickets ADD COLUMN IF NOT EXISTS fee_micros bigint NOT NULL DEFAULT 0 CHECK(fee_micros>=0);
ALTER TABLE studio_tickets ADD COLUMN IF NOT EXISTS reward_micros bigint NOT NULL DEFAULT 0 CHECK(reward_micros BETWEEN 0 AND fee_micros);
ALTER TABLE studio_tickets ADD COLUMN IF NOT EXISTS intent uuid;
CREATE UNIQUE INDEX IF NOT EXISTS studio_post_intent ON studio_tickets(owner_address,intent);
CREATE TABLE IF NOT EXISTS studio_shares (
  post_id text PRIMARY KEY REFERENCES posts,
  ticket text NOT NULL REFERENCES studio_tickets,
  qty int NOT NULL CHECK(qty>0),
  entry int NOT NULL CHECK(entry BETWEEN 1 AND 99)
);
-- Only bind existing snapshots to a confirmed fill owned by the author, never by market alone.
INSERT INTO studio_shares
 SELECT p.id,t.digest,l.qty,l.entry FROM shared_positions sp
 JOIN posts p ON p.id=sp.post_id JOIN members m ON m.id=p.author
 JOIN lots l ON l.id=sp.lot_id AND l.owner_id=p.author
 JOIN studio_tickets t ON t.source_lot=l.id AND t.kind='open' AND t.signature IS NOT NULL
  AND t.market=p.market_id AND m.auth_subject='solana:'||t.owner_address
 ON CONFLICT DO NOTHING;
ALTER TABLE studio_tickets ADD COLUMN IF NOT EXISTS exit_cents int CHECK(exit_cents BETWEEN 1 AND 99);
-- Market price history
-- Local market prices change only when quotes are published. Never infer them from a trader's fills.
CREATE TABLE IF NOT EXISTS market_prices (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  market text NOT NULL REFERENCES quotes(market) ON DELETE CASCADE,
  yes integer NOT NULL CHECK (yes BETWEEN 1 AND 99),
  at_ms bigint
);
CREATE INDEX IF NOT EXISTS market_prices_order ON market_prices(market,seq);
CREATE OR REPLACE FUNCTION save_market_price() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.snapshot_ms IS NULL AND (TG_OP='INSERT' OR NEW.yes IS DISTINCT FROM OLD.yes) THEN
    INSERT INTO market_prices(market,yes,at_ms)
      VALUES (NEW.market,NEW.yes,floor(extract(epoch FROM clock_timestamp())*1000)::bigint);
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER record_market_price AFTER INSERT OR UPDATE OF yes ON quotes
FOR EACH ROW EXECUTE FUNCTION save_market_price();
-- Existing demo-v1 market and quote requests, in original order from seed-community-wallets.mjs.
-- The source did not preserve timestamps. Keep these undated rather than assigning trade times.
WITH original(market,prices) AS (VALUES
 ('95f0676d-4b04-487e-8b4f-9fba6b9ba629',ARRAY[38,44,41]),
 ('43352085-a99d-451c-9b56-2b17294026ca',ARRAY[54,61,52]),
 ('93d739e0-44b6-4029-aecd-ef97ea77679e',ARRAY[49,56,62]),
 ('fb338a47-f2b8-487b-9ceb-ccf5c9ab41cd',ARRAY[65,58,63]))
INSERT INTO market_prices(market,yes)
SELECT q.market,v.price FROM original JOIN quotes q USING(market)
JOIN markets m ON m.id=q.market
CROSS JOIN LATERAL unnest(prices) WITH ORDINALITY v(price,i)
WHERE m.venue='sandbox' AND q.yes=prices[3]
AND NOT EXISTS(SELECT FROM market_prices h WHERE h.market=q.market)
ORDER BY q.market,v.i;
INSERT INTO market_prices(market,yes,at_ms)
SELECT q.market,q.yes,floor(extract(epoch FROM clock_timestamp())*1000)::bigint
FROM quotes q WHERE snapshot_ms IS NULL AND NOT EXISTS(SELECT FROM market_prices h WHERE h.market=q.market);
-- Original three sandbox creation quotes from bw-open.mjs. Reserve negative
-- sequence numbers for these pre-journal records, ahead of the first snapshot.
INSERT INTO market_prices(seq,market,yes) OVERRIDING SYSTEM VALUE
SELECT o.seq,q.market,o.opening
FROM (VALUES
  (-3,'c2274749-98db-45f0-b8a3-275a1a7e9a2f',45),
  (-2,'3e3ca762-d385-498b-ae93-b0c5ebc7ad45',62),
  (-1,'e5330c66-90c9-4192-afd3-dfe63c4f69ef',55)
) AS o(seq,market,opening)
JOIN quotes q USING(market)
JOIN markets m ON m.id=q.market AND m.venue='sandbox'
WHERE NOT EXISTS (SELECT FROM market_prices h WHERE h.market=q.market AND h.at_ms IS NULL)
ON CONFLICT DO NOTHING;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS archived_at timestamptz;
CREATE TABLE IF NOT EXISTS studio_copy_plans (
  follower text REFERENCES members(id) NOT NULL,
  creator text REFERENCES lead_registrations(member) NOT NULL,
  started_ms bigint NOT NULL,
  cap_cents integer NOT NULL CHECK(cap_cents BETWEEN 1 AND 100000),
  ratio_pct integer CHECK(ratio_pct BETWEEN 1 AND 500),
  PRIMARY KEY(follower,creator), CHECK (creator<>follower)
);
CREATE OR REPLACE VIEW studio_copy_pairs AS
SELECT a.auth_subject AS lead_subject, b.auth_subject AS follower_subject
FROM studio_copy_plans p JOIN members a ON a.id=p.creator JOIN members b ON b.id=p.follower
UNION
SELECT 'solana:'||o.owner_address,'solana:'||c.owner_address
FROM studio_tickets o JOIN studio_tickets c ON c.copied_position=o.position
WHERE o.kind='open' AND o.signature IS NOT NULL AND c.kind='open' AND c.signature IS NOT NULL
AND NOT EXISTS(SELECT FROM studio_tickets e WHERE e.position=c.position AND e.kind='close' AND e.signature IS NOT NULL);
ALTER TABLE studio_copy_plans
 ADD COLUMN IF NOT EXISTS budget_cents int CHECK(budget_cents BETWEEN 1 AND 10000000 AND budget_cents>=cap_cents),
 ADD COLUMN IF NOT EXISTS max_open int CHECK(max_open BETWEEN 1 AND 100),
 ADD COLUMN IF NOT EXISTS gap_cents int CHECK(gap_cents BETWEEN 0 AND 99),
 ADD COLUMN IF NOT EXISTS copy_side text CHECK(copy_side IN ('YES','NO'));
COMMIT;
