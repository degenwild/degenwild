import { type Address } from '@solana/kit';
import { useMemo, useState } from 'react';
import { HOUSE_NAME, HOUSE_WALLET } from '../config';
import { type Game, type WagerTotals, rankWagers, useFullHistory, wagersOf } from '../fullHistory';
import { fmtSol, short, type Names } from '../format';
import { Avatar } from './Avatar';

const COL_FLIP = '#ff3038';
const COL_JP = '#e0a526';
const LIMIT = 50;
// Avatars stay in the site's palette (dark red), not the per-player colors used elsewhere.
const AV_TINT = '#4a1519';
const AV_TINT_ME = '#b01f28';
const AV_RING = '#ff303840';
const PODIUM_RING = ['#ffd166', '#cfd4dc', '#d08a52'];
const DAY = 86_400;

type GameFilter = 'all' | Game;
type Period = 'all' | '7d';
type Rank = 'wagered' | 'won';
const GAME_LABEL: Record<GameFilter, string> = { all: 'All games', flip: 'Coinflip', jackpot: 'Jackpot' };
const PERIOD_LABEL: Record<Period, string> = { all: 'All time', '7d': '7 days' };
const RANK_LABEL: Record<Rank, string> = { wagered: 'Most wagered', won: 'Most won' };

const sol = (l: bigint, d = 2) => fmtSol(l, d);
/** Signed SOL, e.g. +0.45 / -1.20. */
const signed = (l: bigint) => `${l > 0n ? '+' : l < 0n ? '-' : ''}${fmtSol(l < 0n ? -l : l, 2)}`;
const tone = (l: bigint) => (l > 0n ? 'pos' : l < 0n ? 'neg' : '');
const pct = (part: bigint, whole: bigint) => (whole > 0n ? Number((part * 10000n) / whole) / 100 : 0);

function Seg<T extends string>({ value, options, labels, onChange, label }: { value: T; options: T[]; labels: Record<T, string>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="tw-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o} role="radio" aria-checked={value === o} className={value === o ? 'on' : ''} onClick={() => onChange(o)}>
          {labels[o]}
        </button>
      ))}
    </div>
  );
}

/** Coinflip (red) and jackpot (gold) parts of one player's total, scaled to the leader's total. */
function SplitBar({ row, max, game }: { row: WagerTotals; max: bigint; game: GameFilter }) {
  const w = pct(row.total, max);
  const flip = game === 'jackpot' ? 0 : pct(row.flip, row.total);
  return (
    <span className="tw-bar" title={`Coinflip ${sol(row.flip)} SOL · Jackpot ${sol(row.jackpot)} SOL`}>
      <span style={{ width: `${Math.max(2, w)}%` }}>
        {flip > 0 && <i style={{ flexBasis: `${flip}%`, background: COL_FLIP }} />}
        {flip < 100 && <i style={{ flexBasis: `${100 - flip}%`, background: COL_JP }} />}
      </span>
    </span>
  );
}

