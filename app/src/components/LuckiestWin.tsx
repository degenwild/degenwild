import { type Address } from '@solana/kit';
import { useMemo, useState } from 'react';
import { HOUSE_NAME, HOUSE_WALLET } from '../config';
import { luckiestWin, useFullHistory } from '../fullHistory';
import { fmtSol, short, timeAgo, type Names } from '../format';
import { Avatar } from './Avatar';
import { JackpotReplay } from './JackpotReplay';

const WEEK = 7 * 86_400;

/** Sidebar highlight: this week's jackpot won with the smallest chance (under 50%). Click to replay that round. Hidden until there is one. */
export function LuckiestWin({ names, me }: { names: Names; me?: Address }) {
  const { data } = useFullHistory({ delayMs: 4000 });
  const win = useMemo(() => luckiestWin(data, Date.now() / 1000 - WEEK), [data]);
  const [replay, setReplay] = useState(false);
  if (!win || win.chance >= 50) return null; // a 50%+ win isn't lucky: show nothing rather than a dull card
  const nameOf = (a: Address) => (a === HOUSE_WALLET ? HOUSE_NAME : names.get(a) ?? short(a));
  const name = nameOf(win.winner);
  const chance = win.chance < 1 ? win.chance.toFixed(2) : win.chance.toFixed(1);
  return (
    <>
    <button className="lw-card" onClick={() => setReplay(true)} title={`Staked ${fmtSol(win.stake, 2)} SOL of a ${fmtSol(win.total, 2)} SOL pot. Click to watch the replay.`}>
      <span className="lw-head">
        <span className="lw-label">Luckiest win</span>
        <span className="lw-period">
          <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M8 4.5V8l2.4 1.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          Last 7 days
        </span>
      </span>
      <span className="lw-who">
        <Avatar address={win.winner} size={26} tint="#4a1519" ring="#ffd166" />
        <span className="lw-name">{name}</span>
      </span>
      <span className="lw-chance">
        {chance}
        <small>% chance</small>
      </span>
      <span className="lw-meta">
        won <b>◎ {fmtSol(win.total, 2)}</b> · #{win.roundId.toString()} · {timeAgo(win.t) || 'this week'}
      </span>
    </button>
    {replay && <JackpotReplay result={win.result} me={me} nameOf={nameOf} onClose={() => setReplay(false)} />}
    </>
  );
}
