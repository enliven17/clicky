# One More Tap — brand kit

## Name

**One More Tap**. Written in lowercase as a wordmark (`one more tap`) and in title case in prose. Short form: **OMT**.

Tagline: *Tap the grid. Ride the line.*

## Logo

- File: `public/brand/logo-mark.png` (flat robot head, amber shell, three rows of LED dots).
- Always next to the lowercase wordmark set in JetBrains Mono 600, or alone as an app icon / favicon.
- Minimum size 20 px. Clear space around it equal to half its height.
- Do not recolor, add effects or gradients, rotate, or place it on busy backgrounds.

## Color

The interface is neutral. Color carries meaning, it is not decoration.

| Token | Hex | Use |
|---|---|---|
| `--bg` | `#0a0a0b` | page background |
| `--surface` | `#111113` | cards, inputs |
| `--surface-2` | `#17171a` | hover, active nav |
| `--border` | `#232327` | dividers, card borders |
| `--text` | `#ededef` | primary text, primary buttons |
| `--text-2` | `#a1a1aa` | secondary text |
| `--text-3` | `#64646c` | labels, ascii rules |
| `--brand` | `#f5a524` | the logo; at most one highlight per screen (e.g. a countdown) |
| `--up` | `#3fb950` | gains, wins, live |
| `--down` | `#f85149` | losses, errors |

No gradients, glows or neon.

## Type

- **Inter** for UI text: 400 / 500 / 600.
- **JetBrains Mono** for every number (prices, PnL, balances, multipliers), handles, timestamps and ascii details.
- Page titles: Inter 600, 24 px. Section labels: mono 12 px in `--text-3`.

## ASCII details

Small, quiet, monochrome. Used for structure, never as decoration.

- Section labels: `// wallet`, `// rankings / week`
- Rules under page titles: `────────`
- Empty states: the small robot

```
  .-------.
 |  [===]  |
 |   ___   |
  '-------'
    |   |
```

## Avatars

Flat SVG robot heads generated from the user's handle (`src/components/Avatar.tsx`): one of three head shapes, four visor types, a muted shell color and a single light color. No photos, no gradients.

## Voice

Short, direct, plain. Numbers before adjectives.

- Do: "Starts in 23:13:57", "No trades yet. Tap a cell on the grid to place your first one."
- Don't: hype, emoji, exclamation marks, quoting or paraphrasing song lyrics.

## Sound

All audio is synthesized in the browser (`src/audio.ts`). Effects are short and soft; music is a three-level generative loop that follows trading activity.
