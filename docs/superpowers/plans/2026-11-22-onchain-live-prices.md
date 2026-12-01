# Clicky Fully On-Chain Live Prices & Mobile UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Clicky into a fully on-chain tap-to-trade application on Circle Arc Testnet (`5042002`) powered by real live exchange prices (Coinbase Exchange WS + Binance/Kraken failover), 1-click session-key betting (zero wallet popups per tap), on-chain settlement/indexing, and mobile responsiveness.

**Architecture:** Extend `TapVault.sol` with bounded session-key delegation (`setSession`/`revokeSession`), run a unified Node/TypeScript backend (`server/`) that ingests free live prices, streams ticks to frontends via WebSocket, signs EIP-712 quotes, indexes `TapVault`/`BattlePool` events, and settles bets/battles on Arc Testnet; wire the React frontend (`src/`) to Arc Testnet via `viem` with an ephemeral browser session key for instant taps and full mobile responsiveness.

**Tech Stack:** Solidity 0.8.30 + Foundry (`TapVault`, `BattlePool`), Node 20+ + TypeScript + `viem` + `ws` (`server/`), React 19 + Vite 6 + `viem` (`src/`).

**Spec:** `docs/superpowers/specs/2026-11-22-onchain-live-prices-design.md`

## Global Constraints

- Chain: Circle Arc Testnet, Chain ID `5042002`, RPC `https://rpc.testnet.arc.io`, USDC ERC-20 `0x3600000000000000000000000000000000000000` (6 decimals), native gas token USDC (18 decimals, EIP-1559 `maxFeePerGas >= 20 gwei`).
- Contract accounting invariant: `usdc.balanceOf(vault) == totalPlayerBalance + bankroll + totalOpenPayout`.
- `withdraw` and `reclaimStake` MUST remain main-wallet-only (`msg.sender`); session keys may ONLY call `placeBet` within `expiry` and `maxStakePerBet`.
- No paid/API-key price feeds; use free unauthenticated Coinbase Exchange WS (`wss://ws-feed.exchange.coinbase.com`) with Binance/Kraken WS failover.
- Active assets: `ETH` (`ETH-USD`), `BTC` (`BTC-USD`), `SOL` (`SOL-USD`); fictional `???` removed; default asset `ETH`.
- Never commit `.env` files or private keys.
- Make a clean, atomic git commit after each completed task.

## Review Focus

1. **Missing tick coverage on server restart/outage:** Resolver must NEVER settle an open bet as lost when live ticks do not cover `[windowStart, windowEnd)`; it must skip settlement so the player can call `reclaimStake` after `settleTimeout` (pinned by `server/src/chain.test.ts`).
2. **Stale price feed:** `POST /api/quote` must reject quotes with `503` when the asset's latest tick is older than 5 seconds, and the frontend Trade HUD must show `Reconnecting` and block new taps (pinned by `server/src/quote.test.ts`).
3. **Session key boundary enforcement:** A session key must revert on `placeBet` if expired, if `stake > maxStakePerBet`, if revoked, or if calling `withdraw`/`reclaimStake` for the player (pinned by `contracts/test/TapVault.t.sol` and `TapVault.invariant.t.sol`).
4. **Concurrent session key nonce collisions on rapid tapping:** Rapid 1-click taps from the same browser session key must serialize/track pending tx nonces locally so two fast taps don't collide with `nonce too low` (pinned in `src/chain/session.ts` queue).
5. **Mobile viewport & touch safety:** At `375x667`, bottom nav bar must not cover stake/traders controls, modals must not overflow horizontally, and two-finger pinch must zoom without accidentally placing a bet (pinned in Task 6 verification).

---

### Task 1: `TapVault` Session Key Delegation & Foundry Tests

**Files:**
- Modify: `contracts/src/TapVault.sol`
- Modify: `contracts/test/TapVault.t.sol`
- Modify: `contracts/test/invariant/TapVault.invariant.t.sol`

