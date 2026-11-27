# Coin & protocol logo catalog

Single source of truth: [`../../data/walletCatalog.ts`](../../data/walletCatalog.ts).

## Coins

| Logo | Asset | Status | Notes |
| --- | --- | --- | --- |
| <img src="coins/sol.png" width="32" height="32" /> | SOL | Connected | Native SOL, 9 decimals; no SPL mint. Send/receive/faucet. |
| <img src="coins/usdc.png" width="32" height="32" /> | USDC | Connected | SPL token, 6 decimals. Send/receive/faucet/Jupiter Earn. |
| <img src="coins/sol.png" width="32" height="32" /> | wSOL | SDK configured | Separate wrapped token, 9 decimals; Save reserve in existing SDK. UI not connected. Shares SOL artwork. |
| <img src="coins/usdt.svg" width="32" height="32" /> | USDT | SDK configured | SPL token, 6 decimals; Save reserve in existing SDK. UI not connected. |

## Protocols

| Logo | Protocol | Status |
| --- | --- | --- |
| <img src="protocols/jupiter.png" width="32" height="32" /> | Jupiter | Connected for USDC Earn |
| <img src="protocols/save.png" width="32" height="32" /> | Save | Contract + SDK reserve config; UI adapter not connected |
| <img src="protocols/wasabi.png" width="32" height="32" /> | Wasabi | Contract integration; UI adapter not connected |

Catalog coverage does not imply that a mint is currently whitelisted or unlocked on-chain. SOL and wSOL must remain distinct; collateral/receipt tokens are not automatically wallet-supported assets. Kamino/Uniswap and mock BTC/ETH entries from older UI are intentionally excluded from this catalog.

## Sources

- SOL/USDC: Solana Labs token-list artwork, also referenced by the official [Jupiter interface](https://jup.ag/).
- USDT: [Tether official media](https://tether.to/en/media/), `logoCircle.svg`.
- Protocol icons: favicon assets referenced by [Jupiter](https://jup.ag/), [Save](https://save.finance/), and [Wasabi](https://wasabi.xyz/).

Exact download URLs, byte sizes and SHA-256 hashes: [`sources.json`](sources.json). Artwork remains owned by the respective projects; including an icon is not a statement of partnership. No runtime image hotlinks are needed.

## Extending

1. Add the source logo under `coins/` or `protocols/`, recording its provenance in `sources.json`.
2. Add an entry to `walletCatalog.ts` with mint/program ID, decimals, status and capability flags.
3. Use `CoinLogo` / `ProtocolLogo` from `component/CatalogLogo.tsx`. The components provide a text fallback for image failures and fixed dimensions for stable layout.
4. Connect and test the actual adapter before enabling capabilities. Adding a catalog entry does not implement transactions or an automation bot.
