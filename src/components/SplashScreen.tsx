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
        <div className="skel-stage" aria-hidden>
          <div className="skel-hairlines" />
          <svg className="skel-wave" viewBox="0 0 800 320" preserveAspectRatio="none">
            <rect className="skel-hit-cell" x="488" y="88" width="96" height="72" rx="6" />
            <line className="skel-now-line" x1="360" y1="0" x2="360" y2="320" />
            <path
              className="skel-price-path"
              d="M 0 218 C 60 214, 96 176, 152 184 C 208 192, 240 132, 296 140 C 324 144, 344 128, 360 124"
            />
            <circle className="skel-price-ring" cx="360" cy="124" r="12" />
            <circle className="skel-price-dot" cx="360" cy="124" r="4.5" />
          </svg>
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
          <span className="skel-mark-loader" aria-hidden>
            <i /><i /><i />
            <i /><i className="c" /><i />
            <i /><i /><i />
          </span>
          <span className="label">{status}</span>
        </div>
      </main>
    </div>
  );
}