**Interfaces:**
- Produces (on-chain ABI in `TapVault.sol`):
  - `struct Session { address key; uint64 expiry; uint128 maxStakePerBet; }`
  - `mapping(address => Session) public sessions;`
  - `setSession(address key, uint64 expiry, uint128 maxStakePerBet) external`
  - `revokeSession() external`
  - `event SessionUpdated(address indexed player, address indexed sessionKey, uint64 expiry, uint128 maxStakePerBet)`
  - `error InvalidSession()`, `error SessionUnauthorized(address caller, address player)`, `error SessionExpired(uint64 expiry, uint256 nowTs)`, `error SessionStakeExceeded(uint256 stake, uint128 maxStake)`
  - Default constructor `settleTimeout` updated from `24 hours` to `1 hours`.

- [ ] **Step 1: Add failing Foundry unit tests for session keys in `contracts/test/TapVault.t.sol`**
  Add tests: `test_session_placeBet_succeeds`, `test_session_unauthorizedReverts`, `test_session_expiredReverts`, `test_session_stakeExceededReverts`, `test_session_revokeBlocksFutureBets`, `test_session_cannotWithdrawOrReclaim`, `test_session_setInvalidReverts`.
- [ ] **Step 2: Run `forge test --match-test test_session` in `contracts/` to confirm failure**
  Expected: FAIL (functions/events/errors do not exist yet).
- [ ] **Step 3: Implement session keys & `1 hours` default `settleTimeout` in `contracts/src/TapVault.sol`**
  Add `Session` struct, `sessions` mapping, `SessionUpdated` event, errors, `setSession`, `revokeSession`, and update the caller authorization check in `placeBet` while keeping `withdraw` and `reclaimStake` strictly `msg.sender`-only. Update existing timeout test assertions in `TapVault.t.sol` if any hardcode `24 hours` instead of `vault.settleTimeout()`.
- [ ] **Step 4: Extend `contracts/test/invariant/TapVault.invariant.t.sol`**
  Add a `placeBetViaSession` action in `TapVaultHandler` so invariant fuzzing exercises session-key bets alongside direct bets, settlements, withdrawals, and reclaims.
- [ ] **Step 5: Run full Foundry verification**
  Run in `contracts/`: `forge test`, `forge build --sizes`, `forge fmt --check`.
  Expected: All unit, fuzz, invariant, and deploy tests PASS; `TapVault` runtime size `< 24 kB`; `forge fmt --check` clean.
- [ ] **Step 6: Commit**
  `git add contracts/src/TapVault.sol contracts/test/TapVault.t.sol contracts/test/invariant/TapVault.invariant.t.sol`
  `git commit -m "feat(contracts): add bounded session keys to TapVault"`

---

### Task 2: Backend Live Price Ingestor & EIP-712 Quote Signer (`server/`)

**Files:**
- Create: `server/package.json`
- Create: `server/tsconfig.json`
- Create: `server/.env.example`
- Create: `server/src/assets.ts`
- Create: `server/src/prices.ts`
- Create: `server/src/quote.ts`
- Test: `server/src/prices.test.ts`
- Test: `server/src/quote.test.ts`

**Interfaces:**
- Produces:
  - `ASSETS_CONFIG` (`ETH`, `BTC`, `SOL` with `id`, `pair`, `assetIdHash = keccak256("ETH-USD"|"BTC-USD"|"SOL-USD")`, `step`, `fallbackVol`, `coinbaseProduct`, `binanceSymbol`, `krakenPair`)
  - `PriceEngine` class in `server/src/prices.ts`:
    - `start(): Promise<void>`, `stop(): void`
    - `ingestTick(assetId: AssetId, price: number, tsSec: number): void`
    - `getSnapshot(): { feeds: Record<AssetId, Tick[]>; vols: Record<AssetId, number>; status: "live" | "reconnecting"; source: string }`
    - `getLatest(assetId: AssetId): { t: number; p: number; p8: bigint } | null`
    - `hasCoverage(assetId: AssetId, t0: number, t1: number): boolean`
    - `touchedWindow(assetId: AssetId, t0: number, t1: number, priceLo8: bigint, priceHi8: bigint): boolean`
    - `onTick(cb: (ev: { assetId: AssetId; t: number; p: number; vol: number }) => void): () => void`
  - `signQuote(params: QuoteRequest, deps: QuoteDeps): Promise<SignedQuoteResponse>` in `server/src/quote.ts` (uses EIP-712 domain `OneMoreTap` v`1` matching `TapVault.hashQuote`).

