# Clicky: Fully On-Chain with Live Prices & Mobile UI — Design

## Intent & Why

Transform Clicky from a local browser simulation into a real on-chain tap-to-trade application running on **Circle Arc Testnet (`5042002`)** with:
- Real-time market prices from free, unauthenticated exchange WebSocket streams (**Coinbase Exchange WS** primary with **Binance / Kraken WS** automatic failover),
- Instant **1-click on-chain betting** via bounded **Session Keys** (no wallet confirmation popup on every cell tap),
- Real on-chain USDC escrow, settlement, leaderboard, profile, and battle pool integration,
- Full **mobile responsiveness**,
- Systematic, atomic git commits for every logical milestone.

## Goals, Non-Goals, and Anti-Goals

### Goals
1. **Real live prices:** Replace the simulated random walk in `src/price.ts` with live **Coinbase Exchange WebSocket** (`ETH-USD`, `BTC-USD`, `SOL-USD`) ticks with automatic failover to **Binance / Kraken** public WebSockets (removing the fictional `???` asset and enabling `SOL`).
2. **Single source of truth for ticks:** Backend ingests live ticks, broadcasts the exact same ticks over WebSocket to all clients, and uses those recorded ticks for quote pricing and `TapVault` settlement.
3. **1-click on-chain betting (no popup per tap):** Extend `TapVault.sol` with revocable, expiry- and stake-bounded **Session Keys** (`setSession` / `revokeSession`). After one session authorization, every grid tap submits a real on-chain `placeBet` tx silently via the browser's ephemeral session key.
4. **Full on-chain frontend:** Wire `Trade`, `AddFunds`, `Profile`, `Leaderboard`, and `Battles` to Arc Testnet (`5042002`) using `viem` and the backend API/indexer.
5. **Mobile-first usability:** Bottom tab navigation on mobile (`<= 768px`), compact Trade HUD, touch pinch-to-zoom on the canvas, viewport-safe popovers/modals, and responsive tables/panels.
6. **Systematic commits:** Commit each cohesive milestone cleanly (design doc, contract upgrade + tests, backend service, frontend chain + live trading, secondary pages, mobile UI).

### Non-Goals
- On-chain pull-oracle settlement (excluded due to latency in 5-second real-time rounds).
- Fiat/card/exchange on-ramps (`AddFunds` focuses on Arc Testnet USDC wallet deposit/withdraw + Circle Faucet link).
- Mainnet deployment or storing real private keys in git.
- Paid market-data APIs.

### Anti-Goals
- Wallet confirmation popups on every cell tap.
- Chart/resolver tick divergence (where the UI shows a touch but on-chain settlement marks a loss).
- Allowing a compromised browser session key to withdraw funds, reclaim to another address, or exceed per-bet stake/expiry limits.
- Degrading the existing desktop visual design language (`BRAND.md`).

## Constraints

- **Network:** Circle Arc Testnet, Chain ID `5042002`, RPC `https://rpc.testnet.arc.io` (alt RPCs in `contracts/README.md`), Explorer `https://explorer.testnet.arc.io`.
- **Token:** Canonical USDC ERC-20 interface `0x3600000000000000000000000000000000000000` (6 decimals). Gas is paid in native USDC (18 decimals, min base fee 20 gwei).
- **Contract Accounting Invariant:** `usdc.balanceOf(vault) == totalPlayerBalance + bankroll + totalOpenPayout` must remain strictly enforced and verified by Foundry invariant tests.
- **No external API keys required for prices:** Free unauthenticated public WebSocket feeds (`wss://ws-feed.exchange.coinbase.com`, failover to `wss://stream.binance.com:9443` / `wss://ws.kraken.com/v2`). Note: Pyth Hermes public endpoint now returns `401 Unauthorized` without a Pyth API key, so we do not depend on it.
- **Environment:** Windows / Node 20+ / Foundry (`forge`, `cast`).

## Approaches Considered

### Approach 1: Keep Existing `TapVault` Untouched + Unified Backend
- Deploy existing audited `TapVault` / `BattlePool` as-is.
- Every cell tap opens a MetaMask/wallet confirmation popup for `placeBet`.
- **Why rejected:** Directly conflicts with the requirement that taps must not trigger a wallet confirmation popup every time, especially on mobile during 5-second windows.

### Approach 2: Direct Browser Exchange WebSocket + Independent Backend Feed
- Browser connects directly to Binance/Coinbase WS; backend connects independently.
- **Why rejected:** Introduces tick-divergence risk at 5-second boundaries (chart vs. resolver disagreement) and geo-blocking issues with some exchange endpoints.

