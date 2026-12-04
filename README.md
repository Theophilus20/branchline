# Branchline

Branchline brings payment requests, TON trading, STON.fi liquidity, wallet research, and treasury planning into one workspace. It supports TON wallet payments and Base USDC settlement into TON USD₮ through Omniston. Sellers can share a payment link and verify matching on-chain receipts, including partial payments.

The public application is available at https://branchline-studio.supportivehazelnut.chatgpt.site.

## Product

| Workspace | What it does |
| --- | --- |
| Payments | Create TON or USD₮ requests, share checkout links, and reconcile confirmed receipts. Base payers can settle USD₮ requests through an Omniston quote. |
| Swap | Use the official STON.fi Omniston widget to trade supported TON assets. |
| Liquidity | Explore live pools and prepare STON.fi liquidity deposits. |
| Portfolio | Inspect public balances of a TON wallet. |
| Treasury | Plan a Base USDC allocation between TON/USD₮ liquidity and a TON wallet reserve. Wallet approvals remain explicit. |
| Research | Examine pool activity, token contract data, holder concentration, and STON.fi registry evidence. Risk findings appear before source coverage. |
| Docs and Support | Read product guides, ask an AI assistant when configured, or send a support request by email. |

Research checks public sources. Its source count measures available evidence and is not an investment rating. AI responses require the owner's model configuration.

## Run locally

Requires Node.js 24 or newer and npm.

```sh
npm ci
npm test
npm run dev
```

Open the local URL printed by Vite. To check the Vercel build locally, run `npm run build:vercel`. `npm run build` packages the application for its existing Sites deployment. The optional Node backend starts with `npm run build` followed by `npm start` and stores its SQLite data under `runtime/` by default.

## Deploy to Vercel

Import this repository into Vercel with the repository root as the project root. The included `vercel.json` selects the Vite build, serves the application routes, and provides functions for AI, support email, and the TON Connect manifest. Use Node.js 24. After deployment, open Payments, Research, Docs, Support, Privacy Policy, and Terms & Conditions on the production domain.

Add server environment variables in Vercel project settings. Keep secret values out of Git history.

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Enables AI Support and Research. Set this as a server secret. |
| `OPENROUTER_MODEL` | Exact OpenRouter chat model identifier selected by the owner. |
| `RESEND_API_KEY` | Enables support email delivery. Set this as a server secret. |
| `SUPPORT_FROM_EMAIL` | Sender address on a verified Resend domain. |
| `SUPPORT_TEAM_EMAIL` | Monitored address that receives support requests. |
| `BRANCHLINE_ORIGIN` | Optional canonical HTTPS origin for manifest generation. |

Support sends an acknowledgment to the visitor's email, then sends the request to the team with the visitor as Reply-To. Confirm both emails on the deployed domain. AI and support email depend on their respective environment variables. Set usage limits for the owner-managed API keys.

For Base WalletConnect QR pairing, enter the public Reown project ID in `public/wallet-config.json` and allow the production domain in Reown. The project ID is public configuration. TON Connect also needs the production manifest and icon to be publicly reachable.

Set official X, Instagram, and Telegram links in `public/contact.json`. Review the Privacy Policy and Terms & Conditions against your operating entity, retention practices, and jurisdiction before using them as final legal notices.

## How it works

Branchline uses React and Vite for the interface. The treasury flow uses the Omniston SDK for Base-to-TON quotes and the STON.fi SDK for liquidity messages. TON Connect handles TON wallets. Browser wallet discovery and WalletConnect handle Base wallets. Research reads GeckoTerminal, TonAPI, and STON.fi. The optional Node service uses SQLite for persisted workflow records. Payment links and some user preferences are stored in the visitor's browser.

Wallet transactions require review and approval in the user's wallet. Quotes can expire or change. Browser data loss during a cross-chain operation can interrupt recovery. A controlled-value end-to-end swap, liquidity mint, and recovery exercise with user-owned wallets are outstanding acceptance checks. The project has not undergone an independent security audit or received a STON.fi grant award.

## Verification

Run `npm test` for protocol, settlement, support, and research checks. Run `npm run check:live` for read-only integration checks against public services when network access is available. For production acceptance, verify wallet connection, quote review, wallet signatures, settlement evidence, payment reconciliation, and support email on the intended domain with controlled amounts.

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting a pull request. Report vulnerabilities through a private GitHub security advisory as described in [SECURITY.md](SECURITY.md). Never include API keys, wallet recovery phrases, signatures, or customer data in issues or commits.

## License

Copyright © 2026 Theophilus20. Released under the [MIT License](LICENSE). Third-party packages and the STON.fi widget retain their respective licenses and terms.