- [ ] **Step 1: Scaffold `server/package.json`, `server/tsconfig.json`, `server/.env.example` and install `server/` dependencies (`viem`, `ws`, `tsx`, `typescript`, `@types/node`, `@types/ws`)**
- [ ] **Step 2: Write failing unit tests in `server/src/prices.test.ts` and `server/src/quote.test.ts`**
  Cover:
  - `PriceEngine.hasCoverage` returns `false` when buffer is empty or has a >5s gap inside `[t0, t1)`, and `true` when covered.
  - `PriceEngine.touchedWindow` detects exact 8-decimal band hits and cross-between-ticks hits, and ignores ticks outside `[t0, t1)`.
  - Realized vol calculation stays clamped within safe bounds.
  - `signQuote` rejects stale feeds (>5s old), rejects past/current columns (`col < firstBettableCol`), rejects out-of-range stakes, and produces a valid EIP-712 signature verifiable by `viem.verifyTypedData`.
- [ ] **Step 3: Run `npm --prefix server test` to confirm tests fail**
- [ ] **Step 4: Implement `server/src/assets.ts`, `server/src/prices.ts`, and `server/src/quote.ts`**
  - `prices.ts`: REST seed on startup (`api.exchange.coinbase.com` with `api.binance.com` fallback), Coinbase Exchange WS (`wss://ws-feed.exchange.coinbase.com` `ticker` channel) primary, automatic failover to Binance (`wss://stream.binance.com:9443`) / Kraken (`wss://ws.kraken.com/v2`) if no ticks arrive for >5s; tracks continuous coverage intervals `[startSec, endSec]` per asset; keeps 15-minute ring buffer.
  - `quote.ts`: computes multiplier using the exact `multiplier()` formula from `src/grid.ts`, converts to `multiplierBps`, builds 8-decimal `priceLo`/`priceHi`, signs EIP-712 `Quote` with `privateKeyToAccount(quoteSignerKey).signTypedData`.
- [ ] **Step 5: Run `npm --prefix server test` and `npm --prefix server run typecheck`**
  Expected: All unit tests PASS, zero TypeScript errors.
- [ ] **Step 6: Commit**
  `git add server/package.json server/package-lock.json server/tsconfig.json server/.env.example server/src/assets.ts server/src/prices.ts server/src/quote.ts server/src/prices.test.ts server/src/quote.test.ts`
  `git commit -m "feat(server): add live exchange price ingestor and EIP-712 quote signer"`

---

### Task 3: Backend Arc Testnet Resolver, Indexer, and HTTP/WS Server

**Files:**
- Create: `server/src/abi.ts`
- Create: `server/src/chain.ts`
- Create: `server/src/index.ts`
- Test: `server/src/chain.test.ts`
- Modify: `vite.config.ts`
- Modify: `package.json`
- Create: `.env.example`

**Interfaces:**
- Consumes: `PriceEngine`, `signQuote`, `ASSETS_CONFIG` from Task 2.
- Produces (HTTP + WS API on `PORT=3001`):
  - `WS /ws`: sends `{ type: "snapshot", feeds, vols, status, source }`, broadcasts `{ type: "tick", assetId, t, p, vol }`, `{ type: "status", status, source }`, `{ type: "betPlaced", bet }`, `{ type: "betSettled", betId, player, won, paidOut }`.
  - `GET /api/health`
  - `GET /api/config`
  - `POST /api/quote`
  - `GET /api/bets?player=0x...`
  - `GET /api/leaderboard?period=day|week|month|all`
  - `GET /api/traders`
  - `GET /api/battles`

