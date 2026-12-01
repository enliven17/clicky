import { ClickyMark, ClickyWordmark } from "./Brand";

const LIT_CELLS = new Set([6, 11, 14, 19, 27, 30, 35, 42]);

export default function SplashScreen({ status }: { status: string }) {
  return (
    <div className="app-skel" role="status" aria-live="polite" aria-label={status}>
      <aside className="app-skel-sidebar" aria-hidden>
        <div className="app-skel-logo">
          <ClickyMark size={30} />
          <ClickyWordmark size={26} />
        </div>
        <div className="app-skel-nav">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`app-skel-tile${i === 0 ? " active" : ""}`}>
              <span className={`skel${i === 0 ? " on-red" : ""}`} style={{ width: 22, height: 22 }} />
              <span className={`skel${i === 0 ? " on-red" : ""}`} style={{ width: i === 2 ? 78 : 54, height: 10 }} />
            </div>
          ))}
        </div>
        <div className="app-skel-foot">
          <span className="skel" style={{ width: 18, height: 18 }} />
          <span className="skel" style={{ width: 18, height: 18 }} />
        </div>
      </aside>

      <main className="app-skel-main">
        <div className="app-skel-grid" aria-hidden>
          {Array.from({ length: 48 }, (_, i) => (
            <span key={i} className={LIT_CELLS.has(i) ? "lit" : undefined} />
          ))}
        </div>

        <div className="app-skel-tl" aria-hidden>
          <span className="skel" style={{ width: 22, height: 22, borderRadius: 4, flexShrink: 0 }} />
          <span className="skel" style={{ width: 42, height: 12 }} />
          <span className="skel" style={{ width: 58, height: 12 }} />
        </div>

        <div className="app-skel-tr" aria-hidden>
          <div className="app-skel-stats">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="skel" style={{ height: 11 }} />
            ))}
          </div>
          <div className="app-skel-wallet">
            <span className="skel on-red skel-sub" style={{ width: 92, height: 11 }} />
            <span className="skel on-red" style={{ width: 88, height: 26 }} />
            <span className="skel on-red skel-sub" style={{ width: 110, height: 11 }} />
          </div>
        </div>

        <div className="app-skel-bl" aria-hidden>
          <span className="skel" style={{ width: 44, height: 18, borderRadius: 4 }} />
          <span className="skel" style={{ width: 48, height: 12 }} />
        </div>

        <div className="app-skel-br" aria-hidden>
          <span className="skel" style={{ width: 46, height: 14 }} />
        </div>

        <div className="app-skel-status">
          <span className="app-skel-dot" aria-hidden />
          <span className="label muted">{status}</span>
        </div>
      </main>
    </div>
  );
}