### Approach 3 (Chosen): `TapVault` Session Keys + Unified Exchange-WS Backend + `viem` Frontend
- Add bounded `Session` delegation to `TapVault.sol` (keeping all existing accounting, pull-pattern payouts, and withdrawal protections intact).
- Single Node/TypeScript backend (`server/`) ingests live ticks from Coinbase Exchange WS (with Binance/Kraken failover), broadcasts them via WebSocket to frontends, signs EIP-712 quotes, indexes contract events, and settles bets via `RESOLVER_ROLE`.
- Frontend uses `viem` for wallet/contract interactions and an ephemeral local session key for 1-click on-chain `placeBet`.
- **Trade-off:** Requires adding and testing session-key logic in `TapVault.sol` and funding the ephemeral session key with a tiny amount of Arc Testnet native USDC for gas (handled automatically in the 1-click session setup modal, with a reclaim/revoke option).

## Detailed Design

### 1. Smart Contracts (`contracts/`)

#### `TapVault.sol` Session Key Extension
Add per-player session key delegation restricted strictly to `placeBet`:

```solidity
struct Session {
    address key;
    uint64 expiry;
    uint128 maxStakePerBet;
}

mapping(address => Session) public sessions;

event SessionUpdated(
    address indexed player,
    address indexed sessionKey,
    uint64 expiry,
    uint128 maxStakePerBet
);

error InvalidSession();
error SessionUnauthorized(address caller, address player);
error SessionExpired(uint64 expiry, uint256 nowTs);
error SessionStakeExceeded(uint256 stake, uint128 maxStake);
```

- `setSession(address key, uint64 expiry, uint128 maxStakePerBet) external`:
  - If `key == address(0)`: deletes `sessions[msg.sender]` and emits `SessionUpdated(msg.sender, address(0), 0, 0)`.
  - Otherwise: requires `expiry > block.timestamp`, `maxStakePerBet >= minStake`, and `key != msg.sender`; stores `sessions[msg.sender]` and emits `SessionUpdated`.
- `revokeSession() external`: deletes `sessions[msg.sender]` and emits `SessionUpdated(msg.sender, address(0), 0, 0)`.
- `placeBet(Quote calldata q, bytes calldata signature)`:
  - Replaces `if (msg.sender != q.player) revert NotQuotePlayer(...)` with:
    - If `msg.sender != q.player`: load `Session memory s = sessions[q.player]`.
      - If `s.key != msg.sender` revert `SessionUnauthorized(msg.sender, q.player)`.
      - If `block.timestamp > s.expiry` revert `SessionExpired(s.expiry, block.timestamp)`.
      - If `q.stake > s.maxStakePerBet` revert `SessionStakeExceeded(q.stake, s.maxStakePerBet)`.
  - All accounting (`balanceOf[q.player]`, `nonceUsed[q.player][q.nonce]`, `bets[betId].player = q.player`, `BetPlaced` event) continues to target `q.player`.
- `withdraw(amount, to)` and `reclaimStake(betId)` remain strictly `msg.sender`-only (never callable by a session key).
- **Tests:** Extend `TapVault.t.sol` and `TapVault.invariant.t.sol` to cover valid session bet, unauthorized caller, expired session, stake above `maxStakePerBet`, revocation, withdraw-blocked-for-session-key, and invariant preservation.
- **`BattlePool.sol`:** Unchanged.

### 2. Live Price Feeds & Assets (Builder Call)

- Active assets: **ETH** (`ETH-USD`), **BTC** (`BTC-USD`), **SOL** (`SOL-USD`). Remove the fictional `???` asset; default asset on `/trade` becomes `ETH`.
- **Feed Providers (verified live without API keys):**
  - Primary: **Coinbase Exchange WebSocket** (`wss://ws-feed.exchange.coinbase.com`, `ticker` channel for `ETH-USD`, `BTC-USD`, `SOL-USD`) — true USD pairs, globally accessible, zero API key.
  - Failover: **Binance** (`wss://stream.binance.com:9443/stream?streams=ethusdt@aggTrade/btcusdt@aggTrade/solusdt@aggTrade`) and **Kraken** (`wss://ws.kraken.com/v2`) public WebSockets if the primary stream drops for >5 seconds.
- **Grid parameters:**
  - `ETH`: row step `$1`, initial fallback vol `0.48`
  - `BTC`: row step `$25`, initial fallback vol `12`
  - `SOL`: row step `$0.05`, initial fallback vol `0.024`
  - Realized short-term volatility is continuously estimated on the backend from recent live ticks (clamped within safe bounds) and sent with snapshots/quotes so cell multipliers match real market conditions.
- **Resilience:** Price client auto-reconnects with exponential backoff and fails over across providers; connection state (`live` / `reconnecting`) is broadcast to clients so the Trade HUD reflects real feed health and disables betting when feed is stale (>5s without a tick).

