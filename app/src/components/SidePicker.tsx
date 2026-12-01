import { useEffect, useRef, useState } from 'react';
import { Coin, Coin3D } from './Coin';

const TOSS_MS = 1400;

/**
 * Create-coinflip side picker: a big 3D coin that idles until you pick a side, then tosses and lands on it
 * (same coin and toss as the battle pop-up), with Heads / Tails buttons underneath.
 */
export function SidePicker({ side, onPick }: { side: 0 | 1 | null; onPick: (s: 0 | 1) => void }) {
  const [picked, setPicked] = useState(false);
  const [angle, setAngle] = useState(0);
  const [tossing, setTossing] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const pick = (s: 0 | 1) => {
    onPick(s);
    setPicked(true);
    // Turn the transition on first (and drop the idle spin), then set the target a frame later so the
    // flip always animates: a few full turns forward, ending on the chosen face (heads 0°, tails 180°).
    setTossing(true);
    window.clearTimeout(timer.current);
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      raf.current = requestAnimationFrame(() => {
        setAngle((a) => Math.ceil((a + 1) / 360) * 360 + 360 * 3 + (s === 1 ? 180 : 0));
        timer.current = window.setTimeout(() => setTossing(false), TOSS_MS);
      });
    });
  };

  return (
    <div className="side-picker">
      <div className="side-picker-stage">
        <Coin3D angle={angle} durationMs={tossing ? TOSS_MS : undefined} idle={!picked} tossing={tossing} />
      </div>
      <div className="side-choices" role="group" aria-label="Choose coin side">
        {([0, 1] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={`side-choice ${side === s ? 'selected' : ''}`}
            aria-pressed={side === s}
            onClick={() => pick(s)}
          >
            <span className="coin-mini" aria-hidden="true">
              <Coin side={s} />
            </span>
            {s === 0 ? 'Heads' : 'Tails'}
          </button>
        ))}
      </div>
    </div>
  );
}
