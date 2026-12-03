# Branchline payments and liquidity

The public workspace serves merchants, payers, traders, liquidity providers and treasury operators. Payment links encode an amount, reference, asset and TON recipient. TON and USD₮ payments include a content-bound memo. Checkout aggregates matching confirmed history, including partial payments. Browser-local lists contain the links a seller created on that device.

For USD₮ invoices, the Base checkout requests an exact-output Omniston quote. The payer reviews the input price, authorizes the exact USDC allowance and signs the order. The completed order yields a receipt link for the seller. Its proof binds the order hash lock to this specific invoice. The seller verifies the filled order and the recipient jetton credit independently. The receipt link must reach the seller for cross-chain reconciliation. The browser must remain available for hash-lock disclosure. Payment links are bearer links; confirm the recipient with the seller.

The Swap tab embeds STON.fi’s official Omniston widget for supported TON assets. Liquidity reads live pool data and builds single-sided TON/USD₮ deposits with the STON.fi v2.2 SDK. Portfolio reads public TON balances, while Treasury opens the cross-chain workflow editor.

# Branchline Studio

Branchline compiles a treasury policy into a bounded graph, requests a live Omniston order for Base USDC → TON USD₮, and estimates a single-sided deposit into the STON.fi v2.2 TON/USD₮ pool. Users inspect the route visually or edit the source program. A signed cross-chain order and the subsequent liquidity deposit are separate wallet actions.

## Run

Use Node 24 and npm. From the project directory:

```sh
npm ci
npm test
npm run build
npm start
```

Open http://localhost:3000. The Node service uses SQLite in ./runtime with WAL journaling. Set BRANCHLINE_DATA to a persistent volume. To deploy behind an HTTPS reverse proxy, set BRANCHLINE_ORIGIN to the public HTTPS origin and BRANCHLINE_HTTPS=1 for secure session cookies. Set HOST and PORT for the desired binding. Serve the manifest and /icon.png without authentication for TON Connect wallets. The self-hosted server generates manifest metadata from BRANCHLINE_ORIGIN. BRANCHLINE_ORIGIN must identify this application.

The static Sites build also runs independently. The hosted studio uses IndexedDB and browser Web Locks. Funding authorization is restricted to a standard Base EOA and a mainnet TON wallet. Private Sites can prevent external wallets from fetching the TON Connect manifest. Deploy the bundled project to your own public HTTPS origin for wallet testing, or configure VITE_TON_MANIFEST_URL at build time to point at the public manifest for your deployment.

## Execution and recovery

- The constrained language has six operations. Canonical asset IDs bind tokens to chains. BigInt arithmetic preserves base units and the reserve receives the rounding remainder.
- The quote client uses the official v1beta8 streaming JSON-RPC endpoint. It accepts an eligible quote even when a resolver update arrives before an acknowledgement. Omniston SDK 0.8.14 builds and registers the EIP-712 order. STON.fi REST prices the v2.2 deposit. The DEX SDK builds the TON message.
- The compiler checks spending, allocation, slippage, the quoted protocol-fee cap and the workflow deadline. Network gas is separate. The execution view shows the deposit message value before wallet approval.
- Before signing, the client checks the chain, spender, maker, asset, amount, EIP-712 schema, expiry, the TON recipient and hash lock in the committed extension, the serialized order details and the salt commitment. The protocol paths are pinned to the reviewed Base and TON contracts.
- After a user signs, the local journal saves the signed order and hash-lock material before registration. Re-registration reuses the same signed bytes and quote ID. Neither the receipt nor the observation service receives the preimage or signed payload.
- After both HTLC positions reach a completion-ready phase, the browser discloses the stored secret. Keep the execution open during this stage. Browser data loss can interrupt this flow. On-chain rollback is protocol-dependent. There is no automatic refund button.
- Independent TON trace inspection binds USD₮ credit to the intended wallet and jetton master. Only verified output funds the LP step. The app checks for pending LP-account balances and asks for a fresh wallet authorization. A rejected deposit preserves the verified swap. An uncertain broadcast stays pending for reconciliation.
- The optional Node service compiles and prices submitted programs independently. Session-owned plans, checkpoints and append-only events survive process restarts. A background observer monitors existing quote IDs and checks TON settlement independently. Secrets and signatures stay with the browser. The observer cannot sign, release private hash-lock material or resume pending wallet approvals without the client.
- Activity reopens the original run. The JSON receipt includes estimate fields, independent evidence, run events and a SHA-256 digest of the serialized payload. A digest detects changes relative to a trusted copy. On-chain transaction references are the independently checkable evidence.

## API

POST /v1/programs/compile accepts a source string. POST /v1/plans/simulate accepts source and a client-generated UUID id. An identical completed request returns the saved quote. Refreshing pricing creates a new plan ID. POST /v1/executions/{id}/observe binds the plan to its quote ID and wallets. GET /v1/executions/{id} and /events read the owner's observer state and event history. Browser write requests require a same-origin JSON request. The service's HTTP-only session cookie identifies the workspace. These endpoints ship with the Node service.

## Verification and grant milestones

Run npm test for deterministic compiler and numeric checks, altered-order rejection, session ownership, and database checkpoint recovery across a server restart. Run npm run check:live for live RFQ, live LP simulation, unsigned order validation and independent historical-credit verification. The live check is read-only and requires internet access.

