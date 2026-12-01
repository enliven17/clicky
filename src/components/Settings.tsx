import { useState } from "react";
import "./modal.css";
import { TRACKS, play, setMusicVolume, setSfxVolume, skipTrack, toggleMusic, unlockAudio, useSound } from "../audio";
import { Close, MusicIcon } from "./icons";

const TABS = ["Sound", "Trading", "Notifications"] as const;

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return <button role="switch" aria-checked={on} className={`toggle${on ? " on" : ""}`} onClick={() => (onChange(!on), play("tap"))} />;
}

function Slider({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="set-box slider-box">
      <span className="rose">🔊</span>
      <input
        aria-label={label}
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--v": `${value * 100}%` } as React.CSSProperties}
      />
    </div>
  );
}

export default function Settings({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Sound");
  const sound = useSound();
  const [slip, setSlip] = useState(60);
  const [flags, setFlags] = useState({ doubleTap: false, highLow: false, followers: true, self: true, marketing: true });
  const flag = (k: keyof typeof flags) => (v: boolean) => setFlags((f) => ({ ...f, [k]: v }));
  const track = TRACKS[sound.track];

  return (
    <div className="overlay" onClick={onClose} onPointerDown={unlockAudio}>
      <div className="modal settings" role="dialog" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" onClick={onClose}>
          <Close />
        </button>
        <h2 className="modal-title">Settings</h2>
        <div className="tabs full" role="radiogroup" aria-label="Settings section">
          {TABS.map((t) => (
            <button key={t} role="radio" aria-checked={tab === t} className={`tab${tab === t ? " active" : ""}`} onClick={() => (setTab(t), play("tap"))}>
              {t}
            </button>
          ))}
        </div>

        {tab === "Sound" && (
          <>
            <span className="set-label">♦ Sound Effects</span>
            <Slider label="Sound effects volume" value={sound.sfx} onChange={setSfxVolume} />
            <span className="set-label">
              <MusicIcon size={12} /> Background Music
            </span>
            <Slider label="Music volume" value={sound.music} onChange={setMusicVolume} />
            <div className="set-box player">
              <div className="player-controls">
                <button aria-label="Previous track" onClick={() => skipTrack(-1)}>
                  ⏮
                </button>
                <button className="play-btn" aria-label={sound.playing ? "Pause" : "Play"} onClick={toggleMusic}>
                  {sound.playing ? "❚❚" : "▶"}
                </button>
                <button aria-label="Next track" onClick={() => skipTrack(1)}>
                  ⏭
                </button>
              </div>
              <span className="set-label rose">♪ Now Playing</span>
              <b>{track.title}</b>
              <span className="muted small">{track.artist}</span>
            </div>
          </>
        )}

        {tab === "Trading" && (
          <>
            <span className="set-label">Trading</span>
            <div className="set-box">
              <div className="set-row">
                Slippage tolerance
                <span className="stepper">
                  <button aria-label="Decrease" onClick={() => setSlip((s) => Math.max(0, s - 5))}>
                    −
                  </button>
                  {slip}%
                  <button aria-label="Increase" onClick={() => setSlip((s) => Math.min(100, s + 5))}>
                    +
                  </button>
                </span>
              </div>
              <div className="set-row">
                Double tap to trade
                <Toggle on={flags.doubleTap} onChange={flag("doubleTap")} />
              </div>
            </div>
            <span className="set-label">Chart</span>
            <div className="set-box">
              <div className="set-row">
                Show high/low price area
                <Toggle on={flags.highLow} onChange={flag("highLow")} />
              </div>
            </div>
          </>
        )}

        {tab === "Notifications" && (
          <>
            <span className="set-label">Trading</span>
            <div className="set-box">
              <div className="set-row">
                Followers activity
                <Toggle on={flags.followers} onChange={flag("followers")} />
              </div>
              <div className="set-row">
                Self trading activity
                <Toggle on={flags.self} onChange={flag("self")} />
              </div>
            </div>
            <span className="set-label">What's new</span>
            <div className="set-box">
              <div className="set-row">
                Marketing and product updates
                <Toggle on={flags.marketing} onChange={flag("marketing")} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
