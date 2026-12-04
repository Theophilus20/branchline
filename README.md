# Branchline

Branchline is a workspace for payments and liquidity on TON. It brings together payment requests, STON.fi swaps and liquidity, wallet balances, token research, and treasury planning. Base USDC can be quoted for settlement to TON USD₮ through Omniston.

[Website](https://www.branchline.online) · [Product documentation](https://www.branchline.online/docs/) · [Support](https://www.branchline.online/support/)

## What Branchline does

| Area | Capability |
| --- | --- |
| Payments | Create TON or USD₮ requests, share payment links, and reconcile confirmed receipts, including partial payments. |
| Swap | Trade supported TON assets through the official STON.fi Omniston widget. |
| Liquidity | Explore STON.fi pools and prepare liquidity deposits. |
| Portfolio | Inspect the public holdings of a TON wallet. |
| Treasury | Plan an allocation from Base USDC to a TON wallet reserve and a STON.fi liquidity position, with explicit wallet approvals. |
| Research | Review pool activity, token contract data, holder concentration, and source coverage. |
| Help | Read product guides, ask the configured assistant, or contact the team by email. |

Research presents evidence and unresolved risks; it does not assign an investment recommendation. Wallet transactions require approval in the user's wallet.

## Technology

The interface uses React and Vite. TON Connect handles TON wallets; EIP-6963 discovery and WalletConnect handle Base wallets. Omniston provides cross-chain quotes and STON.fi provides liquidity routes. Research uses public data from STON.fi, GeckoTerminal, and TonAPI. Optional server functions support the assistant, email, and runtime services.

[Architecture and operating boundaries](docs/ARCHITECTURE.md)

## Get started

Requires Node.js 24 or newer and npm.

```bash
npm ci
npm run dev
```

Vite prints the local URL. Run `npm test` for the repository test suite and `npm run build:vercel` to check the production build. Deployment settings and integration setup are documented in the [deployment guide](docs/DEPLOYMENT.md).

## Repository layout

| Path | Contents |
| --- | --- |
| `src/` | Application UI, wallet flows, quotes, and research logic |
| `api/` | Vercel functions |
| `server/` | Optional Node runtime |
| `worker/` | Worker runtime |
| `public/` | Static assets, manifests, and translations |
| `tests/` | Protocol, payment, support, and research tests |
| `docs/` | Architecture and deployment guides |

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) for changes and verification requirements. Report security issues privately as described in [SECURITY.md](SECURITY.md). Never commit API keys, wallet secrets, recovery phrases, or customer data.

## License

Copyright © 2026 Theophilus20. Branchline is released under the [MIT License](LICENSE). Third-party packages and integrations retain their own licenses and terms.
