# Architecture

Branchline combines a React/Vite client with Vercel functions and an optional Node runtime. The client renders the workspaces and coordinates wallet approvals. It keeps payment links, preferences, and some workflow checkpoints in browser storage. The Node runtime can persist workflow records in SQLite.

## Payments and treasury

TON payment requests reconcile against confirmed on-chain receipts. Base-to-TON payment and treasury routes use Omniston quotes. The treasury flow checks quote assets, deadlines, fee ceilings, settlement contracts, destination commitments, and wallet signatures before progressing. STON.fi supplies liquidity deposit preparation. Transactions and signatures require explicit wallet approval; Branchline does not hold wallet keys.

A cross-chain operation depends on external services and an active browser checkpoint. Expired quotes require a fresh quote. Losing browser storage during settlement can interrupt recovery. An allowance may remain on-chain if a run is archived before order signing.

## Research and support

Research combines public STON.fi, GeckoTerminal, and TonAPI data. Source coverage describes what could be measured, not whether a token is safe or likely to appreciate. The assistant requires an operator-supplied OpenRouter model. Support email uses Resend, with Cloudflare Turnstile protecting form submissions when configured.

## Boundaries

Public wallet addresses and token data are readable without wallet custody. AI output and third-party market data can be incomplete or delayed. A production operator should verify configuration, email delivery, wallet compatibility, settlement, and recovery on the deployed domain. Branchline has not had an independent security audit.
