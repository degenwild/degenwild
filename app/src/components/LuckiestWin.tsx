import { type Address } from '@solana/kit';
import { useMemo } from 'react';
import { HOUSE_NAME, HOUSE_WALLET } from '../config';
import { luckiestWin, useFullHistory } from '../fullHistory';
import { fmtSol, short, timeAgo, type Names } from '../format';
import { Avatar } from './Avatar';

const WEEK = 7 * 86_400;

/** Sidebar highlight: this week's jackpot won with the smallest chance. Hidden until there is one. */
export function LuckiestWin({ names, onOpen }: { names: Names; onOpen: () => void }) {
  const { data } = useFullHistory({ delayMs: 4000 });
  const win = useMemo(() => luckiestWin(data, Date.now() / 1000 - WEEK), [data]);
  if (!win) return null;
  const name = win.winner === HOUSE_WALLET ? HOUSE_NAME : names.get(win.winner as Address) ?? short(win.winner);
  const chance = win.chance < 1 ? win.chance.toFixed(2) : win.chance.toFixed(1);
  return (
    <button className="lw-card" onClick={onOpen} title={`Staked ${fmtSol(win.stake, 2)} SOL of a ${fmtSol(win.total, 2)} SOL pot`}>
      <span className="lw-label">Luckiest win · 7 days</span>
      <span className="lw-who">
        <Avatar address={win.winner} size={30} tint="#4a1519" ring="#ffd166" />
        <span className="lw-name">{name}</span>
      </span>
      <span className="lw-chance">
        {chance}
        <small>% chance</small>
      </span>
      <span className="lw-won">
        won <b>◎ {fmtSol(win.payout, 2)}</b>
      </span>
      <span className="lw-meta">
        Jackpot #{win.roundId.toString()} · {timeAgo(win.t) || 'this week'}
      </span>
    </button>
  );
}
