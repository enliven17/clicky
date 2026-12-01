<p align="center">
  <img src="brand/social/x-banner.png" alt="clicky — Tap the grid. Ride the line. Five-second windows, paid in USDC, built on Arc." width="100%" />
</p>

<p align="center">
  <img alt="Network: Arc Testnet" src="https://img.shields.io/badge/Arc-Testnet_5042002-FF5A1F?style=flat-square&amp;labelColor=0C0C0E" />
  <img alt="Window: 5 seconds" src="https://img.shields.io/badge/Window-5s-FFFFFF?style=flat-square&amp;labelColor=0C0C0E" />
  <img alt="Max Payout: 99x" src="https://img.shields.io/badge/Max_Payout-99x-FF5A1F?style=flat-square&amp;labelColor=0C0C0E" />
  <img alt="Settlement: USDC" src="https://img.shields.io/badge/Settlement-USDC-1A9A52?style=flat-square&amp;labelColor=0C0C0E" />
  <img alt="Backend: Convex" src="https://img.shields.io/badge/Backend-Convex-F2F2F0?style=flat-square&amp;labelColor=0C0C0E" />
  <img alt="Contracts: Foundry" src="https://img.shields.io/badge/Solidity-0.8.30-F2F2F0?style=flat-square&amp;labelColor=0C0C0E" />
</p>

<p align="center">
  <strong>Tap the grid. Ride the line.</strong><br />
  A tap-to-trade price grid. Five-second windows, live ETH / BTC / SOL prices, 1-click session keys, paid in USDC on Arc.
</p>

<p align="center">
  <a href="BRAND.md">Brand kit</a> ·
  <a href="contracts/README.md">Contracts</a> ·
  <a href="SECURITY_REVIEW.md">Security review</a> ·
  <a href="brand/social/x-avatar.png">Avatar</a> ·
  <a href="brand/social/linkedin-banner.png">LinkedIn banner</a>
</p>

## How it works

| Live price grid | 1-click on-chain bets | Pull-pattern escrow |
| :--- | :--- | :--- |
| Real-time **ETH-USD**, **BTC-USD** and **SOL-USD** feeds via Coinbase Exchange WebSocket with automatic Binance failover. | Bounded 24-hour **session keys** on `TapVault` remove wallet confirmation popups on every tap while keeping withdrawals main-wallet only. | Full max payout is reserved at bet placement (`balanceOf(vault) == playerBalances + bankroll + openPayouts`). |

| On-demand settlement | Head-to-head battles | Mobile ready |
| :--- | :--- | :--- |
| Zero idle background polling. Placing a bet schedules a one-shot Convex settlement action right after the 5-second window closes. | `BattlePool` escrows USDC entry fees for 3-minute rounds; highest net on-chain `TapVault` PnL takes the pot minus rake. | Bottom navigation bar, compact HUD, two-finger pinch-zoom on the canvas and WebAudio synthesized sound. |

## From tap to payout

```mermaid
flowchart LR
    A[Deposit USDC to TapVault] --> B[Enable 24h 1-Click Session]
    B --> C[Tap 5s cell on live chart]
    C --> D[Convex signs EIP-712 Quote]
    D --> E[Session key submits placeBet on Arc]
    E --> F[One-shot settler checks 5s window ticks]
    F --> G[TapVault credits payout to balance]
    G --> H[Withdraw USDC anytime]
```

## Run locally

Requires **Node.js 20+** and [Foundry](https://book.getfoundry.sh/) (for contracts).

```bash
git clone https://github.com/enliven17/clicky.git
cd clicky
npm install
cp .env.example .env.local
npm run dev
```

For the Convex backend (quote signer, one-shot Arc settler and reactive leaderboard):

```bash
npx convex dev
```

Set `QUOTE_SIGNER_PRIVATE_KEY`, `RESOLVER_PRIVATE_KEY`, `TAP_VAULT_ADDRESS`, and `BATTLE_POOL_ADDRESS` as Convex environment variables. Never commit `.env` files or private keys.

## Verify changes

```bash
npm run build
npm run lint
node --test tests/grid.test.ts
node src/grid.check.ts
```

Smart contract suite (unit, fuzz, invariant and deploy tests):

```bash
cd contracts
forge test
forge build --sizes
```

## Inside the repository

| Path | What lives here |
| :--- | :--- |
| [`src/`](src/) | React 19 + Vite frontend, live canvas grid, WebAudio engine, Arc `viem` wallet and 1-click session manager |
| [`convex/`](convex/) | On-demand EIP-712 quote signer, receipt-verified bet/battle index and one-shot Arc Testnet settler |
| [`contracts/`](contracts/) | Foundry project with `TapVault.sol` (session keys + escrow) and `BattlePool.sol` for Arc Testnet (`5042002`) |
| [`brand/`](brand/) | Mark SVG, wordmarks, X avatar (`400x400`), X header (`1500x500`), LinkedIn banner (`1584x396`) and [BRAND.md](BRAND.md) |
| [`SECURITY_REVIEW.md`](SECURITY_REVIEW.md) | Security audit findings, fixes and validation |

## Arc Testnet deployments (Chain ID `5042002`)

| Contract | Address | Explorer |
| :--- | :--- | :--- |
| `TapVault` | `0x64b4F3669a895870279437035A53dD368368c01b` | [Blockscout ↗](https://explorer.testnet.arc.io/address/0x64b4F3669a895870279437035A53dD368368c01b) |
| `BattlePool` | `0xf80aa7f6A6c9fe96F181434cBf6adF76929D1136` | [Blockscout ↗](https://explorer.testnet.arc.io/address/0xf80aa7f6A6c9fe96F181434cBf6adF76929D1136) |
| `USDC` (ERC-20, 6 dp) | `0x3600000000000000000000000000000000000000` | [Blockscout ↗](https://explorer.testnet.arc.io/address/0x3600000000000000000000000000000000000000) |

## Testnet notice

clicky runs on **Circle Arc Testnet (`5042002`)** using testnet USDC (`0x3600000000000000000000000000000000000000`). Get free testnet USDC from the [Circle Faucet](https://faucet.circle.com). Testnet tokens have no real-world value.

<p align="center">
  <img src="brand/mark.svg" alt="clicky" width="36" /><br />
  <sub>clicky · built on Arc</sub>
</p>
