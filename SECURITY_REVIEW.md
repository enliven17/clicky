# Security review

Scope: React demo, npm dependencies, TapVault, BattlePool and deployment script. Findings below describe the original behavior and the implemented fixes. Severity reflects the required privileges and actual application exposure.

## Fixed findings

| Severity | Location | Issue and impact | Fix |
| --- | --- | --- | --- |
| MEDIUM | `contracts/src/TapVault.sol:338`, `contracts/src/BattlePool.sol:130` | Settlement remained valid after the refund deadline. A late resolver could front-run a player's reclaim/refund and remove the now-available exit. Requires the resolver role; this was not an authorization bypass. | Reject `block.timestamp >= deadline` with `SettlementExpired`. TapVault uses the timeout stored with the bet. Refund eligibility and settlement validity no longer overlap. |
| MEDIUM | `contracts/src/BattlePool.sol:136`, `contracts/src/BattlePool.sol:159` | A battle with one entrant could settle and charge rake despite having no opponent. Without operator cancellation, the entrant also had to wait until the resolver timeout to exit. | Require `playerCount >= 2` for settlement; allow a full refund at/after start if fewer than two entrants joined. |
| MEDIUM (dependency) | `package.json:15`, `package-lock.json` | React Router 6.30.6 was in the affected ranges of two security advisories. All navigation destinations here are hardcoded, and the SSR advisory does not apply to this declarative SPA, so no exploitable application path was established. | Upgrade `react-router-dom` and its router dependency to 7.18.6 and regenerate the lockfile. Audit entries fell from 2 to 0. |
| LOW | `contracts/script/Deploy.s.sol:25` | Casting a uint256 environment value directly to uint48 silently truncated oversized `ADMIN_DELAY` values, potentially turning a configured delay into zero. Requires a deployment configuration error. | Use `SafeCast.toUint48(...)`, which reverts on overflow. |
| LOW | `contracts/src/BattlePool.sol:95` | The operator could create a battle where `entryFee * maxPlayers` exceeded the uint128 pot capacity. Later entrants would revert before the advertised capacity was reached. Checked arithmetic prevented theft. | Require `entryFee <= type(uint128).max / maxPlayers` at creation. |

Added root `.env` / `.env.*` ignore rules while keeping `.env.example` trackable, to reduce accidental secret commits. This is preventive hardening, not a finding of leaked credentials.

For example, settlement now enforces the same boundary that enables reclaim:

```solidity
uint256 deadline = uint256(b.windowEnd) + b.settleTimeout;
if (block.timestamp >= deadline) revert SettlementExpired(betId, deadline);
```

An expired entry still reverts an entire TapVault settlement batch; resolvers must omit expired IDs. Function signatures and storage layouts are unchanged. These contracts are not upgradeable, so existing deployments require migration to newly deployed contracts to receive these fixes.

## Validation

- Six regression scenarios failed against the original contracts before the fixes.
- `forge test`: 60 passed, including 1,000 runs per fuzz test and 256 x 64 calls per invariant. Coverage includes both timeout sides, both bet outcomes, atomic batch rollback, underfilled refunds, maximum safe pot and deployment delay overflow.
- `forge fmt --check` and `forge build --sizes`: passed. Foundry flags the intentional timestamp comparisons; timestamp drift remains part of the existing trust model.
- `npm audit --json`: zero known npm vulnerabilities reported by the configured registry.
- `npm run build` and `node src/grid.check.ts`: passed, using Node 24.15.0.
- `npm run lint`: zero errors; one pre-existing Fast Refresh warning in `src/main.tsx:12`.
- Production-preview browser checks: all four sidebar routes, unknown-route fallback, Settings and Add Funds dialogs passed. No runtime errors or unhandled rejections observed during the navigation/dialog checks.

## Remaining trust boundaries

The resolver still decides outcomes within the settlement period; this review does not add on-chain price verification. The quote signer controls pricing within configured limits. Token accounting assumes the intended, trusted USDC interface with exact transfers, not arbitrary fee-on-transfer or rebasing tokens. The frontend remains a local simulation: its balance and prices must never authorize real payouts. Hosted security headers, backend services and live-chain behavior were outside this repository-local review.

Dependency sources: [unexpected external redirect advisory](https://github.com/remix-run/react-router/security/advisories/GHSA-wrjc-x8rr-h8h6) and [SSR hydration advisory](https://github.com/remix-run/react-router/security/advisories/GHSA-337j-9hxr-rhxg). Both list 7.18.0 as the first patched version; the SSR advisory explicitly excludes declarative mode.
