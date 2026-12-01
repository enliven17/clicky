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
  <svg {...svg(size, p)}>
    <circle cx="12" cy="12" r="11" />
    <path d="M5 15l4-4 3 3 6-6M14 8h4v4" stroke="#170a11" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const BattleIcon = ({ size, ...p }: P) => (
  <svg {...svg(size, p)}>
    <path d="M3 3h5l9 9-2 2-9-9zM21 3h-5l-4 4 2 2 4-4v3h3zM5 15l4 4-2 2-1-1-2 2-2-2 2-2-1-1zM19 15l-4 4 2 2 1-1 2 2 2-2-2-2 1-1z" />
  </svg>
);

export const LeaderboardIcon = ({ size, ...p }: P) => (
  <svg {...svg(size, p)}>
    <circle cx="12" cy="9" r="7" />
    <circle cx="12" cy="9" r="3" fill="#170a11" />
    <path d="M7 15l-3 7 4-1 2 3 2-6M17 15l3 7-4-1-2 3-2-6" />
  </svg>
);

export const ProfileIcon = ({ size, ...p }: P) => (
  <svg {...svg(size, p)}>
    <rect x="2" y="2" width="20" height="20" rx="6" />
    <circle cx="12" cy="10" r="3.5" fill="#170a11" />
    <path d="M6 19c1-3.5 3.5-5 6-5s5 1.5 6 5" fill="#170a11" />
  </svg>
);

export const GearIcon = ({ size = 18, ...p }: P) => (
  <svg {...svg(size, p)}>
    <path d="M12 2l2 2.5 3-.8.8 3 2.7 1.5-1.2 2.8 1.2 2.8-2.7 1.5-.8 3-3-.8L12 22l-2-2.5-3 .8-.8-3-2.7-1.5L4.7 13 3.5 10.2 6.2 8.7l.8-3 3 .8z" />
    <circle cx="12" cy="12" r="3.5" fill="#170a11" />
  </svg>
);

export const MusicIcon = ({ size = 18, ...p }: P) => (
  <svg {...svg(size, p)}>
    <path d="M9 17V5l11-2v12" stroke="currentColor" strokeWidth="2" fill="none" />
    <circle cx="6.5" cy="17.5" r="3" />
    <circle cx="17.5" cy="15.5" r="3" />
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
  <svg {...svg(size, p)}>
    <rect x="2" y="5" width="20" height="16" rx="5" />
    <circle cx="16" cy="13" r="2" fill="#170a11" />
    <path d="M5 5l9-3 2 3z" />
  </svg>
);

export const ChipsIcon = ({ size = 18, ...p }: P) => (
  <svg {...svg(size, p)}>
    <ellipse cx="9" cy="6" rx="7" ry="3" />
    <path d="M2 6v3c0 1.7 3.1 3 7 3s7-1.3 7-3V6c0 1.7-3.1 3-7 3S2 7.7 2 6zM2 11v3c0 1.7 3.1 3 7 3s7-1.3 7-3v-3c0 1.7-3.1 3-7 3s-7-1.3-7-3z" opacity=".85" />
    <ellipse cx="16" cy="15" rx="6" ry="2.6" />
    <path d="M10 15v3c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6v-3c0 1.4-2.7 2.6-6 2.6s-6-1.2-6-2.6z" opacity=".85" />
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
