import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SiteDock } from "../components/Dock";
import { Logo, Mark } from "../components/Logo";
import { CountUp, Mosaic, Scramble, useReveal, useScrollProgress } from "./fx";
import "./landing.css";

const STATEMENTS = ["CHARTS ARE\nSLOW", "ORDER BOOKS\nARE NOISE", "YOUR HUNCH\nEXPIRES"];

const TICKER = ["5-second windows", "Settled in USDC", "Built on Arc", "Up to 99x per cell", "Head-to-head battles", "No order books", "One tap per trade"];

const STEPS = [
  {
    key: "tap",
    title: "Tap",
    lead: "Pick a price band and a five-second window. One tap places the trade at the multiplier you see.",
    points: [
      ["Live quotes", "Every cell is priced from distance and time to the window."],
      ["Stack it", "Tap the same cell again to add to your stake."],
    ],
  },
  {
    key: "watch",
    title: "Watch",
    lead: "The line moves. If it touches your band inside the window, you win. That is the whole rulebook.",
    points: [
      ["No liquidation", "Your risk is the stake. Nothing more."],
      ["Every touch counts", "Even a crossing between two ticks is a hit."],
    ],
  },
  {
    key: "cash",
    title: "Cash out",
    lead: "Wins land in your balance the moment the band is touched, in USDC, with settlement recorded on Arc.",
    points: [
      ["Instant credit", "No claim step, no waiting room."],
      ["Withdraw anytime", "Your balance is yours, on-chain."],
    ],
  },
];

