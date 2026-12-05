import { type Address } from '@solana/kit';
import { useEffect, useMemo, useState } from 'react';
import { COINFLIP_FEE_BPS, HOLDER_PERKS, HOUSE_WALLET } from '../config';
import { rankWagers, useFullHistory, wagersOf } from '../fullHistory';
import { compactWild, fmtSol, short, type Names } from '../format';
import { Avatar } from './Avatar';
import { dueText, useLaunchFeatures } from '../features';

const pctOf = (bps: bigint) => `${Number(bps) / 100}%`;
const wildAmt = (n: number | null) => (n === null ? null : `${compactWild(n)} $WILD`);

/** Start of the current race week: Monday 00:00 UTC, in ms. */
export function raceWeekStart(now = Date.now()): number {
  const d = new Date(now);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday);
}
const WEEK_MS = 7 * 86_400_000;
/** The current race: none until mainnet (firstRace null), then the first race, then weekly Monday to Monday. */
export function raceWindow(now = Date.now()): { start: number; end: number; first: boolean } | null {
  const f = HOLDER_PERKS.firstRace;
  if (!f) return null;
  if (now < f.end) return { start: f.start, end: f.end, first: true };
  const start = raceWeekStart(now);
  return { start, end: start + WEEK_MS, first: false };
}
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

type Tier = { from: number; to: number; pct: number };
const TIERS: Tier[] = HOLDER_PERKS.raceTiers;
const PAID_PLACES = Math.max(...TIERS.map((t) => t.to));
const tierOf = (place: number) => TIERS.find((t) => place >= t.from && place <= t.to);
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const tierLabel = (t: Tier) => (t.from === t.to ? ordinal(t.from) : `${t.from}–${t.to}`);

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
  const f = useLaunchFeatures();
  return (
    <div className="hp-strip" role="note">
      <span className="hp-tag">$WILD HOLDERS</span>
      <span className="hp-item">
        <b className="hp-fee">
          <s>{pctOf(COINFLIP_FEE_BPS)}</s> {pctOf(HOLDER_PERKS.feeBps)}
        </b>{' '}
        fee when you win, if you hold <b>{compactWild(HOLDER_PERKS.minWild)}</b> $WILD
      </span>
      <span className="hp-sep" aria-hidden="true" />
      <span className="hp-item">
        <b>Weekly SOL wager race</b> for holders
      </span>
      <span className="hp-sep" aria-hidden="true" />
      <span className="hp-item hp-name">
        <span className="hp-new">NEW</span> Claim your <span className="hp-handle">@username</span> <span className="hp-only">holders only</span>
      </span>
      <button type="button" className="hp-link" onClick={onRace}>
        See the race →
      </button>
      <span className="hp-soon">
        {f.allLive ? 'Race starts on mainnet.' : `Fee discount + unique usernames start ${dueText(f.dueAt)}. Race starts on mainnet.`}
      </span>
    </div>
  );
}

