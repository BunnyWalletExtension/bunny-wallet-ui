# Polymarket demo

Run the web app with Node 22.18+ and Python 3.10+ on PATH. Open
[Discover](http://localhost:3000/?venue=polymarket), pick a market under a story,
select YES or NO, then enter a budget or number of contracts. With the local test pool configured, Polymarket starts in Vault mode. A separate
Local only option keeps $1,000 of simulated cash in a fresh browser. Hosted
previews use the local paper ledger.

## Execution

- The server reads Gamma events, token-specific CLOB books and Data API history
  without trading credentials. Only open, binary Yes/No markets are eligible.
- The ticket previews whole-contract fills. On submit it fetches current depth,
  checks the condition, expiry and price, and simulates a fill-or-kill order
  with the [pm-trader](vendor/pm_trader/README.md) Python engine.
  There is no exchange order, external account, public leaderboard or second ledger.
- The Python adapter accepts a book and amount only. Locally Next invokes it via
  an isolated Python process. Hosted previews use the Python function at
  `/api/pm_fill`. Missing fee data, stale quotes or a failed simulation stop the buy.
- Paper costs and total taker fees round up separately to cents. Leverage adds
  upfront interest of 1% of the simulated loan. The portfolio records execution
  price, number of levels, slippage and fees. Bids for the full quantity mark PnL.
  Independent orders can reuse liquidity from the same public snapshot.
- A visible app tab checks open paper positions every 15 seconds. HF at or below
  one triggers simulated liquidation on a fresh post-entry bid. Binary results
  settle on official resolution. Disputed or split outcomes remain pending.
  Closing the browser pauses monitoring, with no backfill of missed liquidations.

## Shared Bunny Vault on Solana Devnet

Open [Lending](http://localhost:3000/lending), connect a Devnet wallet, request
1,000 tUSD if needed, and deposit. Use Trade in the Polymarket section.
Lenders and traders deposit into the same pool. Only supplied shares can be
burned for margin plus interest. The available cash must cover position cost
plus interest. Other shares immediately earn the upfront fee through the share
price. Idle PDA tokens count towards withdrawals only. A winning payout after
debt repayment normally buys new shares. Inspect loans under /vault?asset=tUSD.
The Mainnet Kamino page remains separate at /lending?network=mainnet.

 The Devnet mode uses
only the configured test mint, 1×–5× sizing, and the
existing Bunny Vault program. It checks pm-trader fills but charges only the
program's interest and Devnet SOL fees and rent. The connected wallet must sign.
This mode does not change the browser paper balance.

The configured oracle can initialize a market when opening a position.
For other users, the pool operator must initialize it first. The operator process
validates the Devnet genesis and pool oracle, uses the condition ID as the market
seed, publishes YES midpoints and processes liquidations and settlements. It is
separate from the Next server. Without the operator, marks stop updating.
The contract returns margin after its 24-hour resolution timeout when settled.

From this directory, replace PM-123 with the active market ticker shown on the ticket.

```sh
# One read-only RPC simulation, no signing or broadcast
node --env-file=.env.local scripts/poly-oracle.mjs PM-123
# Operator only. Set POLY_DEVNET_ORACLE_FILE in the operator shell only.
# This signs transactions and consumes Devnet SOL.
node --env-file=.env.local scripts/poly-oracle.mjs --pool PM-123 --send --watch
# While the operator is online, verify a funded wallet with RPC simulation only.
node --env-file=.env.local scripts/check-poly-pool.mjs PM-123
```

Run `npm test`, `npm run check` and `npm run build` to verify the app.


The operator scans open positions for this tUSD pool, including those opened
from another browser. It pre-initializes only the listed markets. Each run
stops after one hour or a maximum of 20,000,000 lamports including account
rent. The local status file expires after 60 seconds without a heartbeat.
No automatic restart is configured. Markets can outlast a session. If the
operator stops, existing positions stay on-chain and the app pauses new
Devnet loans. A later operator session is needed to resume monitoring and
settle. There is no manual early close.