function Statements({ scroller }: { scroller: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLElement>(null);
  const p = useScrollProgress(scroller, ref);
  const i = Math.min(STATEMENTS.length - 1, Math.floor(p * STATEMENTS.length * 0.999));
  return (
    <section ref={ref} className="statements" aria-label="Why">
      <div className="statements-pin">
        <div className="frame">
          <span className="corner tl" />
          <span className="corner tr" />
          <span className="corner bl" />
          <span className="corner br" />
          <div className="beam" style={{ transform: `translateY(${(p * STATEMENTS.length * 100) % 100 - 50}%)` }} />
          <p className="statement dotfont">
            <Scramble text={STATEMENTS[i]} />
          </p>
        </div>
        <div className="statements-count mono">
          {String(i + 1).padStart(2, "0")} / {String(STATEMENTS.length).padStart(2, "0")}
        </div>
      </div>
    </section>
  );
}

function Meet({ scroller }: { scroller: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLElement>(null);
  const p = useScrollProgress(scroller, ref);
  const letters = "MEET THE HOUSE".split("");
  return (
    <section ref={ref} className="meet">
      <div className="meet-pin">
        <img className="meet-photo" src="/media/portrait.jpg" alt="A trader in a gold robot helmet" style={{ transform: `scale(${1.08 - p * 0.08})` }} />
        <div className="meet-tiles" aria-hidden>
          {Array.from({ length: 21 }, (_, k) => (
            <span key={k} />
          ))}
        </div>
        <h2 className="meet-letters" aria-label="Meet the house">
          {letters.map((ch, k) => (
            <span key={k} className="dotfont" style={{ opacity: p * letters.length * 1.6 > k ? 1 : 0 }}>
              {ch}
            </span>
          ))}
        </h2>
        <div className="meet-card">
          <Mark size={22} mono />
          <p>
            Hi.
            <br />I price every cell.
            <br />I pay every touch.
          </p>
        </div>
        <p className="meet-side">
          Always quoting.
          <br />
          Always paying.
          <br />
          Never sleeping.
        </p>
      </div>
    </section>
  );
}

export default function Landing() {
  const scroller = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);
  useReveal(scroller);

  return (
    <div className="landing" ref={scroller}>
      {/* hero */}
      <header className="hero">
        <img className="hero-img" src="/media/hero.jpg" alt="" />
        <div className="scanlines" aria-hidden />
        <div className="hero-copy">
          <h1 data-reveal>
            Tap the grid.
            <br />
            Ride the line.
          </h1>
          <div className="hero-side" data-reveal>
            <p>
              One More Tap turns price action into a grid of five-second bets. Pick a cell, tap once, and get paid the moment the line touches it.
              No charts to read, no orders to manage.
            </p>
            <Link to="/trade" className="plus-btn">
              <span className="plus-sq" aria-hidden>
                +
              </span>
              <span className="plus-label">Start tapping</span>
            </Link>
          </div>
        </div>
      </header>

      {/* ticker */}
      <div className="ticker" aria-hidden>
        <div className="ticker-track mono">
          {[...TICKER, ...TICKER].map((t, k) => (
            <span key={k}>
              {t} <i>✦</i>
            </span>
          ))}
        </div>
      </div>

      {/* intro */}
      <section className="intro" data-reveal>
        <h2>
          The fastest way
          <br />
          to trade a hunch.
        </h2>
        <p className="muted">Built for fast hands and cold heads. Every trade is one tap, one window and one clear outcome.</p>
        <form
          className="signup"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^\S+@\S+\.\S+$/.test(email)) setJoined(true);
          }}
        >
          <input type="email" required placeholder="Enter your e-mail" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="E-mail" />
          <button className="mono" type="submit">
            {joined ? "You're on the list" : "Join the list"}
          </button>
        </form>
      </section>

      <Statements scroller={scroller} />

      <section className="solution" data-reveal>
        <span className="eyebrow mono">The answer</span>
        <h2 className="dotfont solution-title">ONE TAP</h2>
        <p className="solution-sub mono">ONE WINDOW. ONE PRICE BAND. ONE PAYOUT.</p>
      </section>

      <Meet scroller={scroller} />

      {/* numbers */}
      <section className="numbers" id="numbers">
        <div className="numbers-head" data-reveal>
          <span className="eyebrow mono">By the numbers</span>
          <h2>Small windows. Big multipliers.</h2>
        </div>
        <div className="bento">
          <div className="tile tile-dark" data-reveal>
            <span className="tile-label">Window length</span>
            <b className="dotfont tile-num">
              <CountUp to={5} suffix="s" />
            </b>
          </div>
          <div className="tile tile-brand" data-reveal>
            <Mosaic cols={14} rows={8} palette={["#ffb547", "#ffc56c", "#ffd08a", "#f0a33a", "#1a1206"]} />
            <span className="tile-label">Max multiplier per cell</span>
            <b className="dotfont tile-num">
              <CountUp to={99} suffix="x" />
            </b>
          </div>
          <div className="tile tile-dark tall" data-reveal>
            <span className="tile-label">Markets always open</span>
            <b className="dotfont tile-num">24/7</b>
            <div className="rings" aria-hidden>
              <i />
              <i />
              <i />
            </div>
          </div>
          <div className="tile tile-light" data-reveal>
            <span className="tile-label">Taps to place a trade</span>
            <b className="dotfont tile-num">
              <CountUp to={1} />
            </b>
          </div>
          <div className="tile tile-light" data-reveal>
            <span className="tile-label">Settlement currency</span>
            <b className="dotfont tile-num">USDC</b>
          </div>
        </div>
      </section>

      {/* how it works: stacked sticky cards */}
      <section className="how" id="how">
        <div className="how-head" data-reveal>
          <span className="eyebrow mono">How it works</span>
          <h2>Three steps. No manual.</h2>
        </div>
        <div className="stack">
          {STEPS.map((s, k) => (
            <article key={s.key} className={`stack-card tone-${k}`} style={{ top: 72 + k * 28, zIndex: k + 1 }}>
              <div className="stack-copy">
                <span className="stack-no dotfont">0{k + 1}</span>
                <h3>{s.title}</h3>
                <p className="stack-lead">{s.lead}</p>
                <dl>
                  {s.points.map(([t, d]) => (
                    <div key={t}>
                      <dt className="mono">{t}</dt>
                      <dd>{d}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="stack-art">
                <Mosaic
                  cols={16}
                  rows={12}
                  palette={
                    k === 1
                      ? ["#efe6d2", "#e4d8bf", "#d4c19a", "#b8955a", "#1a1206"]
                      : k === 2
                        ? ["#ffb547", "#ffc56c", "#f0a33a", "#c97f1f", "#1a1206"]
                        : ["#1a1206", "#3a2610", "#6b4518", "#a86a1e", "#ffb547"]
                  }
                />
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* battles */}
      <section className="battles-band" id="battles">
        <img src="/media/duo.jpg" alt="Two traders in robot helmets standing back to back" />
        <div className="scanlines" aria-hidden />
        <div className="battles-copy" data-reveal>
          <span className="eyebrow mono">Battles</span>
          <h2>
            Head to head.
            <br />
            Three minutes.
          </h2>
          <p>Same chart, same clock, same stake. Highest PnL when the timer hits zero takes the pot.</p>
          <Link to="/battles" className="plus-btn">
            <span className="plus-sq" aria-hidden>
              +
            </span>
            <span className="plus-label">See battles</span>
          </Link>
        </div>
      </section>

      {/* platform */}
      <section className="platform">
        <div className="platform-lines" aria-hidden />
        <div className="platform-copy" data-reveal>
          <span className="eyebrow mono">The grid</span>
          <h2>The chart is the game board.</h2>
          <p className="muted">Live price on the left, the future on the right. Every square is a trade you can place right now.</p>
          <Link to="/trade" className="plus-btn">
            <span className="plus-sq" aria-hidden>
              +
            </span>
            <span className="plus-label">Open the grid</span>
          </Link>
        </div>
        <img className="platform-img" src="/media/booth.jpg" alt="A performer in a chrome robot helmet in front of an LED wall" data-reveal />
      </section>

      {/* arc */}
      <section className="arc" id="arc">
        <div className="arc-head" data-reveal>
          <span className="eyebrow mono">Infrastructure</span>
          <h2>Settled on Arc, in USDC.</h2>
        </div>
        <div className="arc-grid">
          {[
            ["Dollar-denominated", "Stakes, fees and payouts are all in USDC. No volatile gas token to manage."],
            ["Escrow on-chain", "Player balances and the house bankroll live in an audited vault contract."],
            ["Signed quotes", "Every multiplier you tap is a signed quote, so the price you saw is the price you get."],
          ].map(([t, d]) => (
            <div key={t} className="arc-card" data-reveal>
              <span className="arc-plus mono">+</span>
              <h3>{t}</h3>
              <p className="muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* final cta */}
      <section className="final">
        <div className="final-grid" aria-hidden />
        <div className="final-copy">
          <Mark size={56} />
          <h2 className="dotfont final-title">
            ONE MORE
            <br />
            TAP
          </h2>
          <div className="final-actions">
            <Link to="/trade" className="plus-btn on-brand">
              <span className="plus-sq" aria-hidden>
                +
              </span>
              <span className="plus-label">Launch app</span>
            </Link>
            <Link to="/leaderboard" className="plus-btn on-brand">
              <span className="plus-sq" aria-hidden>
                →
              </span>
              <span className="plus-label">Leaderboard</span>
            </Link>
          </div>
        </div>
        <footer className="footer">
          <Logo size={22} />
          <span>Play responsibly. Testnet only.</span>
          <span className="mono">© {new Date().getFullYear()}</span>
        </footer>
      </section>

      <SiteDock />
    </div>
  );
}
