# One More Tap — brand kit

## Name and line

- **One More Tap** in prose, `one more tap` (lowercase) as the wordmark, **OMT** as the short form.
- Tagline: *Tap the grid. Ride the line.*
- One-liner: *A tap-to-trade price grid. Five-second windows, paid in USDC, built on Arc.*

## Mark and wordmark

| Asset | File |
|---|---|
| Mark (vector) | `brand/mark.svg` (also served as the favicon from `public/brand/mark.svg`) |
| Wordmark on dark | `brand/wordmark-on-dark.png` |
| Wordmark on light / on gold | `brand/wordmark-on-light.png` |
| In code | `src/components/Logo.tsx` (`<Mark />`, `<Wordmark />`, `<Logo />`) |

The mark is a gold robot helmet with a 3 × 5 LED dot visor: the top row full gold, the middle row light gold, the bottom row faded. It is our own drawing.

- Minimum size 20 px. Clear space: half the mark's height on every side.
- On gold backgrounds use the one-color version (`<Mark mono />` with dark ink).
- Do not stretch, rotate, recolor the dots, add glow, or put it on busy photos without a solid chip behind it.

## Color

| Token | Hex | Use |
|---|---|---|
| Night `--bg` | `#0c0d10` | default background |
| Surface `--surface` | `#121318` | cards, inputs |
| Border `--border` | `#252731` | dividers |
| Text `--text` | `#f2efe8` | body text on night |
| Text 2 `--text-2` | `#a9a69d` | secondary |
| **Helmet gold** `--brand` | `#ffb547` | headlines, primary actions, the mark |
| Gold light `--brand-2` | `#ffd08a` | hover, second dot row |
| Gold ink `--brand-ink` | `#1a1206` | text on gold |
| Cream `--cream` | `#efe6d2` | light "day" sections |
| Up / Down | `#3fb950` / `#f85149` | PnL only |

Rhythm: mostly night, one cream section in the middle of a page, one full-gold closing section. Gold is the only accent color.

## Type

| Role | Typeface | Notes |
|---|---|---|
| Headlines, UI | **Space Grotesk** 400–600 | large headlines at weight 400, tracking −3.5% |
| Labels, buttons, numbers | **Space Mono** 400/700 | eyebrows uppercase, tracking +14% |
| Statements, big numbers | **Doto** 800–900 | dot-matrix, like an LED wall; caps only, short phrases |

All three are free Google Fonts.

## Graphic language

- **Scanlines** over photos (thin horizontal lines, multiply).
- **Corner marks**: small gold `+` crosses at frame corners.
- **Gold grid** at low opacity behind type; a perspective floor grid on the closing section.
- **Pixel mosaics** in gold shades for abstract fills.
- **`+` buttons**: a solid gold square with a plus, then an outlined label. The plus turns 90° on hover.
- Floating **bottom navigation dock** on every page.

## Photography

People wear our own robot helmets: a mirror-gold egg-shaped helmet with a vertical slot visor, and a brushed chrome helmet with a horizontal LED-dot band. Night city, stages, LED walls, amber haze. Grade: desaturated, warm highlights, deep blacks.
Files: `public/media/hero.jpg`, `portrait.jpg`, `duo.jpg`, `booth.jpg`.

Never use real artists' helmets, logos, album art or lyrics.

## Social

| Asset | Size | File |
|---|---|---|
| X profile picture | 400 × 400 | `brand/social/x-avatar.png` |
| X header | 1500 × 500 | `brand/social/x-banner.png` |
| LinkedIn banner | 1584 × 396 | `brand/social/linkedin-banner.png` |

Source: `brand/social/source.html`. Open it in a browser and capture each board at 1× to regenerate.
X and LinkedIn crop the bottom-left corner for the profile picture, so the copy starts 420+ px from the left.

## Voice

Short, confident, plain. Numbers before adjectives.

- Do: "Five-second windows.", "Head to head. Three minutes.", "No charts to read, no orders to manage."
- Don't: hype words, emoji, exclamation marks, financial promises.

## Motion

Reveal on scroll (fade + 28 px rise), dot-matrix text that decodes through glyphs, a light beam sweeping pinned frames, count-up numbers, sticky stacking cards, a slow zoom on hero photos, and a scrolling ticker. Everything respects `prefers-reduced-motion`.

## Sound

All sound is synthesized in the browser (`src/audio.ts`): short soft effects and a three-level generative music loop that follows trading activity.
