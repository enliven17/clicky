/** arclaw brand.
 *  Wordmark: "ar" in ink, the shared "c" half ink / half red, "law" in red, so it reads
 *  as one word while "arc" and "claw" stay visible.
 *  Mark: two claw-swipe arcs (red outer, white inner) on an ink tile. Same drawing as public/arclaw-mark.svg. */

export function ArclawMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#111111" />
      <path d="M8.5 24C10 15 16 9.5 24 8" fill="none" stroke="#f03a17" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M14 25.5C15.2 19.8 18.8 16.2 24.5 15" fill="none" stroke="#ffffff" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}

export function ArclawWordmark({ size = 26 }: { size?: number }) {
  return (
    <span className="arclaw-wordmark" style={{ fontSize: size }} aria-label="arclaw">
      <span className="ar" aria-hidden>
        ar
      </span>
      <span className="c" aria-hidden>
        c
      </span>
      <span className="law" aria-hidden>
        law
      </span>
    </span>
  );
}

export function ArclawLogo({ size = 28 }: { size?: number }) {
  return (
    <span className="arclaw-logo">
      <ArclawMark size={size} />
      <ArclawWordmark size={size * 0.95} />
    </span>
  );
}
