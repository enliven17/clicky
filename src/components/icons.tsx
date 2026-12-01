import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

const svg = (size = 22, props: P) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "currentColor",
  ...props,
});

export const Logo = ({ size = 28, ...p }: P) => (
  <svg {...svg(size, p)} viewBox="0 0 32 24">
    <rect x="1" y="2" width="30" height="20" rx="8" fill="#fff" />
    <path d="M10 8v8M14 8v8M18 8h4v8h-4z" stroke="#180a11" strokeWidth="2.4" fill="none" strokeLinecap="round" />
  </svg>
);

export const TradeIcon = ({ size, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 17l5-5 4 4 8-8M15 8h5v5" />
  </svg>
);

export const BattleIcon = ({ size, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 4l9 9M4 4h4M4 4v4M20 4l-9 9M20 4h-4M20 4v4M7 14l3 3-3 3-3-3zM17 14l-3 3 3 3 3-3z" />
  </svg>
);

export const LeaderboardIcon = ({ size, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 20V11h5v9M9 20V5h6v15M15 20v-6h5v6M3 20h18" />
  </svg>
);

export const ProfileIcon = ({ size, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </svg>
);

export const GearIcon = ({ size = 18, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);

export const MusicIcon = ({ size = 18, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18V5l11-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </svg>
);

export const Chevron = ({ size = 12, up, ...p }: P & { up?: boolean }) => (
  <svg {...svg(size, p)} style={{ transform: up ? "rotate(180deg)" : undefined }}>
    <path d="M5 9l7 7 7-7z" />
  </svg>
);

export const UserSmall = ({ size = 12, ...p }: P) => (
  <svg {...svg(size, p)}>
    <circle cx="9" cy="8" r="4" />
    <path d="M1 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" />
    <circle cx="17" cy="7" r="3" opacity=".7" />
    <path d="M18 13c3 .3 5 2.4 5 6h-4" opacity=".7" />
  </svg>
);

export const WalletIcon = ({ size = 18, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="6" width="18" height="14" rx="3" />
    <path d="M16 13h2M3 10h18" />
  </svg>
);

export const ChipsIcon = ({ size = 18, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="12" cy="6" rx="8" ry="3" />
    <path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
  </svg>
);

export const Close = ({ size = 22, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="M5 5l14 14M19 5L5 19" />
  </svg>
);

export const Plus = ({ size = 18, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const Pin = ({ size = 16, ...p }: P) => (
  <svg {...svg(size, p)}>
    <path d="M14 2l8 8-3 1-4 4 1 5-2 2-4-5-6 6-1-1 6-6-5-4 2-2 5 1 4-4z" />
  </svg>
);

export const Clock = ({ size = 13, ...p }: P) => (
  <svg {...svg(size, p)}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" stroke="#2a1220" strokeWidth="2.4" fill="none" strokeLinecap="round" />
  </svg>
);

export const Calendar = ({ size = 13, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="2.2">
    <rect x="3" y="5" width="18" height="16" rx="3" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);

export const Shuffle = ({ size = 16, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h3l11 12h4M3 18h3l3-3.3M14 9.3L17 6h4M18 3l3 3-3 3M18 15l3 3-3 3" />
  </svg>
);

export const Copy = ({ size = 14, ...p }: P) => (
  <svg {...svg(size, p)}>
    <rect x="8" y="8" width="13" height="13" rx="3" />
    <path d="M5 16H4a2 2 0 01-2-2V4a2 2 0 012-2h10a2 2 0 012 2v1" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);

export const Eye = ({ size = 16, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const Pencil = ({ size = 14, ...p }: P) => (
  <svg {...svg(size, p)}>
    <path d="M16 3l5 5L9 20H4v-5z" />
  </svg>
);

export const Share = ({ size = 14, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 002 2h10a2 2 0 002-2v-5" />
  </svg>
);

export const Help = ({ size = 16, ...p }: P) => (
  <svg {...svg(size, p)}>
    <circle cx="12" cy="12" r="10" />
    <path d="M9.5 9a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5M12 17h.01" stroke="#26111b" strokeWidth="2.2" fill="none" strokeLinecap="round" />
  </svg>
);

export const ScanIcon = ({ size = 20, ...p }: P) => (
  <svg {...svg(size, p)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M3 8V5a2 2 0 012-2h3M16 3h3a2 2 0 012 2v3M21 16v3a2 2 0 01-2 2h-3M8 21H5a2 2 0 01-2-2v-3M8 9h3v3H8zM13 13h3v3h-3z" />
  </svg>
);

export const BankIcon = ({ size = 20, ...p }: P) => (
  <svg {...svg(size, p)}>
    <path d="M12 2l10 5v2H2V7zM4 11h3v7H4zM10.5 11h3v7h-3zM17 11h3v7h-3zM2 20h20v2H2z" />
  </svg>
);

export const Medal = ({ rank, size = 20 }: { rank: number; size?: number }) => {
  const c = ["#f5b544", "#c9c3d6", "#e8875a"][rank - 1];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d="M8 13l-2 9 6-3 6 3-2-9z" fill={c} opacity=".8" />
      <circle cx="12" cy="9" r="7" fill={c} />
      <text x="12" y="12.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="#2c1520">
        {rank}
      </text>
    </svg>
  );
};
