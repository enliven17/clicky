# clicky brand kit

## Name and line

- **clicky**, always lowercase, one word.
- Tagline: *Tap the grid. Ride the line.*
- One-liner: *A tap-to-trade price grid. Five-second windows, paid in USDC, built on Solana.*

## Mark

A 3 × 3 grid with the centre cell lit: one tap on the price grid.

| Asset | File |
|---|---|
| Mark (vector) | `brand/mark.svg`, also the favicon at `public/clicky-mark.svg` |
| Wordmark on light | `brand/wordmark-on-light.png` |
| Wordmark on dark | `brand/wordmark-on-dark.png` |
| In code | `src/components/Brand.tsx` (`ClickyMark`, `ClickyWordmark`, `ClickyLogo`) |

- The tile is ink `#0C0C0E`, the eight resting cells are `#3A3A40`, only the centre cell is orange.
- Minimum size 16 px. Clear space: a quarter of the mark's width on every side.
- Do not move the lit cell, light more than one cell, recolor the tile, or add shadows and gradients.

## Wordmark

`clicky` in Inter Tight 600, tracking −4.5%. The "i" is a dotless i whose dot is an orange square: the lit cell again. In code the dot is drawn by CSS, so the word stays real text.

## Color

| Token | Hex | Use |
|---|---|---|
| Background | `#F2F2F0` | page, gaps between panels |
| Panel | `#FFFFFF` | every surface |
| Panel 2 | `#F7F7F5` | hover, quiet fills |
| Line | `#E7E7E3` | dividers |
| Ink | `#0C0C0E` / `#111111` | text, mark tile |
| Ink 2 | `#5C5C57` | secondary text, labels |
| Ink 3 | `#9B9B95` | hints |
| **Orange** | `#FF5A1F` | the only accent: active nav tile, wallet tile, open bets, live state |
| Up | `#1A9A52` | gains only |

One orange block per screen region. No gradients, no glow.

## Type

| Role | Typeface |
|---|---|
| Headlines | **Inter Tight 300**, tracking −5.5%, very large |
| UI text | Inter Tight 400–600 |
| Labels, numbers, buttons | **Geist Mono**, uppercase, tracking +3% |

Both are free Google Fonts.

## Layout language

- Grey page, white panels with 8 px radius and 10 px gaps between them.
- Left navigation as stacked white tiles: a dot-matrix icon at the top, an uppercase mono label at the bottom. The active page is the orange tile.
- Section chips: a small bordered box with a number, then an uppercase label (`02  HEAD-TO-HEAD`).
- Key/value readouts in mono, top right of a panel.
- Feature panels go full orange with white type.

## Social

| Asset | Size | File |
|---|---|---|
| X profile picture | 400 × 400 | `brand/social/x-avatar.png` |
| X header | 1500 × 500 | `brand/social/x-banner.png` |
| LinkedIn banner | 1584 × 396 | `brand/social/linkedin-banner.png` |

Source: `brand/source.html`. Open it in a browser and capture each board at 1× to regenerate.
LinkedIn covers the bottom-left corner with the profile picture, so its copy starts 400 px from the left.

## Voice

Short and plain. Numbers before adjectives. No hype, no emoji, no exclamation marks, no financial promises.

## Sound

Everything is synthesized in the browser (`src/audio.ts`): short, soft effects and a three-level generative loop that follows trading activity.
