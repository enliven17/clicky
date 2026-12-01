import type { ReactNode } from "react";

/** Section header: title plus a mono rule line "// section ────────". */
export function AsciiHead({ title, tag, children }: { title: string; tag: string; children?: ReactNode }) {
  return (
    <header className="ascii-head">
      <div className="ascii-head-row">
        <div>
          <div className="ascii-rule">// {tag}</div>
          <h1>{title}</h1>
        </div>
        {children}
      </div>
      <div className="ascii-rule" aria-hidden>
        {"─".repeat(160)}
      </div>
    </header>
  );
}

// Original small robot used for empty states.
export const ROBOT = String.raw`  .-------.
 |  [===]  |
 |   ___   |
  '-------'
    |   |`;

export function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="empty">
      <pre className="ascii-art" aria-hidden>
        {ROBOT}
      </pre>
      <b>{title}</b>
      <span className="muted small">{hint}</span>
    </div>
  );
}
