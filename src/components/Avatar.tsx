import type { Asset, User } from "../data";

export function Avatar({ user, size = 32 }: { user: Pick<User, "name" | "color">; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: user.color, fontSize: size * 0.48 }}>
      {user.name[0].toUpperCase()}
    </span>
  );
}

/** Token logo from CoinGecko, falling back to a colored initial for tokens without one. */
export function AssetIcon({ asset, size = 24 }: { asset: Pick<Asset, "symbol" | "image" | "color">; size?: number }) {
  return (
    <span className="asset-icon" style={{ width: size, height: size, background: asset.color, color: "#fff", overflow: "hidden" }}>
      {asset.image ? (
        <img src={asset.image} alt="" width={size} height={size} loading="lazy" style={{ objectFit: "cover" }} />
      ) : (
        <span style={{ fontSize: size * 0.46, fontWeight: 700 }}>{asset.symbol.replace(/^\$/, "")[0]?.toUpperCase()}</span>
      )}
    </span>
  );
}