### 3. Backend Service (`server/`)

A single lightweight Node + TypeScript service using `viem` and `ws`:

- **Price Ingestor (`server/src/prices.ts`):**
  - Connects to Coinbase Exchange WS (`wss://ws-feed.exchange.coinbase.com`) with automatic failover to Binance / Kraken WS. Seeds initial snapshot via public REST ticker on startup so the chart renders immediately.
  - Converts prices to both `number` (for UI/multiplier math) and 8-decimal `bigint` (for exact on-chain band comparison matching `TapVault.PRICE_DECIMALS = 8`).
  - Keeps a rolling tick buffer (at least 10 minutes per asset, optionally persisted to a lightweight local JSONL file) for settlement and client snapshots.
- **Quote Signer (`server/src/quote.ts`):**
  - `POST /api/quote` with `{ player, assetId, col, row, stakeUsdc }`.
  - Validates asset, fresh price feed, `windowStart >= firstBettableCol(now) * COL_SEC`, stake within on-chain `minStake` / `maxPayout`.
  - Computes multiplier using shared `multiplier()` logic from `src/grid.ts`, converts to `multiplierBps = Math.floor(mult * 10_000)`.
  - Builds EIP-712 `Quote` (`expiry = now + 4`, random 256-bit `nonce`, 8-decimal `priceLo`/`priceHi`), signs with `QUOTE_SIGNER_PRIVATE_KEY`, returns `{ quote, signature, multiplier }`.
- **On-Chain Indexer & Resolver (`server/src/chain.ts`):**
  - Watches `TapVault` events (`BetPlaced`, `BetSettled`, `BetRefunded`) and `BattlePool` events (`BattleCreated`, `Joined`, `BattleSettled`, `BattleCancelled`), backfilling from `START_BLOCK` on startup.
  - Tracks continuous tick-coverage intervals per asset. Every second, for each open bet where `now >= windowEnd` and `now < windowEnd + settleTimeout`:
    - If live ticks cover `[windowStart, windowEnd)`, evaluates `touched()` on the 8-decimal tick buffer and settles via `TapVault.settleBets(ids, won)` (batches up to `MAX_BATCH`, `maxFeePerGas >= 20 gwei`).
    - If live ticks are missing (e.g., server outage), **skips settlement** (never falsely marks a bet as lost) so the player can call `reclaimStake` after `settleTimeout` (default `1 hours` in `TapVault` constructor).
  - **BattlePool settlement (our call):** When an open battle with `playerCount >= 2` passes `endTime`, the resolver computes each joined entrant's net settled `TapVault` PnL within `[startTime, endTime]` (tie-breaker: highest trade volume, then earliest joiner) and calls `BattlePool.settle(battleId, winner)`. Creating battles (`createBattle`) is gated in the UI (`+ New battle` modal) to wallets holding `OPERATOR_ROLE`.
  - Exposes indexed read endpoints:
    - `GET /api/config` — chain ID, RPC, contract addresses, assets, limits.
    - `GET /api/bets?player=0x...` — player's on-chain bets.
    - `GET /api/leaderboard?period=day|week|month|all` — real on-chain settled PnL leaderboard.
    - `GET /api/traders` — active on-chain traders.
    - `GET /api/battles` — on-chain `BattlePool` battles (status, pot, entrants, winner, join/claim/refund eligibility).
- **WebSocket Server (`WS /ws`):**
  - Sends initial `{ type: "snapshot", feeds, vols, status }` on connect.
  - Broadcasts `{ type: "tick", assetId, t, p, vol }` on every Pyth update.
  - Broadcasts `{ type: "betPlaced", ... }` and `{ type: "betSettled", ... }` so all connected clients see real live bets and instant settlement animations.
- **Vite Dev Proxy:** `vite.config.ts` proxies `/api` and `/ws` to `http://localhost:3001` in development, and supports `VITE_API_URL` / `VITE_WS_URL` overrides for production.

### 4. Frontend On-Chain Integration (`src/`)

- **Chain & Wallet Layer (`src/chain/`):**
  - `viem` public client targeting Arc Testnet (`5042002`) + EIP-6963 multi-wallet discovery & EIP-1193 (`window.ethereum`) injected wallet client (works on desktop extensions and mobile wallet in-app browsers like MetaMask/Rabby/Coinbase Wallet with zero external API keys; on standard mobile browsers without an injected provider, shows a clear "Open in MetaMask / Mobile Wallet" deep-link prompt).
  - Auto-prompts `wallet_switchEthereumChain` / `wallet_addEthereumChain` for Arc Testnet (`5042002`, `https://rpc.testnet.arc.io`, native currency `USDC` 18 decimals).
  - Reactive hooks for: connected address, chain status, wallet USDC balance, `TapVault.balanceOf(player)`, `TapVault.bankroll()`, and active `TapVault.sessions(player)`.
