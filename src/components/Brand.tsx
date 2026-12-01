/** clicky brand.
 *  Mark: a 3x3 grid with the centre cell lit, i.e. one tap on the price grid.
 *  Wordmark: "clicky" with a dotless i whose dot is an orange square (one lit cell). */

const CELLS: [number, number][] = [
  [7, 7],
  [13.5, 7],
  [20, 7],
  [7, 13.5],
  [20, 13.5],
  [7, 20],
  [13.5, 20],
  [20, 20],
];

export function ClickyMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#0c0c0e" />
      {CELLS.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="5" height="5" rx="1" fill="#3a3a40" />
      ))}
      <rect x="13.5" y="13.5" width="5" height="5" rx="1" fill="#ff5a1f" />
    </svg>
  );
}

export function ClickyWordmark({ size = 26 }: { size?: number }) {
  return (
    <span className="clicky-wordmark" style={{ fontSize: size }} role="img" aria-label="clicky">
      <span aria-hidden>cl</span>
      <span className="tittle" aria-hidden>
        ı
      </span>
      <span aria-hidden>cky</span>
    </span>
  );
}

export function ClickyLogo({ size = 28 }: { size?: number }) {
  return (
    <span className="clicky-logo">
      <ClickyMark size={size} />
      <ClickyWordmark size={size * 0.95} />
    </span>
  );
}
