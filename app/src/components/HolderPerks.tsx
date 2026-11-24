import { type Address } from '@solana/kit';
import { useEffect, useMemo, useState } from 'react';
import { COINFLIP_FEE_BPS, HOLDER_PERKS, HOUSE_WALLET } from '../config';
import { rankWagers, useFullHistory, wagersOf } from '../fullHistory';
import { fmtSol, short, type Names } from '../format';
import { Avatar } from './Avatar';

const pctOf = (bps: bigint) => `${Number(bps) / 100}%`;
const wildAmt = (n: number | null) => (n === null ? null : `${n.toLocaleString('en-US')} $WILD`);

/** Start of the current race week: Monday 00:00 UTC, in ms. */
export function raceWeekStart(now = Date.now()): number {
  const d = new Date(now);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday);
}
const WEEK_MS = 7 * 86_400_000;

function useNow(ms: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

function left(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(t / 86400);
  const h = Math.floor((t % 86400) / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return d > 0 ? `${d}d ${h}h ${String(m).padStart(2, '0')}m` : `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

/** Gold strip on the game pages: the two holder perks coming with $WILD. */
export function HolderPerksStrip({ onRace }: { onRace: () => void }) {
  return (
    <div className="hp-strip" role="note">
      <span className="hp-tag">$WILD HOLDERS</span>
      <span className="hp-item">
        <b className="hp-fee">
          <s>{pctOf(COINFLIP_FEE_BPS)}</s> {pctOf(HOLDER_PERKS.feeBps)}
        </b>{' '}
        fee when you win, if you hold <b>${HOLDER_PERKS.feeMinUsd}+</b> of $WILD
      </span>
      <span className="hp-sep" aria-hidden="true" />
      <span className="hp-item">
        <b>Weekly SOL wager race</b> for holders
      </span>
      <button type="button" className="hp-link" onClick={onRace}>
        See the race →
      </button>
      <span className="hp-soon">Starts with the $WILD launch</span>
    </div>
  );
}

/** Weekly wager race: this week's standings (Mon 00:00 UTC → Mon), SOL prizes, $WILD holders only. */
export function WagerRace({ names, me }: { names: Names; me?: Address }) {
  const { data } = useFullHistory({ delayMs: 1500 });
  const now = useNow(1000);
  const start = raceWeekStart(now);
  const end = start + WEEK_MS;
  const rows = useMemo(
    () => rankWagers(wagersOf(data), { since: start / 1000 }).filter((r) => r.player !== HOUSE_WALLET).slice(0, 5),
    [data, start],
  );
  const name = (a: Address) => names.get(a) ?? short(a);
  const pool = HOLDER_PERKS.racePoolSol;
  const min = wildAmt(HOLDER_PERKS.raceMinWild);
  const split = HOLDER_PERKS.raceSplit;
  const place = ['1ST', '2ND', '3RD', '4TH', '5TH'];

  return (
    <section className="race" id="wager-race">
      <div className="race-head">
        <div>
          <div className="race-eyebrow">
            <span className="race-live">
              <i aria-hidden="true" /> PREVIEW
            </span>
            Weekly · paid in SOL · $WILD holders only
          </div>
          <h2>
            Wager <em>race.</em>
          </h2>
          <p className="race-intro">
            Wager the most SOL this week and take a cut of the prize pool. Every coinflip and jackpot counts. To be paid out you need to hold{' '}
            <b>{min ?? '$WILD'}</b>
            {min ? '' : ' (amount announced at launch)'} when the week ends.
          </p>
        </div>
        <div className="race-clock">
          <span>Week ends in</span>
          <b>{left(end - now)}</b>
          <small>Resets Monday 00:00 UTC</small>
        </div>
      </div>

      <div className="race-body">
        <div className="race-prizes">
          <div className="race-pool">
            <span>Prize pool</span>
            <b>{pool !== null ? `◎ ${pool}` : 'TBA'}</b>
            <small>{pool !== null ? 'SOL, from the platform treasury' : 'Announced with the $WILD launch'}</small>
          </div>
          <ol>
            {split.map((p, i) => (
              <li key={i}>
                <span>{place[i]}</span>
                <b>{pool !== null ? `◎ ${((pool * p) / 100).toFixed(2)}` : `${p}%`}</b>
              </li>
            ))}
          </ol>
        </div>

        <ol className="race-board">
          {rows.length === 0 && <li className="race-empty">No wagers yet this week. First flip takes the lead.</li>}
          {rows.map((r, i) => (
            <li key={r.player} className={`${r.player === me ? 'mine' : ''} ${i < split.length ? 'paid' : ''}`}>
              <span className="race-rank">{i + 1}</span>
              <Avatar address={r.player} size={28} tint="#4a1519" ring={i === 0 ? '#ffd166' : '#ff303840'} />
              <span className="race-name">{r.player === me ? 'You' : name(r.player)}</span>
              <span className="race-amt">◎ {fmtSol(r.total, 2)}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="race-foot">Preview: standings are live, payouts start once $WILD is out. The house bot doesn't count.</p>
    </section>
  );
}