- **1-Click Session Key Flow (`src/chain/session.ts`):**
  - Ephemeral private key generated with `viem/accounts` (`generatePrivateKey`), stored in `localStorage` keyed by `(chainId, vaultAddress, playerAddress)`.
  - "Enable 1-Click Play" action (shown when wallet is connected & funded but session is inactive/expired):
    1. If session key's native USDC gas balance `< 0.02 USDC`, sends `0.05` native USDC from main wallet to session key.
    2. Calls `TapVault.setSession(sessionKey.address, now + 24h, maxStakePerBet)` from main wallet.
  - Once active, tapping a cell on `/trade`:
    1. Requests signed quote from `POST /api/quote`.
    2. Optimistically renders the bet as `pending` on the grid.
    3. Submits `TapVault.placeBet(quote, signature)` directly via the local session key (zero wallet popups, sub-second Arc finality).
    4. Transitions to `open` on tx confirmation (or reverts optimistic state with toast/sound on failure).
    5. Transitions to `won` / `lost` when `BetSettled` arrives via WebSocket (refreshing on-chain vault balance).
  - Users can revoke their session key and sweep remaining native gas USDC back to their main wallet from `Profile` or `AddFunds`.
- **Pages:**
  - `AddFunds.tsx`: Connect/disconnect wallet, switch to Arc Testnet, deposit USDC (`approve` + `deposit`), withdraw USDC (`withdraw`), enable/revoke 1-click session, and link to Circle Arc Testnet Faucet.
  - `Trade.tsx`: Consumes live WebSocket price feed + real on-chain balance + real on-chain crowd/active traders + 1-click session betting. Removes local `resolveBets` simulation and `localStorage` fake balance.
  - `Profile.tsx`: Real wallet address, real on-chain vault balance, deposit/withdraw buttons, 1-click session controls, and real recent on-chain bets table (with `reclaimStake` button if any bet ever passes `reclaimableAt`).
  - `Leaderboard.tsx`: Real on-chain PnL rankings from `/api/leaderboard` with clean empty state.
  - `Battles.tsx`: Reads on-chain `BattlePool` battles, allows `approve` + `join`, `claim`, and `refund` directly on Arc Testnet.

### 5. Mobile Responsiveness

- **Navigation (`<= 768px`):**
  - `.sidebar` converts to a fixed bottom bar (`height: 60px`, safe-area padding) with 4 icon+label nav items (`Trade`, `Battle`, `Leaderboard`, `Profile`).
  - Settings & Music buttons move into a compact floating or top-bar control on mobile so nothing is lost.
  - `.page` and `.trade` drop left sidebar margin and reserve bottom bar space; `.trade` uses `100dvh` to avoid mobile URL-bar overflow.
- **Trade Grid & HUD (`<= 768px`):**
  - Compact top HUD: asset selector pill on top-left, compact wallet balance pill on top-right (tapping opens `AddFunds`), condensed price/status indicator.
  - Bottom controls above nav bar: active traders pill on bottom-left, stake selector pill + 1-click status indicator on bottom-right.
  - Popovers (`.asset-menu`, `.traders`, `.stake-menu`) clamp to `min(width, calc(100vw - 24px))` with vertical scroll if needed.
  - Canvas touch gestures: single-finger tap places bet; two-finger pinch zooms grid cell size smoothly.
- **Pages & Modals (`<= 768px`):**
  - `.modal` uses `width: min(392px, calc(100vw - 24px))`, `max-height: calc(100dvh - 32px)`, scrollable body.
  - `.page-title` and `.big-num` scale smoothly down for narrow screens (`360px–430px`).
  - `.tbl` wrapped in horizontally scrollable container so tables never break viewport width.

### 6. Deployment & Configuration

- `contracts/script/Deploy.s.sol` continues to deploy both `TapVault` and `BattlePool` (same constructor args).
- `.env.example` files document required environment variables for `contracts/` and `server/` (and frontend `VITE_*` vars).
- Real deployment to Arc Testnet requires a funded deployer key in `contracts/.env` (never committed). If a funded key is present locally, we deploy and verify; otherwise we provide the exact commands and support local Anvil/Arc-fork verification as well.

## What's Left to the Builder

- Exact volatility clamping formula and smoothing window in `server/src/prices.ts`.
- Exact error toast / inline status banner styling matching `BRAND.md`.
- Whether to persist backend tick/bet index to a lightweight JSON file or reconstruct solely from RPC logs on restart.
- Exact Foundry gas-snapshot updates after `TapVault.sol` session-key additions.
