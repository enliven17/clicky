<p align="center">
  <img src="brand/social/x-banner.png" alt="clicky — Tap the grid. Ride the line." width="100%" />
</p>

<p align="center">
  <strong>Tap the grid. Ride the line.</strong><br />
  Five-second price windows on <em>any</em> Solana token — majors, memecoins and tokenized stocks —
  priced by real on-chain swaps from the CoinGecko API and settled in USDC on Solana.
</p>

<p align="center">
  <img alt="Solana devnet" src="https://img.shields.io/badge/Solana-devnet-9945FF?style=flat-square&labelColor=0C0C0E" />
  <img alt="Data: CoinGecko API" src="https://img.shields.io/badge/Data-CoinGecko_API-8DC63F?style=flat-square&labelColor=0C0C0E" />
  <img alt="Window: 5 seconds" src="https://img.shields.io/badge/Window-5s-FFFFFF?style=flat-square&labelColor=0C0C0E" />
  <img alt="Settlement: USDC" src="https://img.shields.io/badge/Settlement-USDC-1A9A52?style=flat-square&labelColor=0C0C0E" />
  <img alt="Program: Anchor" src="https://img.shields.io/badge/Program-Anchor_1.2-F2F2F0?style=flat-square&labelColor=0C0C0E" />
</p>

---

## What it is

clicky turns a live price chart into a tap-to-trade grid. Every column is a 5-second window, every row a price band.
Tap a cell to bet that the price will **touch** that band during that window; the further the cell is from the
current price, the higher the multiplier (up to 99x). Wins are paid in USDC on Solana a few seconds after the window closes.

Most "up/down" games only work on BTC, ETH and SOL because they depend on centralized price oracles. clicky
reads **every swap of a Solana DEX pool** through CoinGecko's on-chain API, so the grid works for the long tail too:
`$BONK`, `$WIF`, `$TRUMP`, `NVDAx`, `TSLAx`, `SPYx` — or any token you search for, as long as its pool is liquid.

**Hackathon track:** Long Tail — Trading & Financial Markets (also fits Consumer Apps).

## How CoinGecko data powers it

| Need | CoinGecko API | Where |
| :--- | :--- | :--- |
| Live price line + fast settlement | WebSocket `OnchainTrade` (G2) channel — every swap of each watched pool, ~5s after the block | [`convex/streamer.ts`](convex/streamer.ts) |
| Chart history + fallback settlement | `GET /onchain/networks/solana/pools/{pool}/trades` | [`convex/lib/coingecko.ts`](convex/lib/coingecko.ts), [`convex/settle.ts`](convex/settle.ts) |
| Market board (price, 24h change, volume, liquidity, logos) | `GET /onchain/networks/solana/pools/multi/{pools}?include=base_token` | [`convex/feedActions.ts`](convex/feedActions.ts) |
| "Trade any token" search | `GET /onchain/search/pools?network=solana` | [`src/trade/AssetMenu.tsx`](src/trade/AssetMenu.tsx) |
| Trending markets | `GET /onchain/networks/solana/trending_pools` | same |

The API key never reaches the browser: one shared WebSocket runs inside a Convex action (with a lease so only one
copy streams), writes swaps into a reactive table, and every open chart subscribes to that table. Pools stream only
while someone is watching them or has an open bet, which keeps credit usage tiny.

Prices are stored as 18-decimal fixed point, so a `$0.0000021` memecoin and `$60,000` cbBTC use the same exact math.

## How a bet works

```mermaid
sequenceDiagram
    participant P as Player (browser)
    participant C as Convex
    participant CG as CoinGecko
    participant S as Solana program
    CG-->>C: live swaps (WebSocket)
    P->>C: requestQuote(pool, cell, stake)
    C->>C: price cell from live swaps + volatility
    C-->>P: place_bet tx, co-signed by quote signer (also pays fees)
    P->>S: session key adds its signature, sends
    S->>S: escrow stake + full payout reservation
    Note over C: window closes (+ ~12s stream grace)
    C->>C: did any swap touch the band? (carried price + swaps in window)
    C->>S: settle_bet(won) by resolver
    S-->>P: payout credited to clicky balance
```

* **1-Click sessions.** The player authorizes a browser key once (`set_session`, 24h, max stake per bet). It can only
  place bets — never withdraw — and needs no SOL because the quote signer pays fees and rent.