The grant-review build exercises one concrete cross-chain strategy. A fresh controlled-value swap, hash-lock disclosure, LP mint, post-swap failure injection and recovery with user-owned wallets are outstanding acceptance tests. The project has not undergone an independent security audit. The deployment does not claim a STON.fi partnership or grant award.

## Protocol references

- https://docs.ston.fi/developer-section/omniston/sdk/nodejs
- https://docs.ston.fi/developer-section/omniston/sdk/evm
- https://docs.ston.fi/developer-section/dex/sdk/provide-liquidity
- https://github.com/ston-fi/omniston-sdk
- https://github.com/ston-fi/sdk
- https://tonapi.io/

## Contact and community destinations

Set public X, Instagram and Telegram URLs in `public/contact.json`. Set `RESEND_API_KEY`, `SUPPORT_FROM_EMAIL`, and `SUPPORT_TEAM_EMAIL` in the deployment environment for support delivery. Visitors receive an email acknowledgment, then the team receives the request with the visitor as Reply-To. The form reports a delivery failure when mail is unavailable.

## Handbook, support and token research

The public entry points are /docs/, /support/ and /research/. The handbook supplies the support assistant’s grounding. The research workspace queries GeckoTerminal for active and new TON pools, TonAPI for jetton data and STON.fi for its own pool registry. Individual data sources can be delayed, incomplete or unavailable. Pool age refers to the pool rather than its base token.

Configure OPENROUTER_API_KEY as a secret in the Site’s hosted environment settings. Set OPENROUTER_MODEL to the exact OpenRouter chat model identifier you choose. The same names work as environment variables in the self-hosted Node service. Set a spending limit on the owner key for public use. Visitors never receive that key. Support sends the question, recent turns and matching handbook excerpts. Research sends selected public evidence when a visitor requests an AI brief. Answers stream through the server. Without model configuration, the site provides local article matches and source reports.

The Sites build includes a standalone ESM Worker that serves the Vite assets and the `/api/assistant` and `/api/support` endpoints. npm run dev serves the Vite frontend. Use npm run build followed by npm start for the self-hosted backend.

## Workspace preferences and Base wallets

Settings stores the visitor’s theme, language and automatic research-summary preference locally. Translated interface copy ships with the site. Public market data, wallet screens and third-party content can retain their original language. Automatic summaries run once per selected investigation after evidence arrives; a configured server-side AI model is required for generated text.

Base checkout and Treasury discover browser wallets through EIP-6963 and support legacy injected wallets. For WalletConnect mobile pairing, put the public Reown project ID in public/wallet-config.json and allow the production origin in Reown. Visitors choose a detected wallet or mobile connection. The original wallet and Base chain are checked again before execution.

## Deploy from GitHub to Vercel

Push this source tree to your GitHub repository and import it in Vercel using
the included Vite configuration. Use Node.js 24. The configuration builds the
static workspace, serves the support and AI endpoints through Vercel Functions,
and generates the TON Connect manifest for the deployment origin. Optionally
set `BRANCHLINE_ORIGIN` to the canonical HTTPS origin for that environment.

Set these server-side environment variables on Vercel or Sites:

| Variable | Purpose |
| --- | --- |
| `RESEND_API_KEY` | Resend API key with sending access |
| `SUPPORT_FROM_EMAIL` | Sender on your verified Resend domain |
| `SUPPORT_TEAM_EMAIL` | Monitored inbox for incoming requests |
| `OPENROUTER_API_KEY` | Optional key for AI support and research summaries |
| `OPENROUTER_MODEL` | Optional model identifier for the same features |

Support sends a fixed acknowledgment to the visitor first, then emails their
request to the support team with the visitor as Reply-To. Confirm both messages
on the deployed domain before opening support to visitors. Add your Vercel
production origin to Reown if using the optional WalletConnect project ID in
`public/wallet-config.json`. Review the privacy and terms pages against your
operating entity and retention practices before launch.

### Before your first GitHub push

Keep secret keys in hosting environment variables. Commit the source, lockfile,
and Vercel configuration. Check the staged files for secrets, especially if
you previously stored a key in a tracked file. The repository ignores local
environment files, Vercel local metadata, build outputs, and dependencies.
Public social URLs in `public/contact.json` and the optional Reown project ID
in `public/wallet-config.json` can be committed.

In Vercel, open your project settings and set the two OpenRouter variables for
Production. Copy the exact model ID from the model page in OpenRouter, then
redeploy and check an AI answer in Support and Research.

## Create the GitHub repository

Use repository name `branchline` and description “Payments, token research and liquidity tools for TON and STON.fi.” Choose Public if you want the grant reviewers to inspect the source. On GitHub’s creation form leave **Add README** off, **.gitignore** as None and **License** as None. This checkout already contains a README and .gitignore. Keep SHA-1 unless you have a specific migration plan. No license means public viewing does not grant reuse rights.

From this project directory, after creating the empty repository under your GitHub account:

```sh
git status
git remote add origin https://github.com/Theophilus20/branchline.git
git push -u origin main
```

If `origin` already exists, inspect it with `git remote -v` and use `git remote set-url origin https://github.com/Theophilus20/branchline.git` before pushing. GitHub prompts you to authenticate through your Git credential manager or CLI. Never paste an API key into GitHub source files.

For Vercel, import `Theophilus20/branchline`, use the repository root, and keep `vercel.json` settings. The build runs `npm run build:vercel` with Node 24. Add the environment variables described above to the Vercel project before testing AI and support email. Review the policy pages against your actual company details and data practices.
