import type { Asset, User } from "../data";

export function Avatar({ user, size = 32 }: { user: Pick<User, "name" | "color">; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: user.color, fontSize: size * 0.48 }}>
      {user.name[0].toUpperCase()}
    </span>
  );
}

function TokenSvg({ id, size }: { id: Asset["id"]; size: number }) {
  const s = Math.round(size * 0.62);
  if (id === "ETH") {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M12 2L5.5 12.2L12 16L18.5 12.2L12 2Z" fill="currentColor" fillOpacity="0.95" />
        <path d="M12 17.5L5.5 13.7L12 22L18.5 13.7L12 17.5Z" fill="currentColor" fillOpacity="0.72" />
      </svg>
    );
  }
  if (id === "SOL") {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M5.2 7.4C5.4 7.15 5.7 7 6 7H20.3C20.75 7 21 7.52 20.68 7.85L18.8 9.8C18.6 10.02 18.3 10.15 18 10.15H3.7C3.25 10.15 3 9.63 3.32 9.3L5.2 7.4Z" fill="currentColor" />
        <path d="M5.2 17.15C5.4 16.93 5.7 16.8 6 16.8H20.3C20.75 16.8 21 17.32 20.68 17.65L18.8 19.6C18.6 19.82 18.3 19.95 18 19.95H3.7C3.25 19.95 3 19.43 3.32 19.1L5.2 17.15Z" fill="currentColor" />
        <path d="M18.8 12.28C18.6 12.05 18.3 11.92 18 11.92H3.7C3.25 11.92 3 12.44 3.32 12.77L5.2 14.72C5.4 14.95 5.7 15.08 6 15.08H20.3C20.75 15.08 21 14.56 20.68 14.23L18.8 12.28Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M15.8 10.7C16.5 10.2 17 9.4 17 8.4C17 6.8 15.7 5.8 13.7 5.6V3.5H12.1V5.5H10.7V3.5H9.1V5.5H6.5V7.1H7.9C8.3 7.1 8.5 7.3 8.5 7.7V16.2C8.5 16.6 8.3 16.8 7.9 16.8H6.5V18.4H9.1V20.5H10.7V18.5H12.1V20.5H13.7V18.4C16.1 18.2 17.6 17 17.6 14.9C17.6 13.2 16.8 12 15.8 10.7ZM10.7 7.3H13C14.1 7.3 14.8 7.8 14.8 8.8C14.8 9.8 14.1 10.3 13 10.3H10.7V7.3ZM13.3 16.6H10.7V12.1H13.3C14.6 12.1 15.4 12.8 15.4 14.3C15.4 15.9 14.6 16.6 13.3 16.6Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function AssetIcon({ asset, size = 24 }: { asset: Asset; size?: number }) {
  return (
    <span
      className="asset-icon"
      style={{ width: size, height: size, background: asset.color, color: "#fff" }}
    >
      <TokenSvg id={asset.id} size={size} />
    </span>
  );
}