/** Weekly wager race: this week's standings (Mon 00:00 UTC → Mon), SOL prizes, $WILD holders only. */
export function WagerRace({ names, me }: { names: Names; me?: Address }) {
  const { data } = useFullHistory({ delayMs: 1500 });
  const now = useNow(1000);
  const win = raceWindow(now);
  const { start, end, first } = win ?? { start: Infinity, end: 0, first: true };
  const started = !!win && now >= start;
  const rows = useMemo(
    () => (started ? rankWagers(wagersOf(data), { since: start / 1000, capPerOpponent: BigInt(HOLDER_PERKS.raceCapPerOpponentSol) * 1_000_000_000n }).filter((r) => r.player !== HOUSE_WALLET).slice(0, PAID_PLACES) : []),
    [data, start, started],
  );
  const name = (a: Address) => names.get(a) ?? short(a);
  const pool = HOLDER_PERKS.racePoolSol;
  const min = wildAmt(HOLDER_PERKS.raceMinWild);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, 10);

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
            The top 25 wagerers of each race split the prize pool, and the higher you finish the bigger your cut. Every coinflip and jackpot counts. To be paid out you need to hold{' '}
            <b>{min ?? '$WILD'}</b>
            {min ? '' : ' (amount announced before mainnet)'} when the race ends.
          </p>
          <div className="race-rule" role="note">
            <b>No self-play.</b> Playing against your own wallets (wash wagering) disqualifies you. Coinflips against the same opponent count up to {HOLDER_PERKS.raceCapPerOpponentSol} SOL per race, and we check the top 25 before every payout.
          </div>
        </div>
        <div className="race-clock">
          {win ? (
            <>
              <span>{!started ? 'First race starts in' : first ? 'First race ends in' : 'Week ends in'}</span>
              <b>{left((started ? end : start) - now)}</b>
              <small>{!started ? `${day(start)}, ${hhmm(start)} UTC` : first ? `${day(end)}, 00:00 UTC · then weekly` : 'Resets Monday 00:00 UTC'}</small>
            </>
          ) : (
            <>
              <span>First race</span>
              <b className="race-soon">Starts at mainnet</b>
              <small>Weekly from then on · Monday 00:00 UTC</small>
            </>
          )}
        </div>
      </div>

      <div className="race-body">
        <div className="race-prizes">
          <div className="race-pool">
            <span>Prize pool</span>
            <b>{pool !== null ? `◎ ${pool}` : 'TBA'}</b>
            <small>{pool !== null ? 'SOL every week, from mainnet' : 'Announced before mainnet'}</small>
          </div>
          <table className="race-tiers">
            <thead>
              <tr>
                <th>Place</th>
                <th>Each</th>
              </tr>
            </thead>
            <tbody>
              {TIERS.map((t) => (
                <tr key={t.from} className={t.from <= 3 ? `top p${t.from}` : ''}>
                  <td>{tierLabel(t)}</td>
                  <td>{pool !== null ? `◎ ${((pool * t.pct) / 100).toFixed(3)}` : `${t.pct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="race-board-wrap">
        <div className="race-board-head">
          <span>{first ? 'First race standings' : "This week's standings"}</span>
          <small>{!started ? 'Opens when the race starts' : first ? `Since ${day(start)} ${hhmm(start)} UTC` : 'Since Monday 00:00 UTC'} · all-time ranks are below</small>
        </div>
        <ol className="race-board">
          {rows.length === 0 && <li className="race-empty">{started ? (first ? 'No wagers yet. First flip takes the lead.' : 'No wagers yet this week. First flip takes the lead.') : win ? `The race starts ${day(start)}, ${hhmm(start)} UTC. First flip takes the lead.` : 'The race starts when the arena moves to real SOL (mainnet). Watch the Mainnet Fund bar at the top.'}</li>}
          {shown.map((r, i) => {
            const t = tierOf(i + 1);
            return (
              <li key={r.player} className={`${r.player === me ? 'mine' : ''} ${i < 3 ? `p${i + 1}` : ''}`}>
                <span className="race-rank">{i + 1}</span>
                <Avatar address={r.player} size={28} tint="#4a1519" ring={i === 0 ? '#ffd166' : '#ff303840'} />
                <span className="race-name">{r.player === me ? 'You' : name(r.player)}</span>
                <span className="race-amt">◎ {fmtSol(r.total, 2)}</span>
                <span className="race-prize">{t ? (pool !== null ? `◎ ${((pool * t.pct) / 100).toFixed(3)}` : `${t.pct}%`) : ''}</span>
              </li>
            );
          })}
          {rows.length > 10 && (
            <li className="race-more">
              <button type="button" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Show top 10' : `Show all ${rows.length}`}
              </button>
            </li>
          )}
        </ol>
        </div>
      </div>
      <p className="race-foot">Preview: the race runs on mainnet with real SOL, starting the day DegenWild switches. The house bot doesn't count.</p>
    </section>
  );
}
