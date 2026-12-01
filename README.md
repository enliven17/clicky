# clicky

Tap-to-trade price grid. Pick a cell on the live chart; if the price touches that band inside its time window, the bet pays the cell multiplier.

All sound (effects and the adaptive background music) is synthesized in the browser with WebAudio; there are no audio files.

Current state: frontend only. Prices are a simulated feed and the balance is a local demo balance. No chain or wallet integration yet.

Brand guidelines and assets: [BRAND.md](BRAND.md).

## Run

Requires Node.js 20 or newer (React Router 7).

```bash
npm install
npm run dev
```

## Pages

- `/trade` – live grid, asset picker, stake picker, active traders
- `/battles` – battle lobby
- `/leaderboard` – weekly rankings
- `/profile` – profile, referral link, wallet

## Contracts

Arc testnet contracts (TapVault, BattlePool) live in [`contracts/`](contracts/README.md), built and tested with Foundry.

Security review findings, fixes and validation: [SECURITY_REVIEW.md](SECURITY_REVIEW.md).
