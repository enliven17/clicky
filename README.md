# One More Tap

*Tap the grid. Ride the line.*

Tap-to-trade price grid. Pick a cell on the live chart; if the price touches that band inside its time window, the bet pays the cell multiplier.

All sound (effects and the adaptive background music) is synthesized in the browser with WebAudio; there are no audio files.

Current state: frontend only. Prices are a simulated feed and the balance is a local demo balance. No chain or wallet integration yet.

## Run

```bash
npm install
npm run dev
```

Brand guidelines: [BRAND.md](BRAND.md).

## Pages

- `/` – landing page

- `/trade` – live grid, asset picker, stake picker, active traders
- `/battles` – battle lobby
- `/leaderboard` – weekly rankings
- `/profile` – profile, referral link, wallet
