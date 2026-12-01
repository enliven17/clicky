# One More Tap: contracts

Foundry project for the on-chain side of One More Tap on **Circle Arc testnet**.

- `src/TapVault.sol`: player balances, house bankroll, signed-quote bets, resolver settlement, timeout reclaim.
- `src/BattlePool.sol`: minimal sketch of the battle escrow (entry fee, resolver posts winner, refunds).

## Arc testnet facts (verified 2026-11-18)

| Item | Value | Source |
| :- | :- | :- |
| Chain ID | `5042002` (confirmed live with `cast chain-id`) | [Connect to Arc](https://docs.arc.io/arc/references/connect-to-arc) |
| RPC (HTTP / WS) | `https://rpc.testnet.arc.io` / `wss://rpc.testnet.arc.io` | [RPC endpoints](https://docs.arc.io/arc/references/rpc-endpoints) |
| Alt RPCs | `https://rpc.blockdaemon.testnet.arc.io`, `https://rpc.drpc.testnet.arc.io`, `https://rpc.quicknode.testnet.arc.io` | [RPC endpoints](https://docs.arc.io/arc/references/rpc-endpoints) |
| Explorer | <https://explorer.testnet.arc.io> (Blockscout) | [Connect to Arc](https://docs.arc.io/arc/references/connect-to-arc) |
| Faucet | <https://faucet.circle.com> (choose **Arc Testnet**) | [Contract addresses](https://docs.arc.io/arc/references/contract-addresses) |
| Gas token | Native USDC, **18 decimals** in the native view (`msg.value`, `address.balance`) | [EVM differences](https://docs.arc.io/arc/references/evm-differences) |
| USDC ERC-20 interface | `0x3600000000000000000000000000000000000000`, **6 decimals**, symbol `USDC` (confirmed live with `cast call`) | [Contract addresses](https://docs.arc.io/arc/references/contract-addresses) |
| Fees | EIP-1559 with EWMA smoothing, 20 gwei minimum base fee, so set `maxFeePerGas >= 20 gwei` | [Gas and fees](https://docs.arc.io/arc/references/gas-and-fees) |

Docs have moved from `docs.arc.network` to `docs.arc.io`. Mainnet is chain `5042` (`https://rpc.mainnet.arc.io`).

Arc-specific behavior that matters here:

- The native balance and the ERC-20 interface are **the same asset**. The ERC-20 view truncates anything below 1e-6 USDC. TapVault only uses the ERC-20 interface (6 decimals). It never touches `msg.value` and has no payable functions, so 18-decimal amounts never enter the vault's math.
- A value transfer to or from a **blocklisted** address reverts. Payouts are credited to internal balances (pull pattern), so one blocklisted player cannot block settlement for anyone else.
- `PREVRANDAO` always returns 0. Nothing here uses on-chain randomness.
- Circle ships **Arc Foundry** (`arc-forge`, `arc-cast`, `arc-anvil`), a fork that simulates Arc precompiles. Upstream `forge` builds, tests and deploys these contracts fine because they are plain ERC-20 logic. Use `arc-cast run <tx>` to debug Arc-specific reverts. Binaries ship for Linux/macOS, so on Windows use WSL. See [Install Arc Foundry](https://docs.arc.io/arc/tutorials/install-arc-foundry).

## Setup

```bash
cd contracts
forge install foundry-rs/forge-std --no-git
forge install OpenZeppelin/openzeppelin-contracts@v5.4.0 --no-git
forge build
forge test
```

`lib/` is gitignored, so run the two `forge install` lines after a fresh clone. Toolchain: solc 0.8.30, `evm_version = prague` (Arc targets Osaka, which is a superset), optimizer 200 runs.

## TapVault

### Flow

1. The player calls `usdc.approve(vault, amount)` once, then `deposit(amount)`. This credits the internal balance.
2. The player taps a cell. The backend returns an EIP-712 `Quote` signed by a `QUOTE_SIGNER_ROLE` key.
3. The player calls `placeBet(quote, sig)`. The vault debits `stake` and reserves `payout - stake` from the free bankroll.
4. After `windowStart + windowLength`, the resolver calls `settleBet(id, won)`. On a win, `payout` goes to the player's internal balance. On a loss, the stake and the released reservation go back to the bankroll.
5. If the resolver has not settled by `windowEnd + settleTimeout` (24h default, snapshotted per bet), the player calls `reclaimStake(id)`.
6. The player calls `withdraw(amount, to)` at any time, including while paused.

Accounting invariant, enforced by the invariant tests:
`usdc.balanceOf(vault) == totalPlayerBalance + bankroll + totalOpenPayout`. It holds as equality unless someone transfers USDC to the vault directly.

### EIP-712

Domain: `name = "OneMoreTap"`, `version = "1"`, `chainId`, `verifyingContract = vault`.

```
Quote(address player,bytes32 assetId,uint64 windowStart,uint32 windowLength,int256 priceLo,int256 priceHi,uint256 stake,uint32 multiplierBps,uint64 expiry,uint256 nonce)
```

- `assetId`: `keccak256("BTC-USD")` or similar.
- `priceLo` / `priceHi`: 8 fixed decimals, inclusive band (matches `touched()` in `src/grid.ts`).
- `stake`: USDC base units (6 dp).
- `multiplierBps`: `10_000 = 1.00x`. `payout = stake * multiplierBps / 10_000`, rounded down. Convert `multiplier()` from `grid.ts` with `Math.floor(m * 10_000)`.
- `nonce`: any unused value per player. Random 256-bit nonces let several quotes be in flight at once.

`hashQuote(quote)` returns the digest on-chain. `test_hashQuote_matchesManualEip712` locks the layout.

viem signing (backend):

```ts
const types = { Quote: [
  { name: 'player', type: 'address' }, { name: 'assetId', type: 'bytes32' },
  { name: 'windowStart', type: 'uint64' }, { name: 'windowLength', type: 'uint32' },
  { name: 'priceLo', type: 'int256' }, { name: 'priceHi', type: 'int256' },
  { name: 'stake', type: 'uint256' }, { name: 'multiplierBps', type: 'uint32' },
  { name: 'expiry', type: 'uint64' }, { name: 'nonce', type: 'uint256' },
] } as const
const signature = await signer.signTypedData({
  domain: { name: 'OneMoreTap', version: '1', chainId: 5042002, verifyingContract: VAULT },
  types, primaryType: 'Quote', message: quote,
})
```

### API

| Function | Access | Notes |
| :- | :- | :- |
| `deposit(amount)` | anyone, not paused | needs prior `approve` |
| `withdraw(amount, to)` | balance owner | never paused |
| `placeBet(Quote, sig) -> betId` | `quote.player` only, not paused | |
| `settleBet(betId, won)` / `settleBets(ids, won)` | `RESOLVER_ROLE` | after window end, at most 100 per batch, works while paused |
| `reclaimStake(betId)` | bet player | after `windowEnd + bet.settleTimeout` |
| `fundBankroll(amount)` / `withdrawBankroll(amount, to)` | `DEFAULT_ADMIN_ROLE` | withdraw only from free bankroll |
| `setLimits(minStake, maxPayout, minMultBps, maxMultBps, settleTimeout)` | `DEFAULT_ADMIN_ROLE` | timeout 1h to 7d, min multiplier >= 1.0x |
| `pause()` / `unpause()` | `PAUSER_ROLE` | |
| `grantRole` / `revokeRole` | `DEFAULT_ADMIN_ROLE` | rotate signer or resolver |
| `beginDefaultAdminTransfer` / `acceptDefaultAdminTransfer` | OZ `AccessControlDefaultAdminRules` | two-step admin transfer with a delay |
| views | | `balanceOf`, `bets`, `nonceUsed`, `bankroll`, `totalPlayerBalance`, `totalOpenPayout`, `reclaimableAt`, `hashQuote`, `domainSeparator`, limits |

Default limits: min stake 0.10 USDC, max payout 10,000 USDC, multiplier 1.1x to 99x (same as `MIN_MULT`/`MAX_MULT` in `grid.ts`), settle timeout 24h.

Events: `Deposited`, `Withdrawn`, `BankrollFunded`, `BankrollWithdrawn`, `BetPlaced(betId, player, assetId, quote, payout)`, `BetSettled(betId, player, won, paidOut)`, `BetRefunded`, `LimitsUpdated`, plus the OZ role and pause events. The resolver reads band and window from `BetPlaced`.

### Security notes and trust model

- **The resolver is trusted.** It can mark any bet lost. The MVP relies on an off-chain price oracle. Next steps: publish the tick source, or verify Pyth/RedStone price updates on-chain at settlement.
- **The quote signer is trusted for pricing.** A leaked signer key can only produce quotes inside `setLimits` bounds, and each bet is capped by `maxPayout` and backed by the bankroll. Response: `revokeRole(QUOTE_SIGNER_ROLE, key)` plus `pause()`.
- **Stale-quote option.** A player may hold a signed quote until `expiry` and submit it only if the price moves their way. Keep `expiry` very short (1 to 3 s; Arc finality is under a second) and keep `windowStart` at least one column out.
- **Timestamp drift.** `windowStart > block.timestamp` is checked against the proposer's timestamp. With 5-second windows, the signer should never quote the current or next-starting column.
- **Late resolver.** After the timeout, a player who knows they lost can reclaim the stake. This is the intended liveness penalty, so keep the resolver well under 24h.
- Pause blocks only new risk (`deposit`, `placeBet`). Exits and settlement stay open so a pause never traps funds.
- USDC has no transfer hooks. `nonReentrant` and CEI are applied anyway. `placeBet`, `settle` and `reclaimStake` make no external calls.
- USDC sent to the vault directly (not through `deposit` or `fundBankroll`) is not credited and cannot be recovered. This is deliberate: the vault has no sweep function.
- Not upgradeable. A new version means a new deploy and a user migration.

## BattlePool (sketch)

`createBattle(fee, start, end, maxPlayers <= 64, rakeBps <= 10%)` is `OPERATOR_ROLE`. `join(id)` is allowed before start and pulls the fee. `settle(id, winner)` is `RESOLVER_ROLE`, runs after end, requires the winner to be an entrant, and credits `pot - rake` to `claimable`. `claim(to)` pays out the claimable amount. `cancel(id)` is the operator path, and `refund(id)` is open to entrants once the battle is cancelled or 24h past end without settlement. `withdrawRake(to)` is admin only. It is not wired into the deploy script yet.

## Tests

```bash
forge test                 # 50 tests: unit, fuzz, invariant
forge coverage --no-match-coverage "(test|script)" --ir-minimum
forge snapshot             # writes .gas-snapshot
forge build --sizes        # TapVault 12.6 kB, BattlePool 8.2 kB runtime (< 24 kB)
```

## Deploy (Arc testnet)

1. Create a deployer key, then fund it at <https://faucet.circle.com> (Arc Testnet). USDC pays for gas. A deploy simulation estimated about 3.9M gas, roughly 0.18 USDC.
2. `cp .env.example .env` and fill in `PRIVATE_KEY`, `QUOTE_SIGNER`, `RESOLVER`. Optionally set `ADMIN` and `ADMIN_DELAY`.
3. Dry run, then broadcast:

```bash
source .env
forge script script/Deploy.s.sol:Deploy --rpc-url https://rpc.testnet.arc.io
forge script script/Deploy.s.sol:Deploy --rpc-url https://rpc.testnet.arc.io --broadcast
```

4. Verify on Blockscout:

```bash
forge verify-contract <VAULT> src/TapVault.sol:TapVault \
  --chain-id 5042002 --verifier blockscout --verifier-url https://explorer.testnet.arc.io/api/ \
  --constructor-args $(cast abi-encode "constructor(address,address,uint48,address,address)" \
    0x3600000000000000000000000000000000000000 <ADMIN> <ADMIN_DELAY> <QUOTE_SIGNER> <RESOLVER>)
```

5. Seed the house: `cast send 0x3600000000000000000000000000000000000000 "approve(address,uint256)" <VAULT> <amount>`, then `cast send <VAULT> "fundBankroll(uint256)" <amount>`. Both use 6-decimal units and run from the admin key.

The script refuses any `USDC_ADDRESS` whose `decimals()` is not 6. On chain 5042002 it also requires the canonical `0x3600...` address.