* **Only server-priced bets.** `place_bet` requires the quote signer's signature, so the program accepts exactly the
  multiplier, band and window that were quoted.
* **Full escrow.** `vault >= player balances + bankroll + open payouts + battle pots` holds after every instruction
  (asserted in every test).
* **Settlement you can audit.** Outcomes come from real swaps. Fast path: the live stream, when it covered the whole
  window without a gap. Otherwise: CoinGecko REST trades ~3 minutes later. If neither can prove the window, the bet is
  never guessed — the player reclaims the stake after the timeout (`reclaim_stake`).
* **Manipulation guard.** Only pools with $100k+ liquidity and 1k+ swaps/day can be listed, and each payout is capped
  at 0.2% of pool liquidity, so moving a pool to paint your own cell costs more than it pays.

## Battles

Rounds are scheduled automatically: join with 1 USDC from your clicky balance, trade during the 3-minute round, and
the best net PnL takes the pot (minus 5% rake) straight into their balance. Under-filled rounds are refundable.

## Solana devnet deployment

| | Address |
| :--- | :--- |
| Program (`clicky`) | [`GnX37RFgeHFD2c6CVXXjpNv6ZRPv6PXw5Pfkz9EvR4j7`](https://explorer.solana.com/address/GnX37RFgeHFD2c6CVXXjpNv6ZRPv6PXw5Pfkz9EvR4j7?cluster=devnet) |
| Test USDC mint (6 dp) | [`GeSEHda7XL4HoRyjrr7vK7NhizPTfLi7SHykkKREei4K`](https://explorer.solana.com/address/GeSEHda7XL4HoRyjrr7vK7NhizPTfLi7SHykkKREei4K?cluster=devnet) |
| Config PDA | `5Dc2WtbBFRrJASVfBGJfWh8ySs61bYdprxZWyKL6fMa7` |
| Vault PDA | `H2gm7fepDHoidViLBEoDcUZi4g5MHKQGM7vg4kM4ox8N` |

New players get 1,000 test USDC and a little SOL from the in-app faucet (once per hour).

## Run locally

Requires Node.js 20+. For the program: Rust + Solana CLI (`cargo build-sbf`).

```bash
git clone https://github.com/enliven17/clicky.git
cd clicky
npm install
npx convex dev            # creates a Convex deployment and writes VITE_CONVEX_URL to .env.local
npm run dev
```

Convex environment variables (never commit them):

| Variable | Purpose |
| :--- | :--- |
| `COINGECKO_API_KEY` | CoinGecko Pro API key (REST + WebSocket) |
| `QUOTE_SIGNER_SECRET_KEY` | base58 key that co-signs quotes and pays bet fees |
| `RESOLVER_SECRET_KEY` | base58 key that settles bets and operates battles |
| `FAUCET_SECRET_KEY` | base58 mint authority of the test USDC |
| `CLICKY_PROGRAM_ID`, `USDC_MINT`, `SOLANA_RPC_URL` | deployment addresses |

Then seed the market board once:

```bash
npx convex run feedActions:seedFeatured
```

Deploy your own program and test USDC with `npx tsx scripts/bootstrap-devnet.ts`.

## Verify

```bash
npm run build && npm run lint
npx tsx --test tests/grid.test.ts
cd solana && cargo build-sbf && cargo test            # LiteSVM suite (11 tests)
npx tsx scripts/e2e-convex.ts <player-keypair.json>   # full devnet loop: deposit → quote → bet → settlement
```

## Inside the repository

| Path | What lives here |
| :--- | :--- |
| [`solana/`](solana/) | Anchor program: USDC vault, co-signed quotes, session keys, bets, battles + LiteSVM tests |
| [`convex/`](convex/) | CoinGecko stream + REST client, quote signer, settlement, battles scheduler, faucet |
| [`src/`](src/) | React 19 + Vite app: live canvas grid, market picker, Solana wallet adapter, 1-Click sessions |
| [`scripts/`](scripts/) | Devnet bootstrap, smoke and end-to-end scripts |
| [`brand/`](brand/) | Mark, wordmarks and social assets ([BRAND.md](BRAND.md)) |

## Devnet notice

clicky runs on Solana devnet with a test USDC mint. Test tokens have no real-world value.

<p align="center">
  <sub>clicky · built on Solana · data by CoinGecko</sub>
</p>
