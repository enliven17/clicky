import { ClickyMark, ClickyWordmark } from "./Brand";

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
              <span className={`skel${i === 0 ? " on-red" : ""}`} style={{ width: 20, height: 20 }} />
              <span className={`skel${i === 0 ? " on-red" : ""}`} style={{ width: i === 2 ? 72 : 48, height: 9 }} />
            </div>
          ))}
        </div>
        <div className="app-skel-foot">
          <span className="skel" style={{ width: 16, height: 16 }} />
          <span className="skel" style={{ width: 16, height: 16 }} />
        </div>
      </aside>

      <main className="app-skel-main">
        <div className="skel-hairlines" aria-hidden />

        <div className="app-skel-tl" aria-hidden>
          <span className="skel" style={{ width: 22, height: 22, borderRadius: 4, flexShrink: 0 }} />
          <span className="skel" style={{ width: 38, height: 11 }} />
          <span className="skel" style={{ width: 54, height: 11 }} />
        </div>

        <div className="app-skel-tr" aria-hidden>
          <div className="app-skel-stats">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="skel" style={{ height: 10 }} />
            ))}
          </div>
          <div className="app-skel-wallet">
            <span className="skel on-red skel-sub" style={{ width: 84, height: 10 }} />
            <span className="skel on-red" style={{ width: 86, height: 24 }} />
            <span className="skel on-red skel-sub" style={{ width: 96, height: 10 }} />
          </div>
        </div>

        <div className="app-skel-bl" aria-hidden>
          <span className="skel" style={{ width: 40, height: 16, borderRadius: 4 }} />
          <span className="skel" style={{ width: 44, height: 11 }} />
        </div>

        <div className="app-skel-br" aria-hidden>
          <span className="skel" style={{ width: 42, height: 12 }} />
        </div>

        <div className="app-skel-center">
          <div className="app-skel-track" aria-hidden>
            <span className="app-skel-bar" />
          </div>
          <span className="label muted">{status}</span>
        </div>
      </main>
    </div>
  );
}