- [ ] **Step 1: Write failing tests in `server/src/chain.test.ts`**
  Cover:
  - Settlement evaluator skips bets whose window lacks tick coverage (never settles as lost on outage).
  - Settlement evaluator returns `won = true/false` when coverage exists and batches up to `100` bets.
  - Leaderboard aggregation computes net settled PnL per address filtered by period (`day`, `week`, `month`, `all`) and sorts descending.
  - Battle winner selector picks joined entrant with highest net `TapVault` PnL during `[startTime, endTime]` (tie-breaker: highest volume, then earliest joiner).
- [ ] **Step 2: Run `npm --prefix server test` to confirm failure**
- [ ] **Step 3: Implement `server/src/abi.ts`, `server/src/chain.ts`, and `server/src/index.ts`**
  - `chain.ts`: `viem` public client for Arc Testnet (`5042002`), optional resolver wallet client (`RESOLVER_PRIVATE_KEY`, enforcing `maxFeePerGas >= 20 gwei`), event log polling/backfill for `TapVault` and `BattlePool`, 1-second settlement loop for expired bets and ended battles, read-only graceful mode if contract addresses are not configured yet (still streams real live prices!).
  - `index.ts`: Node `http` server + `ws` `WebSocketServer` on `/ws`, CORS headers, JSON routes, clean SIGINT/SIGTERM shutdown.
- [ ] **Step 4: Wire Vite dev proxy (`vite.config.ts`), root `package.json` (`viem` dependency + `dev:server` script), and root `.env.example`**
- [ ] **Step 5: Run `npm --prefix server test`, `npm --prefix server run typecheck`, and `npm install` at root**
  Expected: All server tests PASS, typecheck PASS.
- [ ] **Step 6: Commit**
  `git add server/src/abi.ts server/src/chain.ts server/src/index.ts server/src/chain.test.ts vite.config.ts package.json package-lock.json .env.example`
  `git commit -m "feat(server): add Arc testnet resolver, event indexer, and WS/HTTP API"`

---

### Task 4: Frontend Arc Wallet, 1-Click Session Keys, Live Prices & `Trade` / `AddFunds`

**Files:**
- Create: `src/chain/config.ts`
- Create: `src/chain/abi.ts`
- Create: `src/chain/wallet.ts`
- Create: `src/chain/session.ts`
- Modify: `src/data.ts`
- Modify: `src/price.ts`
- Modify: `src/store.ts`
- Modify: `src/components/AddFunds.tsx`
- Modify: `src/pages/Trade.tsx`
- Modify: `src/trade/renderGrid.ts`

**Interfaces:**
- Consumes: Backend HTTP & WS API from Task 3; `TapVault` ABI from Task 1.
- Produces:
  - `useWallet()` in `src/chain/wallet.ts`: `{ address, chainId, isArc, connecting, hasProvider, connect, disconnect, switchToArc, walletClient, publicClient }`
  - `useVaultState(address)` in `src/store.ts`: `{ vaultBalance, walletUsdc, bankroll, session, loading, refresh }`
  - `useSessionKey(address, vaultAddress)` in `src/chain/session.ts`: `{ sessionAddress, active, expiry, maxStake, gasBalance, enabling, enableSession(maxStakeUsdc, hours), revokeSession, placeBetWithSession(quote, signature) }` (with serialized local nonce queue for rapid taps).
  - `usePriceFeeds(assets)` in `src/price.ts`: `{ feeds, prices, vols, status, source, lastEvent }`.

