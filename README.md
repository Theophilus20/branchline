# Branchline

Branchline brings payment requests, TON trading, STON.fi liquidity, wallet research, and treasury planning into one workspace. It supports TON wallet payments and Base USDC settlement into TON USD₮ through Omniston. Sellers can share a payment link and verify matching on-chain receipts, including partial payments.

The production site is [www.branchline.online](https://www.branchline.online). Point it to your Vercel deployment before enabling live integrations.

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
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret used to verify support form submissions on the server. |
| `VITE_TURNSTILE_SITE_KEY` | Public Cloudflare Turnstile site key used to render the support form challenge. |
| `BRANCHLINE_ORIGIN` | Canonical HTTPS origin for the wallet manifest; use `https://www.branchline.online`. |

Support sends a branded HTML acknowledgment to the visitor, then sends the request to the team with the visitor as Reply-To. Resend also receives plain-text alternatives for both messages. Verify `branchline.online` in Resend, add its DNS records, and use a sender such as `Branchline Support <support@branchline.online>` for `SUPPORT_FROM_EMAIL`. Set `SUPPORT_TEAM_EMAIL` to an inbox you actually monitor; Resend sends mail but does not supply a team mailbox. Test both deliveries on the production domain. Configure both Turnstile keys together for the `branchline.online` hostname; the server verifies each challenge with Cloudflare before sending any email. AI and support email depend on their respective environment variables. Set usage limits for the owner-managed API keys.

For Base WalletConnect QR pairing, enter the public Reown project ID in `public/wallet-config.json` and allow both `branchline.online` and `www.branchline.online` in Reown. In the Reown project dashboard, also complete **Domain Verification** for the production host (`www.branchline.online`) using its DNS TXT record or the dashboard verification file. Allowlisting alone does not remove a wallet’s “Unverified domain” warning. Verify the apex host too if it will serve the app directly. The project ID is public configuration. TON Connect also needs the production manifest and icon to be publicly reachable.

Official X, Instagram, and Telegram links are in `public/contact.json`. Review the Privacy Policy and Terms & Conditions against your operating entity, retention practices, and jurisdiction before using them as final legal notices.

## Domain and Google Search Console

1. Add `branchline.online` to your Vercel project and follow Vercel's displayed DNS instructions. Choose `https://www.branchline.online` as the primary domain and redirect alternate hosts to it.
2. Set `BRANCHLINE_ORIGIN=https://www.branchline.online` in Vercel. Allow both the apex and `www` host in Reown, then verify the `www` domain in the Reown dashboard. Confirm `/tonconnect-manifest.json`, `/icon.png`, `/robots.txt`, and `/sitemap.xml` load publicly.
3. Add a **Domain property** for `branchline.online` in Google Search Console. Copy Google's TXT verification value into your DNS provider, then click Verify in Search Console. This covers the domain and its subdomains.
4. Submit `https://www.branchline.online/sitemap.xml` under **Sitemaps**. Use **URL Inspection** to request indexing of the home page and key guides after deployment. Check **Pages** for crawling errors. Indexing timing and ranking are controlled by Google.

The site includes a sitemap, robots.txt, canonical URLs, page descriptions, social preview metadata, and structured application data. Product workspaces use hash navigation, so the sitemap lists only crawlable page paths. Recheck live metadata and links after your domain is active. Add a Search Console HTML tag only if you choose URL-prefix verification; the recommended Domain property uses DNS TXT verification.

## How it works

Branchline uses React and Vite for the interface. The treasury flow uses the Omniston SDK for Base-to-TON quotes and the STON.fi SDK for liquidity messages. TON Connect handles TON wallets. Browser wallet discovery and WalletConnect handle Base wallets. Research reads GeckoTerminal, TonAPI, and STON.fi. The optional Node service uses SQLite for persisted workflow records. Payment links and some user preferences are stored in the visitor's browser.

Wallet transactions require review and approval in the user's wallet. Quotes can expire or change. Browser data loss during a cross-chain operation can interrupt recovery. A controlled-value end-to-end swap, liquidity mint, and recovery exercise with user-owned wallets are outstanding acceptance checks. The project has not undergone an independent security audit or received a STON.fi grant award.

## Verification

Run `npm test` for protocol, settlement, support, and research checks. Run `npm run check:live` for read-only integration checks against public services when network access is available. For production acceptance, verify wallet connection, quote review, wallet signatures, settlement evidence, payment reconciliation, and support email on the intended domain with controlled amounts.

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting a pull request. Report vulnerabilities through a private GitHub security advisory as described in [SECURITY.md](SECURITY.md). Never include API keys, wallet recovery phrases, signatures, or customer data in issues or commits.

## License

Copyright © 2026 Theophilus20. Released under the [MIT License](LICENSE). Third-party packages and the STON.fi widget retain their respective licenses and terms.