export function TopWagersPage({ names, me }: { names: Names; me?: Address }) {
  const { data, scanning, error } = useFullHistory();
  const [game, setGame] = useState<GameFilter>('all');
  const [period, setPeriod] = useState<Period>('all');
  const [rank, setRank] = useState<Rank>('wagered');

  const wagers = useMemo(() => wagersOf(data), [data]);
  const rows = useMemo(() => {
    const since = period === 'all' ? undefined : Date.now() / 1000 - 7 * DAY;
    const ranked = rankWagers(wagers, { game: game === 'all' ? undefined : game, since });
    return rank === 'won' ? ranked.sort((a, b) => (b.won > a.won ? 1 : b.won < a.won ? -1 : b.total > a.total ? 1 : -1)) : ranked;
  }, [wagers, game, period, rank]);

  const name = (a: string) => (a === HOUSE_WALLET ? HOUSE_NAME : names.get(a as Address) ?? short(a));
  const total = rows.reduce((a, r) => a + r.total, 0n);
  const totalWon = rows.reduce((a, r) => a + r.won, 0n);
  const max = rows.reduce((m, r) => (r.total > m ? r.total : m), 1n);
  const key = (r: WagerTotals) => (rank === 'won' ? r.won : r.total);
  const myRank = me ? rows.findIndex((r) => r.player === me) : -1;
  const loading = scanning && !data.done && rows.length === 0;
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3, LIMIT);

  return (
    <div className="tw-page">
      <section className="lb-hero panel tw-hero">
        <h1>
          TOP <span>WAGERS</span>
        </h1>
        <p className="lb-intro">Who put the most SOL on the line, and who took the most home. Counts every finished coinflip and jackpot round.</p>
        <div className="tw-summary">
          <div>
            <b>◎ {sol(total)}</b>
            <span>wagered</span>
          </div>
          <div>
            <b>◎ {sol(totalWon)}</b>
            <span>won</span>
          </div>
          <div>
            <b>{rows.length}</b>
            <span>players</span>
          </div>
          {myRank >= 0 && (
            <div className="tw-me">
              <b>#{myRank + 1}</b>
              <span>your rank</span>
            </div>
          )}
        </div>
      </section>

      <div className="tw-filters">
        <Seg label="Game" value={game} options={['all', 'flip', 'jackpot']} labels={GAME_LABEL} onChange={setGame} />
        <Seg label="Period" value={period} options={['all', '7d']} labels={PERIOD_LABEL} onChange={setPeriod} />
        <Seg label="Rank by" value={rank} options={['wagered', 'won']} labels={RANK_LABEL} onChange={setRank} />
        {game === 'all' && (
          <div className="tw-legend">
            <span>
              <i style={{ background: COL_FLIP }} />
              Coinflip
            </span>
            <span>
              <i style={{ background: COL_JP }} />
              Jackpot
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="panel tw-empty">
          <span className="tw-spin" />
          Reading the arena's history… {data.scanned.toLocaleString()} transactions
        </div>
      ) : rows.length === 0 ? (
        <div className="panel tw-empty">{error ? 'Could not load the history right now. Try again in a moment.' : `No wagers in ${PERIOD_LABEL[period].toLowerCase()} yet.`}</div>
      ) : (
        <>
          <div className="tw-podium">
            {podium.map((r, i) => (
              <article key={r.player} className={`tw-card panel place-${i + 1} ${r.player === me ? 'mine' : ''}`}>
                <div className="tw-place">{i + 1}</div>
                <Avatar address={r.player} size={i === 0 ? 72 : 60} tint={r.player === me ? AV_TINT_ME : AV_TINT} ring={PODIUM_RING[i]} />
                <div className="tw-card-name">
                  {name(r.player)}
                  {r.player === me && <span className="tw-you">YOU</span>}
                </div>
                <div className="tw-card-total">◎ {sol(key(r))}</div>
                <div className="tw-card-label">{rank === 'won' ? 'won' : 'wagered'}</div>
                <div className="tw-card-split" role="img" aria-label={`Coinflip ${sol(r.flip)} SOL, Jackpot ${sol(r.jackpot)} SOL`}>
                  {r.flip > 0n && <i style={{ flexBasis: `${pct(r.flip, r.total)}%`, background: COL_FLIP }} />}
                  {r.jackpot > 0n && <i style={{ flexBasis: `${pct(r.jackpot, r.total)}%`, background: COL_JP }} />}
                </div>
                <div className="tw-card-facts">
                  <span>
                    Coinflip <b>{sol(r.flip)}</b>
                  </span>
                  <span>
                    Jackpot <b>{sol(r.jackpot)}</b>
                  </span>
                </div>
                <div className="tw-card-pl">
                  <span>
                    {rank === 'won' ? 'Wagered' : 'Won'} <b>◎ {sol(rank === 'won' ? r.total : r.won)}</b>
                  </span>
                  <span>
                    Net <b className={tone(r.won - r.total)}>{signed(r.won - r.total)}</b>
                  </span>
                </div>
                <div className="tw-card-games">
                  {r.games} game{r.games === 1 ? '' : 's'} · {r.wins} win{r.wins === 1 ? '' : 's'}
                </div>
              </article>
            ))}
          </div>

          {rest.length > 0 && (
            <section className="panel tw-table">
              <div className="tw-row tw-head" aria-hidden="true">
                <span>#</span>
                <span>Player</span>
                <span className="tw-hide-sm">Coinflip</span>
                <span className="tw-hide-sm">Jackpot</span>
                <span>Wagered</span>
                <span>Won</span>
              </div>
              {rest.map((r, i) => (
                <div key={r.player} className={`tw-row ${r.player === me ? 'mine' : ''}`} title={`${r.games} game${r.games === 1 ? '' : 's'}, ${r.wins} win${r.wins === 1 ? '' : 's'}`}>
                  <span className="tw-rank">{i + 4}</span>
                  <span className="tw-player">
                    <Avatar address={r.player} size={30} tint={r.player === me ? AV_TINT_ME : AV_TINT} ring={AV_RING} />
                    <span className="tw-player-main">
                      <span className="tw-name">
                        {name(r.player)}
                        {r.player === me && <span className="tw-you">YOU</span>}
                      </span>
                      <SplitBar row={r} max={max} game={game} />
                    </span>
                  </span>
                  <span className="tw-num tw-hide-sm">{r.flip > 0n ? sol(r.flip) : '—'}</span>
                  <span className="tw-num tw-hide-sm">{r.jackpot > 0n ? sol(r.jackpot) : '—'}</span>
                  <span className={`tw-num ${rank === 'wagered' ? 'tw-total' : ''}`}>◎ {sol(r.total)}</span>
                  <span className="tw-num tw-won">
                    <span className={rank === 'won' ? 'tw-total' : ''}>◎ {sol(r.won)}</span>
                    <small className={tone(r.won - r.total)}>{signed(r.won - r.total)}</small>
                  </span>
                </div>
              ))}
            </section>
          )}

          {myRank >= LIMIT && (
            <div className="panel tw-row mine tw-myrow">
              <span className="tw-rank">{myRank + 1}</span>
              <span className="tw-player">
                <Avatar address={me!} size={30} tint={AV_TINT_ME} ring={AV_RING} />
                <span className="tw-name">
                  {name(me!)} <span className="tw-you">YOU</span>
                </span>
              </span>
              <span className="tw-num tw-total">◎ {sol(key(rows[myRank]))}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
