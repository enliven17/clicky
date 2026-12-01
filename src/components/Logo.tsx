/** Brand mark (helmet with a 3x5 LED matrix) + wordmark. Same drawing as public/brand/mark.svg. */
export function Mark({ size = 28, mono = false }: { size?: number; mono?: boolean }) {
  const shell = mono ? "currentColor" : "#ffb547";
  const ink = "#1a1206";
  const dots = (cy: number, fill: string, opacity: number) => (
    <g fill={fill} opacity={opacity}>
      {[21, 26.5, 32, 37.5, 43].map((cx) => (
        <circle key={cx} cx={cx} cy={cy} r={2} />
      ))}
    </g>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden>
      <rect x="4" y="22" width="6" height="16" rx="2" fill={shell} />
      <rect x="54" y="22" width="6" height="16" rx="2" fill={shell} />
      <path d="M10 26C10 13.85 19.85 6 32 6s22 7.85 22 20v18c0 7.73-6.27 14-14 14H24c-7.73 0-14-6.27-14-14V26Z" fill={shell} />
      <rect x="15" y="20" width="34" height="20" rx="6" fill={ink} />
      {dots(25, "#ffb547", 1)}
      {dots(30, "#ffd08a", 0.7)}
      {dots(35, "#ffb547", 0.4)}
      <rect x="25" y="47" width="14" height="3" rx="1.5" fill={ink} />
    </svg>
  );
}

export function Wordmark({ size = 18 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      one more tap
    </span>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo">
      <Mark size={size} />
      <Wordmark size={size * 0.68} />
    </span>
  );
}
