import { ClickyMark, ClickyWordmark } from "./Brand";

type Props = {
  status: string;
};

export default function SplashScreen({ status }: Props) {
  return (
    <div className="splash" role="status" aria-live="polite">
      <div className="splash-card">
        <div className="splash-brand">
          <ClickyMark size={42} />
          <ClickyWordmark size={36} />
        </div>
        <div className="splash-bar" aria-hidden>
          <span className="splash-fill" />
        </div>
        <p className="label muted" style={{ margin: 0 }}>
          {status}
        </p>
      </div>
    </div>
  );
}