- [ ] **Step 1: Implement `src/chain/config.ts`, `src/chain/abi.ts`, `src/chain/wallet.ts`, and `src/chain/session.ts`**
  - Arc Testnet (`5042002`) chain definition (`https://rpc.testnet.arc.io`, native currency `USDC` 18 decimals, explorer `https://explorer.testnet.arc.io`), fetches `/api/config` to merge runtime contract addresses with `VITE_*` env defaults.
  - EIP-6963 + `window.ethereum` wallet discovery & connect, `wallet_switchEthereumChain` / `wallet_addEthereumChain`.
  - Ephemeral session key stored per `(chainId, vaultAddress, playerAddress)` in `localStorage`; `enableSession` tops up `0.05` native USDC gas if `< 0.02` and calls `TapVault.setSession`; `placeBetWithSession` serializes nonces via a promise queue and sends with `maxFeePerGas >= 25 gwei` (Arc minimum is 20 gwei).
- [ ] **Step 2: Update `src/data.ts`, `src/price.ts`, and `src/store.ts`**
  - `src/data.ts`: active assets `ETH`, `BTC`, `SOL` (remove `???`, set `SOL` `soon: false`), remove hardcoded fake user PnL/leaderboard arrays or keep only type definitions.
  - `src/price.ts`: replace simulated random walk with WebSocket client to `/ws` (auto-reconnect, handles `snapshot`, `tick`, `status`, `betPlaced`, `betSettled`), exposes live `vols` and `status` (`"live" | "reconnecting"`).
  - `src/store.ts`: replace `localStorage` `$1000` demo balance with real on-chain `TapVault.balanceOf(address)` + `USDC.balanceOf(address)` polling/refresh on events.
- [ ] **Step 3: Update `src/components/AddFunds.tsx` for real Arc Testnet USDC & 1-Click Session**
  - Connect wallet / switch to Arc Testnet button (plus mobile deep-link hint if no injected wallet).
  - Real USDC `approve` + `TapVault.deposit` form with quick amounts (`$5`, `$10`, `$25`, `$50`) and real `TapVault.withdraw` tab.
  - 1-Click Play Session section: shows active/inactive status, expiry, gas balance, "Enable 1-Click Play" button, and "Revoke & Sweep Gas" button.
  - Direct link to Circle Arc Testnet Faucet (`https://faucet.circle.com`).
- [ ] **Step 4: Update `src/pages/Trade.tsx` and `src/trade/renderGrid.ts`**
  - Default asset `ETH`; render live backend ticks & dynamic volatility multipliers.
  - On cell tap: require connected wallet on Arc Testnet, sufficient vault balance, and active 1-click session (if not ready, open `AddFunds` modal to the relevant step). Request `POST /api/quote`, render optimistic `pending` bet, submit `placeBetWithSession`, confirm `open`, and resolve strictly from on-chain `BetSettled` WebSocket events + balance refresh.
  - Replace fake `TRADERS` popover with real `/api/traders` on-chain activity; show real feed status (`Live` / `Reconnecting`) and 1-Click badge in HUD.
- [ ] **Step 5: Verify build, lint, and grid check**
  Run: `npm run build; if ($?) { npm run lint }; if ($?) { node src/grid.check.ts }`
  Expected: Build PASS, zero lint errors, `grid.check.ts` PASS.
- [ ] **Step 6: Commit**
  `git add src/chain/ src/data.ts src/price.ts src/store.ts src/components/AddFunds.tsx src/pages/Trade.tsx src/trade/renderGrid.ts`
  `git commit -m "feat(trade): wire live prices, Arc wallet, and 1-click session betting"`

---

### Task 5: Frontend On-Chain `Profile`, `Leaderboard`, and `Battles`

**Files:**
- Modify: `src/pages/Profile.tsx`
- Modify: `src/pages/Leaderboard.tsx`
- Modify: `src/pages/Battles.tsx`

**Interfaces:**
- Consumes: `useWallet`, `useVaultState`, `useSessionKey` from Task 4; `/api/bets`, `/api/leaderboard`, `/api/battles` from Task 3.

- [ ] **Step 1: Wire `src/pages/Profile.tsx` to Arc Testnet**
  - Show real connected wallet address (with copy & explorer link), real on-chain `TapVault` balance, deposit/withdraw modal triggers, 1-click session status/revoke, and real recent on-chain bets from `/api/bets?player=...` (including a `Reclaim` button calling `TapVault.reclaimStake(betId)` if any open bet passes `reclaimableAt`).
