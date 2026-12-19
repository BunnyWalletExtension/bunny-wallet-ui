-- Proposed PostgreSQL schema for a separate paper-only pilot.
-- Server-generated text IDs, UTC epoch milliseconds, USD cents, price in 1/10000 USD.
-- Apply to an empty test database. No client write access.
BEGIN;
CREATE TABLE members (
 id text PRIMARY KEY NOT NULL, auth_subject text UNIQUE NOT NULL,
 handle text UNIQUE NOT NULL CHECK (handle=lower(handle) AND length(handle) BETWEEN 3 AND 32)
);
CREATE TABLE follows (
 follower text REFERENCES members NOT NULL, creator text REFERENCES members NOT NULL,
 PRIMARY KEY(follower,creator), CHECK(follower<>creator)
);
CREATE TABLE markets (
 id text PRIMARY KEY NOT NULL, venue text NOT NULL, external_id text NOT NULL,
 question text NOT NULL, rules_url text NOT NULL, closes_ms bigint NOT NULL,
 state text NOT NULL CHECK(state IN ('open','closed','disputed','yes','no','void')),
 UNIQUE(venue,external_id)
);
CREATE TABLE strategies (
 id text PRIMARY KEY NOT NULL, creator text NOT NULL REFERENCES members,
 title text NOT NULL, mandate text NOT NULL, created_ms bigint NOT NULL,
 status text NOT NULL CHECK(status IN ('active','paused','archived')), UNIQUE(id,creator)
);
CREATE TABLE posts (
 id text PRIMARY KEY NOT NULL, author text NOT NULL REFERENCES members,
 strategy_id text, market_id text NOT NULL REFERENCES markets,
 side text NOT NULL CHECK(side IN ('YES','NO')),
 body text NOT NULL, source_url text, published_ms bigint NOT NULL,
 prior_post text REFERENCES posts, FOREIGN KEY(strategy_id,author) REFERENCES strategies(id,creator),
 UNIQUE(id,strategy_id,market_id,side)
);
CREATE INDEX posts_feed ON posts(published_ms DESC,id);
CREATE TABLE replies (
 id text PRIMARY KEY NOT NULL, post_id text NOT NULL REFERENCES posts,
 author text NOT NULL REFERENCES members, body text NOT NULL, created_ms bigint NOT NULL
);
-- One isolated virtual budget per subscription. Never linked to real assets.
CREATE TABLE subscriptions (
 id text PRIMARY KEY NOT NULL, follower text NOT NULL REFERENCES members,
 strategy_id text NOT NULL, creator text NOT NULL, start_ms bigint NOT NULL,
 mode text NOT NULL CHECK(mode IN ('confirm','auto','paused','stopped')),
 budget_cents bigint NOT NULL CHECK(budget_cents>0),
 per_order_cents bigint NOT NULL CHECK(per_order_cents BETWEEN 1 AND budget_cents),
 max_gap_bp integer NOT NULL CHECK(max_gap_bp BETWEEN 0 AND 10000),
 CHECK(follower<>creator), FOREIGN KEY(strategy_id,creator) REFERENCES strategies(id,creator),
 UNIQUE(id,strategy_id)
);
CREATE UNIQUE INDEX one_live_subscription ON subscriptions(follower,strategy_id) WHERE mode<>'stopped';
-- Each row represents an actual server-simulated fill, never a post or intent.
CREATE TABLE leader_fills (
 id text PRIMARY KEY NOT NULL, request_id text UNIQUE NOT NULL,
 post_id text NOT NULL, strategy_id text NOT NULL, market_id text NOT NULL, side text NOT NULL,
 action text NOT NULL CHECK(action IN ('BUY','SELL')),
 quantity bigint NOT NULL CHECK(quantity>0), price_bp integer NOT NULL CHECK(price_bp BETWEEN 1 AND 9999),
 fee_cents bigint NOT NULL CHECK(fee_cents>=0), filled_ms bigint NOT NULL, snapshot_ref text NOT NULL,
 FOREIGN KEY(post_id,strategy_id,market_id,side) REFERENCES posts(id,strategy_id,market_id,side),
 UNIQUE(id,strategy_id)
);
CREATE INDEX fills_history ON leader_fills(strategy_id,filled_ms,id);
CREATE TABLE copy_attempts (
 subscription_id text NOT NULL, fill_id text NOT NULL, strategy_id text NOT NULL,
 status text NOT NULL CHECK(status IN ('pending','skipped','filled','expired','declined')),
 reason text, processed_ms bigint, snapshot_ref text, quantity bigint, price_bp integer, fee_cents bigint,
 PRIMARY KEY(subscription_id,fill_id),
 FOREIGN KEY(subscription_id,strategy_id) REFERENCES subscriptions(id,strategy_id),
 FOREIGN KEY(fill_id,strategy_id) REFERENCES leader_fills(id,strategy_id),
 CHECK(status<>'skipped' OR reason IS NOT NULL),
 CHECK((status='filled' AND quantity IS NOT NULL AND quantity>0 AND price_bp IS NOT NULL
   AND price_bp BETWEEN 1 AND 9999 AND fee_cents IS NOT NULL AND fee_cents>=0
   AND processed_ms IS NOT NULL AND snapshot_ref IS NOT NULL)
   OR (status<>'filled' AND quantity IS NULL AND price_bp IS NULL AND fee_cents IS NULL))
);
-- Immutable server-side cash and position movements. Initial budget lives on subscription.
CREATE TABLE paper_movements (
 subscription_id text NOT NULL REFERENCES subscriptions, event_key text NOT NULL,
 market_id text NOT NULL REFERENCES markets, side text NOT NULL CHECK(side IN ('YES','NO')),
 delta_cents bigint NOT NULL, delta_quantity bigint NOT NULL, created_ms bigint NOT NULL,
 PRIMARY KEY(subscription_id,event_key)
);
COMMIT;
