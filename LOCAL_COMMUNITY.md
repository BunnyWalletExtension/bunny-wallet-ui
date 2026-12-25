# Discover community sandbox

The demo runs on this Mac with PostgreSQL 17 and Node 22.18+.

```sh
bash scripts/social-db.sh
npm run dev -- --hostname 127.0.0.1 --port 3219
```

Open http://127.0.0.1:3219/ and select your avatar → Edit profile to change the public username, photo, bio, location and website. A stable member ID owns positions and followers independently of the editable username. Community refreshes on tab focus or every three seconds while visible with dialogs closed.

Select Connect Phantom to authorize the site. Select Post or Open Copy Trade to sign in when needed. A single-use challenge is bound to the exact origin and address and expires after three minutes. Sign Message proves control without a blockchain transaction. Browser sessions use an HttpOnly, SameSite=Strict cookie for up to 24 hours. On reload, the app calls Phantom with onlyIfTrusted and checks the session against the connected address and origin. Changing accounts or disconnecting revokes the previous session. The application database is `bunny_wallet_social`. It is separate from the original `bunny_social` demo and does not import its accounts or funds.

New accounts start at zero. In Discover → Copy trade, “Claim paper funds” explicitly grants 1,000 paper USD once. In Discover → Post → Opinion, search Polymarket for an open YES/NO market and select it. Publishing rechecks availability and saves a price snapshot. In Discover → Post → Position, select an open holding from Portfolio or the paper ledger. Studio and paper posts track P&L until exit. Vault posts publish a snapshot of size, side, entry, margin and debt with an Explorer link. Neither post type opens a position or triggers copy trading. Balances and executions are simulated. Polymarket snapshots are not a live price feed. The simulator assumes unlimited depth.

In Copy Trade, open My copies and select Stop copying for each trader. Confirm stop ends that trader’s Devnet plan and paper subscriptions. Open positions remain under manual control. Review and close any open copied Devnet positions before selecting Register as lead. Registered leads cannot copy other traders.

A direct order from a community post charges 1% of position cost. The creator receives 20% of this fee on orders from other accounts. Both amounts round to the nearest paper cent. The remainder is deducted from circulation. This does not affect strategy signals, auto copies, publisher tickets, or Vault transactions. The Studio shows earnings, each strategy’s open positions and active subscribers. Pausing blocks new subscriptions. Removing a subscriber cancels pending signals and leaves their existing positions under manual control. Use Discover → Copy trade to find traders and manage allocations. A community order only becomes a public lead signal if its owner explicitly enables publication. Fixed amount targets a spend per order. Copy ratio sizes orders at 1–500% of the lead’s original trade cost, subject to an order cap. Both round down to whole contracts at the current price within the remaining allocation. Existing subscriptions without settings match lead quantity. Price protection skips entries beyond the allowed increase in cents. Optional total stop loss uses realized and marked P&L for that allocation. It closes all its positions and stops new entries at the observed price, including manual copies. Price jumps can exceed the configured threshold. Losses consume the reserved budget, gains go to free cash. Auto mode closes copied lots on full trader exit. Manual mode leaves exit to the user. Stopping keeps existing lots open. Trial expiry is processed at the first request after seven days at the then-current simulation price. There are no exchange orders, wallet transfers or automatic official resolutions.

The cluster stores data under ~/.bunny-pg/data with a local peer-authenticated Unix socket, no TCP listener. Re-running setup keeps existing posts. Stop with `bash scripts/social-db.sh stop`. Run `node scripts/social-check.mjs` for integration tests in an isolated schema.

## My copies

Trader Studio → My copies and Discover → Copy trade → My copies show the verified wallet’s copied positions. Choose a trader to view allocation, settings and individual fills. The summary covers all allocations including positions retained after stopping. Open P&L uses the copier’s own quantity and entry against the latest paper price. Closed P&L uses the exit price. Both are before profit sharing. Activity includes pending confirmations, skipped signals and withdrawal receipts. Lead trader shows the number of filled copies per trade. Direct orders stay under My trades.

## Copy withdrawal demo