- [ ] **Step 2: Wire `src/pages/Leaderboard.tsx` to `/api/leaderboard`**
  - Fetch real on-chain PnL rankings for selected `period` (`Day`, `Week`, `Month`, `All`), highlight connected wallet's real rank & PnL, show clean empty state when no settled bets exist yet.
- [ ] **Step 3: Wire `src/pages/Battles.tsx` to `BattlePool` & `/api/battles`**
  - Render real on-chain battles with live countdowns, entry fee, pot, entrant count, status (`Open`/`Live`/`Settled`/`Cancelled`).
  - Actions: `Join` (`USDC.approve` + `BattlePool.join(id)`), `Claim` (`BattlePool.claim(address)`), `Refund` (`BattlePool.refund(id)`).
  - Show `+ New battle` modal only if connected wallet holds `OPERATOR_ROLE` on `BattlePool`.
- [ ] **Step 4: Verify build and lint**
  Run: `npm run build; if ($?) { npm run lint }`
  Expected: Build PASS, zero lint errors.
- [ ] **Step 5: Commit**
  `git add src/pages/Profile.tsx src/pages/Leaderboard.tsx src/pages/Battles.tsx`
  `git commit -m "feat(pages): connect Profile, Leaderboard, and Battles to Arc testnet"`

---

### Task 6: Mobile Responsiveness, Touch Pinch-Zoom & End-to-End Verification

**Files:**
- Modify: `index.html`
- Modify: `src/index.css`
- Modify: `src/components/Sidebar.tsx`
- Modify: `src/trade/trade.css`
- Modify: `src/pages/Trade.tsx`
- Modify: `src/pages/pages.css`

**Interfaces:**
- Preserves all desktop layouts (`> 768px`) while adding mobile layout (`<= 768px`).

- [ ] **Step 1: Update `index.html` viewport meta (`viewport-fit=cover`) and `src/index.css` + `src/components/Sidebar.tsx` for mobile bottom navigation (`<= 768px`)**
  - Fixed bottom bar (`height: 60px + env(safe-area-inset-bottom)`) with 4 nav items + compact settings/sound triggers; remove desktop left margin on `.page` and `.trade` on mobile.
- [ ] **Step 2: Make Trade HUD, popovers, and touch canvas mobile-ready (`src/trade/trade.css`, `src/pages/Trade.tsx`)**
  - Compact top HUD (asset pill + compact wallet pill) and bottom controls above bottom nav bar; clamp `.asset-menu`, `.traders`, `.stake-menu` to `calc(100vw - 24px)`.
  - Track active pointers on canvas: two-finger pinch zooms `cell.current` smoothly without firing `onTap`; single-finger tap places bet cleanly.
  - Use `100dvh` on mobile to prevent browser address-bar clipping.
- [ ] **Step 3: Make `Battles`, `Leaderboard`, `Profile`, and modals mobile-ready (`src/pages/pages.css`)**
  - `.modal` width `min(420px, calc(100vw - 24px))`, `max-height: calc(100dvh - 24px)`, `overflow-y: auto`.
  - Scrollable `.tbl-wrap` for data tables on narrow screens; responsive `.page-title`, `.big-num`, `.head-panel`, `.wallet-actions`.
- [ ] **Step 4: Run full verification across contracts, server, and frontend**
  Run:
  - `contracts/`: `forge test`
  - `server/`: `npm --prefix server test; if ($?) { npm --prefix server run typecheck }`
  - root: `npm run build; if ($?) { npm run lint }; if ($?) { node src/grid.check.ts }`
  - Smoke test live backend startup (`GET /api/health`, `GET /api/config`, live price ticks flowing from Coinbase WS).
- [ ] **Step 5: Commit**
  `git add index.html src/index.css src/components/Sidebar.tsx src/trade/trade.css src/pages/Trade.tsx src/pages/pages.css`
  `git commit -m "feat(ui): add mobile responsive layout and touch pinch-zoom"`
