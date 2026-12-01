import type { Asset, User } from "../data";

// Muted flat palette: shell / visor-light pairs.
const SHELLS = ["#d4d4d8", "#a1a1aa", "#52525b", "#c8b38a", "#8b95a7", "#b4a7c4"];
const LIGHTS = ["#f5a524", "#ededef", "#7dd3c0", "#e8a0a0", "#9fb4ff"];

function hash(s: string) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Flat robot-head avatar, deterministic per handle. */
export function Avatar({ user, size = 32 }: { user: Pick<User, "handle">; size?: number }) {
  const h = hash(user.handle);
  const shell = SHELLS[h % SHELLS.length];
  const light = LIGHTS[(h >>> 4) % LIGHTS.length];
  const visor = (h >>> 8) % 4;
  const head = (h >>> 12) % 3;
  const antenna = ((h >>> 14) & 1) === 1;
  const dark = "#18181b";

  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 40 40" role="img" aria-label={`@${user.handle}`}>
      <rect width="40" height="40" fill="#1e1e22" />
      {antenna && (
        <>
          <rect x="19.25" y="5" width="1.5" height="5" fill={shell} />
          <circle cx="20" cy="5" r="1.8" fill={light} />
        </>
      )}
      {head === 0 && <rect x="9" y="10" width="22" height="22" rx="11" fill={shell} />}
      {head === 1 && <rect x="9" y="10" width="22" height="22" rx="6" fill={shell} />}
      {head === 2 && <path d="M9 22a11 12 0 0 1 22 0v8a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2z" fill={shell} />}
      {/* visor */}
      {visor === 0 && <rect x="12" y="18" width="16" height="6" rx="3" fill={dark} />}
      {visor === 0 && <rect x="14" y="20.25" width="12" height="1.5" rx="0.75" fill={light} />}
      {visor === 1 && <rect x="12" y="17" width="16" height="8" rx="2" fill={dark} />}
      {visor === 1 && [0, 1, 2, 3, 4].map((i) => <rect key={i} x={13.6 + i * 2.8} y="19" width="1.6" height="4" fill={light} opacity={0.5 + (i % 2) * 0.5} />)}
      {visor === 2 && <rect x="12" y="17" width="16" height="8" rx="4" fill={dark} />}
      {visor === 2 && (
        <>
          <circle cx="16.5" cy="21" r="1.8" fill={light} />
          <circle cx="23.5" cy="21" r="1.8" fill={light} />
        </>
      )}
      {visor === 3 && <rect x="18.5" y="15" width="3" height="13" rx="1.5" fill={dark} />}
      {visor === 3 && <rect x="19.5" y="17" width="1" height="9" fill={light} />}
      {/* ear discs differ per shape so heads read as distinct silhouettes */}
      {head !== 2 && (
        <>
          <rect x="7" y="19" width="2.5" height="5" rx="1" fill={dark} />
          <rect x="30.5" y="19" width="2.5" height="5" rx="1" fill={dark} />
        </>
      )}
    </svg>
  );
}

export function AssetIcon({ asset, size = 24 }: { asset: Asset; size?: number }) {
  return (
    <span
      className="asset-icon"
      style={{ width: size, height: size, background: "#1e1e22", color: "#ededef", fontSize: size * 0.5, border: "1px solid #303036" }}
    >
      {asset.glyph}
    </span>
  );
}
