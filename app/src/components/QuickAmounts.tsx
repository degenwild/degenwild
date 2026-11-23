import { MAX_STAKE_LAMPORTS } from '../config';
import { fmtSol, parseSol } from '../format';

/** One-click stakes used by coinflip and jackpot. */
export const PRESETS = ['0.1', '0.25', '0.5', '1', '2', '5'];
const STEP = 100_000_000n; // +0.1 SOL

const toInput = (l: bigint) => fmtSol(l, 9).replace(/\.?0+$/, '');

/** Preset stake buttons plus "+0.1", which bumps whatever is typed (capped at the max stake). */
export function QuickAmounts({ value, onChange, disabled, max = MAX_STAKE_LAMPORTS }: { value: string; onChange: (v: string) => void; disabled?: boolean; max?: bigint }) {
  const cur = parseSol(value);
  const bumped = (cur ?? 0n) + STEP;
  return (
    <div className="quick-amounts">
      {PRESETS.map((a) => (
        <button key={a} type="button" className={cur !== null && cur === parseSol(a) ? 'on' : ''} onClick={() => onChange(a)} disabled={disabled}>
          {a}
        </button>
      ))}
      <button type="button" className="plus" onClick={() => onChange(toInput(bumped > max ? max : bumped))} disabled={disabled || (cur ?? 0n) >= max} aria-label="Add 0.1 SOL" title="Add 0.1 SOL">
        +0.1
      </button>
    </div>
  );
}