For isolated tests, run `node scripts/wallet-session-check.mjs`. The old demo data is available only to local test scripts. Run `bash scripts/social-db.sh fixtures` before `node scripts/social-check.mjs` or `node scripts/seed-copy-demo.mjs`. These scripts use the separate demo database.

The 10% performance fee applies per subscription to cumulative realized profit above previously withdrawn profit. Losses have to be recovered before the next fee. Rounding is cumulative to paper cents. Trials are exempt. During copying the withdrawal sweeps available realized profit. Stopping does not close open lots or automatically transfer cash. Withdraw available uninvested principal separately and close remaining positions manually before withdrawing their proceeds. All balances are local simulations and unrelated to connected wallet funds.

## Trader Studio on Devnet

The default Studio view uses the local Devnet pool and tUSD mint from .env.local. Its seven test markets use local quotes. Only a wallet-signed transaction with a matching confirmed message enters studio_tickets as a fill. The app reads settled status, size, direction and entry from Bunny Vault accounts. Mark P&L is indicative. History records observed changes when Studio reads the wallet. Simulation and Discover have separate balances and positions.

Copy Trade lets followers review a selected lead position before copying it. Leads manage existing positions there. A wallet signature is required for each order. Close & withdraw atomically exits the position, withdraws the proceeds and transfers 10% of new net realized copy profits to the lead. This UI computes the share from confirmed Studio exits for the same wallet pair. The program does not enforce copy subscriptions across other clients.

The one-time local fixture import is scripts/studio-import.mjs. Its --execute mode uses local Devnet signers, pays account rent, creates 90-day test markets, and mints matching test collateral. Keep the receipt journal in ~/.bunny-pg/studio-receipts.json. The import only targets the listed ten lots. Avoid running it to refresh prices.

## Separate CLI Devnet copy test

Run from the website directory with the sibling bunny-vault workspace built. Only the CLI reads local signers. This test uses the configured lead, test copier and a separate maker. It creates a new six-decimal mint with fixed supply, funds the copier with 0.0125 Devnet SOL for account rent, and pays fees and rent from the Devnet lead. Each new run costs Devnet SOL. Do not fund the test copier with real assets.

- Run `node scripts/copy-devnet.mjs open` to open 10 YES at 0.40 and mirror the confirmed position.
- Run `node scripts/copy-devnet.mjs close` within 24 hours to exit both at 0.50.
- Run `node scripts/copy-devnet.mjs withdraw` to withdraw both proceeds and pay 10% of this single profitable copy to the lead in the same transaction.
- Run `node scripts/copy-devnet.mjs verify` to check receipts and balances without submitting transactions.
- Use `node scripts/copy-devnet.mjs roundtrip` for the full sequence. Repeating after completion starts a new run.

The local CLI coordinates two signatures and the maker. Prices are fixed for testing. This is a single test pair, without exchange execution, continuous monitoring, or program-enforced performance fees. The CLI saves the latest receipt in `output/devnet-copy.json`. Trader Studio’s post and order controls still use the paper ledger.

## Shared position tests

A confirmed Devnet position shared on Discover opens an independent Devnet order on click. No subscription is required. At 1×, 1% of the position cost is paid in tUSD. The author receives 20% of this fee, except on self trades. The test maker receives the remainder. Transfers and the position open execute atomically. Trader Studio counts confirmed receipts once, separately from copy withdrawal earnings. Simulation posts still use a separate cent-based ledger.

- Run `npm test` for unit cases, including both outcomes, integer micro-unit fee splits, boundary amounts and self trades.
- Run `npm run test:social` with PostgreSQL running for isolated schema tests of identity, subscriptions, sharing, order attribution and duplicate requests.
- Run `npm run test:post-ui` with the local server and at least one shared Devnet position. Install the Playwright browser with `npx playwright install chromium` if needed. The test uses an ephemeral login, intercepts order and confirmation responses and never broadcasts.
- Run `npm run test:post-devnet` against the imported local fixtures with Devnet RPC available. It uses unsigned buyer transactions, checks the token changes via simulation, tests receipt handling with fixtures and rolls back its database changes.
