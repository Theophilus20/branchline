# Deployment and integrations

This guide covers a self-hosted Branchline deployment on Vercel. The application uses the repository root as its Vercel root directory. `vercel.json` configures the Vite build, routes, and server functions. Use Node.js 24.

## Configuration

Add these environment variables in the Vercel project settings. Store secret values as secrets and never commit them.

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Enables the support and research assistant. |
| `OPENROUTER_MODEL` | OpenRouter chat model ID selected by the operator. |
| `RESEND_API_KEY` | Enables support email delivery. |
| `SUPPORT_FROM_EMAIL` | Sender on a verified Resend domain. |
| `SUPPORT_TEAM_EMAIL` | Monitored team inbox. |
| `TURNSTILE_SECRET_KEY` | Server-side Cloudflare Turnstile verification. |
| `VITE_TURNSTILE_SITE_KEY` | Public Turnstile site key for the support form. |
| `ABUSE_REDIS_URL` | Upstash Redis HTTPS REST URL shared by the Vercel functions. |
| `ABUSE_REDIS_TOKEN` | Upstash Redis REST token with permission to update counters. Keep it secret. |
| `BRANCHLINE_ORIGIN` | Canonical HTTPS origin for the TON Connect manifest; use `https://www.branchline.online` for the current deployment. |

Configure Resend to send from a verified domain. Support requests generate an acknowledgment for the visitor and a separate message for the team. Resend sends email; a monitored inbox is still required. Configure both Turnstile keys together for the public hostname. Set a spending limit on the OpenRouter key in OpenRouter before deployment. Configure both Redis variables before deploying the updated application. The public assistant and support endpoints return an unavailable response if shared request protection is missing. Support also requires Turnstile verification and checks that the verified hostname matches the request hostname. Preview deployments need their own allowed hostname and matching Turnstile keys if you use the form there.

Vercel enforces frame protection and serves a stricter Content Security Policy in report-only mode. Review browser console violations on the deployed domain while connecting TON and Base wallets, opening support, and loading research before enforcing the stricter policy. Test a small TON liquidity withdrawal and compare the two payouts with the wallet history.

The public Reown project ID belongs in `public/wallet-config.json`; it is not a secret. Allow both `branchline.online` and `www.branchline.online` in Reown. WalletConnect Verify compares the page origin with the application metadata automatically; the current Reown dashboard has no separate manual DNS verification step. If a wallet reports an unknown origin, inspect the actual browser URL, connection metadata, and wallet request before proceeding.

The official social URLs live in `public/contact.json`. The TON Connect manifest and icon must be publicly reachable. Review the legal pages against the operating entity, jurisdiction, and actual data practices before relying on them.

## Domain and discovery

The current deployment redirects `branchline.online` to `www.branchline.online`. Add both hosts to Vercel and use the `www` host as the canonical URL. The sitemap, robots file, social metadata, and TON Connect manifest should use that host.

For Google Search Console, add a Domain property for `branchline.online` and verify ownership with the DNS record supplied by Google. Submit `https://www.branchline.online/sitemap.xml`. Product workspaces use hash navigation, so the sitemap lists crawlable page paths rather than each workspace tab.

## Release checks

Run `npm test` and `npm run build:vercel`. `npm run check:live` performs read-only integration checks when public services are reachable. On the deployed host, check the payment, research, documentation, support, privacy, and terms routes. Test email acknowledgment and team delivery. Confirm the wallet manifest and social links resolve.

Cross-chain production acceptance requires a controlled-value wallet connection, quote, order signature, settlement, liquidity mint, and recovery exercise with user-owned wallets. Quotes expire and may change. Preserve browser data during an active cross-chain operation. Branchline has not undergone an independent security audit.
