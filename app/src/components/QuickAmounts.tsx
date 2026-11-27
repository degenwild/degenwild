import { MAX_STAKE_LAMPORTS, MIN_STAKE_LAMPORTS } from '../config';
import { fmtSol, parseSol } from '../format';

/** One-click stakes used by coinflip and jackpot. */
export const PRESETS = ['0.05', '0.1', '0.5', '1', '5'];
const STEP = 100_000_000n; // +0.1 SOL

const toInput = (l: bigint) => fmtSol(l, 9).replace(/\.?0+$/, '');

/** "-0.1", preset stakes, "+0.1". The +/- buttons nudge whatever is typed, kept between the min and max stake. */
export function QuickAmounts({
  value,
  onChange,
  disabled,
  min = MIN_STAKE_LAMPORTS,
  max = MAX_STAKE_LAMPORTS,
  presets = PRESETS,
  step = STEP,
}: { value: string; onChange: (v: string) => void; disabled?: boolean; min?: bigint; max?: bigint; presets?: string[]; step?: bigint }) {
  const cur = parseSol(value);
  const bumped = (cur ?? 0n) + step;
  const lowered = (cur ?? 0n) - step;
  const s = toInput(step);
  return (
    <div className="quick-amounts">
      <button type="button" className="step" onClick={() => onChange(toInput(lowered < min ? min : lowered))} disabled={disabled || cur === null || cur <= min} aria-label={`Remove ${s} SOL`} title={`Remove ${s} SOL`}>
        −{s}
      </button>
      {presets.map((a) => (
        <button key={a} type="button" className={cur !== null && cur === parseSol(a) ? 'on' : ''} onClick={() => onChange(a)} disabled={disabled}>
          {a}
        </button>
      ))}
      <button type="button" className="step" onClick={() => onChange(toInput(bumped > max ? max : bumped))} disabled={disabled || (cur ?? 0n) >= max} aria-label={`Add ${s} SOL`} title={`Add ${s} SOL`}>
        +{s}
      </button>
    </div>
  );
}
