import type { Asset, User } from "../data";

export function Avatar({ user, size = 32 }: { user: Pick<User, "name" | "color">; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: user.color, fontSize: size * 0.48 }}>
      {user.name[0].toUpperCase()}
    </span>
  );
}

export function AssetIcon({ asset, size = 24 }: { asset: Asset; size?: number }) {
  return (
    <span
      className="asset-icon"
      style={{ width: size, height: size, background: asset.color, color: "#fff", fontSize: size * 0.55 }}
    >
      {asset.glyph}
    </span>
  );
}
