import { type Address, type Signature, createSolanaRpc, isAddress } from '@solana/kit';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { client } from '../client';
import { CLUSTER, HOUSE_NAME, HOUSE_WALLET, PLATFORM_ADMIN, explorerTx } from '../config';
import { fetchAllBattles, fetchJackpot, fetchTreasury } from '../chain';
import { BattleStatus, DEGENWILD_PROGRAM_ADDRESS } from '../generated';
import { type GameResult, type JackpotResult, parseEvents } from '../history';
import { fmtSol, short, timeAgo, type Names } from '../format';
import { Amount } from './Amount';

/**
 * Owner-only dashboard (#admin). App only renders it while PLATFORM_ADMIN is the connected wallet.
 * Read-only: it never builds or signs a transaction. Everything shown is public chain data.
 */

type Net = 'devnet' | 'mainnet';
type Tracked = { address: string; label: string; net: Net; fixed?: boolean; warnBelow?: bigint; note?: string };

/** CLI wallet that holds the program's upgrade authority (NOTES.md). */
const UPGRADE_AUTHORITY = '6CsGWY2TppwQM6SavjfuWRqedVCHspEnWT6NgsjF6GmU';
const SOL = 1_000_000_000n;
/** api.mainnet-beta answers 403 to browser requests; PublicNode allows them. Tried in order. */
const MAINNET_RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];
const WALLETS_KEY = 'dw-admin-wallets';
const CACHE_KEY = 'dw-admin-history-v1';
const BALANCE_MS = 30_000;
const LIVE_MS = 15_000;
const HISTORY_MS = 60_000;

const mainnetRpcs = MAINNET_RPCS.map((u) => createSolanaRpc(u));
const devnetRpc = client.rpc;

// ---------------------------------------------------------------- storage (per browser, never bundled)

function loadCustom(): Tracked[] {
  try {
    const raw = JSON.parse(localStorage.getItem(WALLETS_KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((w) => w && isAddress(w.address) && (w.net === 'devnet' || w.net === 'mainnet')).map((w) => ({ address: w.address, label: String(w.label ?? ''), net: w.net }))
      : [];
  } catch {
    return [];
  }
}
function saveCustom(list: Tracked[]) {
  try {
    localStorage.setItem(WALLETS_KEY, JSON.stringify(list.map(({ address, label, net }) => ({ address, label, net }))));
  } catch {
    /* storage blocked: list lives for this visit only */
  }
}

type Cache = { cluster: string; newest?: Signature; oldest?: Signature; done: boolean; scanned: number; games: GameResult[]; jackpots: JackpotResult[] };
const emptyCache = (): Cache => ({ cluster: CLUSTER, done: false, scanned: 0, games: [], jackpots: [] });
const replacer = (_: string, v: unknown) => (typeof v === 'bigint' ? { $b: v.toString() } : v);
const reviver = (_: string, v: unknown) => (v && typeof v === 'object' && '$b' in v ? BigInt((v as { $b: string }).$b) : v);
function loadCache(): Cache {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null', reviver) as Cache | null;
    return c && c.cluster === CLUSTER ? c : emptyCache();
  } catch {
    return emptyCache();
  }
}
function saveCache(c: Cache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c, replacer));
  } catch {
    /* too big or blocked: rescans next visit */
  }
}

// ---------------------------------------------------------------- history scan

type SigInfo = { signature: Signature; err: unknown; blockTime: bigint | number | null };

async function readTxs(sigs: readonly SigInfo[]) {
  const ok = sigs.filter((s) => s.err === null);
  const games: GameResult[] = [];
  const jackpots: JackpotResult[] = [];
  for (let i = 0; i < ok.length; i += 6) {
    const batch = await Promise.all(
      ok.slice(i, i + 6).map(async (s) => {
        try {
          const tx = await devnetRpc
            .getTransaction(s.signature, { maxSupportedTransactionVersion: 1, encoding: 'json', commitment: 'confirmed' })
            .send();
          return parseEvents(tx?.meta?.logMessages ?? [], s.signature, s.blockTime === null ? null : Number(s.blockTime));
        } catch {
          return { games: [], jackpots: [] };
        }
      }),
    );
    for (const b of batch) {
      games.push(...b.games);
      jackpots.push(...b.jackpots);
    }
  }
  return { games, jackpots };
}

const page = (opts: { limit: number; until?: Signature; before?: Signature }) =>
  devnetRpc.getSignaturesForAddress(DEGENWILD_PROGRAM_ADDRESS, { ...opts, commitment: 'confirmed' }).send();

/** Reads the program's whole history once (cached in this browser), then only new transactions. */
function useHistory() {
  const [cache, setCache] = useState<Cache>(loadCache);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const cur = useRef(cache);

  const commit = (c: Cache) => {
    cur.current = c;
    setCache(c);
    saveCache(c);
  };

  const scan = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setScanning(true);
    setError(null);
    try {
      // Newer than what we have.
      if (cur.current.newest) {
        const fresh: SigInfo[] = [];
        let before: Signature | undefined;
        for (;;) {
          const sigs = await page({ limit: 100, until: cur.current.newest, before });
          fresh.push(...sigs);
          if (sigs.length < 100) break;
          before = sigs[sigs.length - 1].signature;
        }
        if (fresh.length) {
          const got = await readTxs(fresh);
          const c = cur.current;
          commit({ ...c, newest: fresh[0].signature, scanned: c.scanned + fresh.length, games: [...got.games, ...c.games], jackpots: [...got.jackpots, ...c.jackpots] });
        }
      }
      // Older, until the start of the program's history.
      while (!cur.current.done) {
        const c = cur.current;
        const sigs = await page({ limit: 100, before: c.oldest });
        if (!sigs.length) {
          commit({ ...c, done: true });
          break;
        }
        const got = await readTxs(sigs);
        commit({
          ...c,
          newest: c.newest ?? sigs[0].signature,
          oldest: sigs[sigs.length - 1].signature,
          done: sigs.length < 100,
          scanned: c.scanned + sigs.length,
          games: [...c.games, ...got.games],
          jackpots: [...c.jackpots, ...got.jackpots],
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read history.');
    } finally {
      busy.current = false;
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void scan();
    const id = window.setInterval(() => void scan(), HISTORY_MS);
    return () => window.clearInterval(id);
  }, [scan]);

  const rescan = () => {
    if (busy.current) return;
    commit(emptyCache());
    void scan();
  };
  return { cache, scanning, error, refresh: scan, rescan };
}

// ---------------------------------------------------------------- balances + live state

function useBalances(wallets: Tracked[]) {
  const [bal, setBal] = useState<Record<string, bigint | 'error'>>({});
  const [at, setAt] = useState<number | null>(null);
  const key = wallets.map((w) => `${w.net}:${w.address}`).join(',');
  const load = useCallback(async () => {
    const out: Record<string, bigint | 'error'> = {};
    await Promise.all(
      wallets.map(async (w) => {
        try {
          if (w.net === 'devnet') {
            out[`${w.net}:${w.address}`] = (await devnetRpc.getBalance(w.address as Address, { commitment: 'confirmed' }).send()).value;
            return;
          }
          for (const [i, rpc] of mainnetRpcs.entries()) {
            try {
              out[`${w.net}:${w.address}`] = (await rpc.getBalance(w.address as Address, { commitment: 'confirmed' }).send()).value;
              return;
            } catch (e) {
              if (i === mainnetRpcs.length - 1) throw e;
            }
          }
        } catch {
          out[`${w.net}:${w.address}`] = 'error';
        }
      }),
    );
    setBal(out);
    setAt(Date.now());
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), BALANCE_MS);
    return () => window.clearInterval(id);
  }, [load]);
  return { bal, at, reload: load };
}

type Live = { open: number; openStake: bigint; inPlay: number; jpPlayers: number; jpTotal: bigint; jpRound: bigint | null; treasury: Address | null };

function useLive() {
  const [live, setLive] = useState<Live | null>(null);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const [battles, jp, treasury] = await Promise.all([fetchAllBattles(devnetRpc), fetchJackpot(devnetRpc), fetchTreasury(devnetRpc)]);
        if (stop) return;
        const open = battles.filter((b) => b.status === BattleStatus.Open);
        setLive({
          open: open.length,
          openStake: open.reduce((a, b) => a + b.amount, 0n),
          inPlay: battles.filter((b) => b.status === BattleStatus.Joined || b.status === BattleStatus.RandomnessPending).length,
          jpPlayers: jp.round?.entries.length ?? 0,
          jpTotal: jp.round?.total ?? 0n,
          jpRound: jp.state?.currentRound ?? null,
          treasury,
        });
      } catch {
        /* keep the last good values */
      }
    };
    void load();
    const id = window.setInterval(load, LIVE_MS);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);
  return live;
}

// ---------------------------------------------------------------- stats

function useStats(games: GameResult[], jackpots: JackpotResult[]) {
  return useMemo(() => {
    const now = Date.now() / 1000;
    const settled = games.filter((g): g is Extract<GameResult, { kind: 'settled' }> => g.kind === 'settled');
    const players = new Set<string>();
    const byPlayer = new Map<string, { volume: bigint; games: number; wins: number }>();
    let volume = 0n;
    let fees = 0n;
    let day = { n: 0, vol: 0n };
    let week = { n: 0, vol: 0n };
    const house = { games: 0, wins: 0, pnl: 0n, volume: 0n };
    for (const g of settled) {
      const pot = g.payout + g.fee;
      const stake = pot / 2n;
      volume += pot;
      fees += g.fee;
      if (g.blockTime && now - g.blockTime < 86_400) day = { n: day.n + 1, vol: day.vol + pot };
      if (g.blockTime && now - g.blockTime < 7 * 86_400) week = { n: week.n + 1, vol: week.vol + pot };
      for (const p of [g.creator, g.opponent]) {
        players.add(p);
        const s = byPlayer.get(p) ?? { volume: 0n, games: 0, wins: 0 };
        byPlayer.set(p, { volume: s.volume + stake, games: s.games + 1, wins: s.wins + (g.winner === p ? 1 : 0) });
      }
      if (g.creator === HOUSE_WALLET || g.opponent === HOUSE_WALLET) {
        const won = g.winner === HOUSE_WALLET;
        house.games++;
        house.volume += stake;
        if (won) house.wins++;
        house.pnl += won ? g.payout - stake : -stake;
      }
    }
    const jp = { rounds: jackpots.length, volume: 0n, fees: 0n, biggest: 0n, players: 0 };
    for (const j of jackpots) {
      jp.volume += j.total;
      jp.fees += j.fee;
      jp.players += j.players;
      if (j.total > jp.biggest) jp.biggest = j.total;
      players.add(j.winner);
    }
    const top = [...byPlayer.entries()]
      .filter(([a]) => a !== HOUSE_WALLET)
      .sort((a, b) => (b[1].volume > a[1].volume ? 1 : b[1].volume < a[1].volume ? -1 : 0))
      .slice(0, 8);
    const recent = [
      ...games.map((g) => ({ t: g.blockTime ?? 0, sig: g.signature, kind: g.kind === 'settled' ? 'Coinflip' : 'Refund', who: g.kind === 'settled' ? g.winner : g.creator, amt: g.kind === 'settled' ? g.payout + g.fee : g.amount })),
      ...jackpots.map((j) => ({ t: j.blockTime ?? 0, sig: j.signature, kind: `Jackpot #${j.roundId}`, who: j.winner, amt: j.total })),
    ]
      .sort((a, b) => b.t - a.t)
      .slice(0, 12);
    return {
      games: settled.length,
      refunds: games.length - settled.length,
      volume,
      fees,
      day,
      week,
      players: players.size,
      house,
      jp,
      top,
      recent,
      first: Math.min(...[...games, ...jackpots].map((x) => x.blockTime ?? Infinity)),
    };
  }, [games, jackpots]);
}

// ---------------------------------------------------------------- UI

const explorerAddr = (a: string, net: Net) => `https://explorer.solana.com/address/${a}${net === 'mainnet' ? '' : '?cluster=devnet'}`;
const sol = (l: bigint, d = 3) => `${l < 0n ? '-' : ''}${fmtSol(l < 0n ? -l : l, d)}`;

function Kpi({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'gold' | 'green' | 'red' }) {
  return (
    <div className={`adm-kpi panel ${tone ?? ''}`}>
      <div className="adm-kpi-label">{label}</div>
      <div className="adm-kpi-value">{value}</div>
      {sub && <div className="adm-kpi-sub">{sub}</div>}
    </div>
  );
}

export function AdminPage({ names }: { names: Names }) {
  const live = useLive();
  const [custom, setCustom] = useState<Tracked[]>(loadCustom);
  const wallets = useMemo<Tracked[]>(
    () => [
      { address: PLATFORM_ADMIN, label: 'Admin (Phantom)', net: 'devnet', fixed: true, warnBelow: SOL / 10n },
      ...(live?.treasury && live.treasury !== PLATFORM_ADMIN ? [{ address: live.treasury, label: 'Fee treasury', net: 'devnet' as Net, fixed: true }] : []),
      { address: HOUSE_WALLET, label: `${HOUSE_NAME} (house + faucet)`, net: 'devnet', fixed: true, warnBelow: 4n * SOL, note: 'keeps a 3 SOL reserve' },
      { address: UPGRADE_AUTHORITY, label: 'CLI / upgrade authority', net: 'devnet', fixed: true, warnBelow: SOL / 2n },
      ...custom,
    ],
    [live?.treasury, custom],
  );
  const { bal, at, reload } = useBalances(wallets);
  const { cache, scanning, error, refresh, rescan } = useHistory();
  const s = useStats(cache.games, cache.jackpots);
  const name = (a: string) => (a === HOUSE_WALLET ? HOUSE_NAME : names.get(a as Address) ?? short(a));

  const [addr, setAddr] = useState('');
  const [label, setLabel] = useState('');
  const [net, setNet] = useState<Net>('mainnet');
  const addrOk = isAddress(addr.trim());
  const dupe = wallets.some((w) => w.address === addr.trim() && w.net === net);
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addrOk || dupe) return;
    const next = [...custom, { address: addr.trim(), label: label.trim() || 'My wallet', net }];
    setCustom(next);
    saveCustom(next);
    setAddr('');
    setLabel('');
  };
  const remove = (w: Tracked) => {
    const next = custom.filter((c) => !(c.address === w.address && c.net === w.net));
    setCustom(next);
    saveCustom(next);
  };

  const totals = { devnet: 0n, mainnet: 0n };
  for (const w of wallets) {
    const v = bal[`${w.net}:${w.address}`];
    if (typeof v === 'bigint') totals[w.net] += v;
  }
  const alerts = wallets.filter((w) => {
    const v = bal[`${w.net}:${w.address}`];
    return w.warnBelow !== undefined && typeof v === 'bigint' && v < w.warnBelow;
  });

  return (
    <div className="adm">
      <section className="hero slim adm-hero">
        <div>
          <h1>
            ADMIN <em>DASHBOARD</em>
          </h1>
          <p>Only visible with the admin wallet connected. Read-only: nothing here can move funds.</p>
        </div>
        <div className="adm-scan">
          <span className={`adm-dot ${scanning ? 'busy' : error ? 'bad' : 'ok'}`} />
          {scanning ? `Reading history… ${cache.scanned.toLocaleString()} tx` : error ? `History error: ${error}` : `${cache.scanned.toLocaleString()} tx read${cache.done ? ' (full history)' : ''}`}
          <button className="adm-btn" onClick={() => void refresh()} disabled={scanning}>
            Refresh
          </button>
          <button className="adm-btn ghost" onClick={rescan} disabled={scanning} title="Forget the cached history and read it again">
            Rescan
          </button>
        </div>
      </section>

      {alerts.length > 0 && (
        <div className="adm-alert">
          {alerts.map((w) => (
            <div key={w.address}>
              <b>Low balance:</b> {w.label} has {sol(bal[`${w.net}:${w.address}`] as bigint)} SOL (warns below {fmtSol(w.warnBelow!)}){w.note ? `, ${w.note}` : ''}.
            </div>
          ))}
        </div>
      )}

      <div className="adm-kpis">
        <Kpi label="Fees earned" tone="gold" value={<Amount lamports={s.fees + s.jp.fees} max={3} />} sub={`Coinflip ${sol(s.fees)} · Jackpot ${sol(s.jp.fees)}`} />
        <Kpi label="Coinflip volume" value={<Amount lamports={s.volume} max={2} />} sub={`24h ${sol(s.day.vol, 2)} · 7d ${sol(s.week.vol, 2)}`} />
        <Kpi label="Games played" value={s.games.toLocaleString()} sub={`24h ${s.day.n} · 7d ${s.week.n} · ${s.refunds} refunded`} />
        <Kpi label="Unique players" value={s.players.toLocaleString()} sub={Number.isFinite(s.first) ? `since ${new Date(s.first * 1000).toLocaleDateString()}` : '—'} />
        <Kpi label="Open battles now" value={live ? live.open : '…'} sub={live ? `${sol(live.openStake, 2)} SOL waiting · ${live.inPlay} in play` : 'loading'} />
        <Kpi
          label="Jackpot now"
          tone="gold"
          value={live ? <Amount lamports={live.jpTotal} max={2} /> : '…'}
          sub={live ? `${live.jpPlayers} player${live.jpPlayers === 1 ? '' : 's'}${live.jpRound !== null ? ` · round #${live.jpRound}` : ''}` : 'loading'}
        />
      </div>

      <section className="panel adm-card">
        <div className="adm-card-head">
          <h2>Wallets</h2>
          <span className="adm-muted">
            Devnet {sol(totals.devnet, 2)} SOL{totals.mainnet > 0n || custom.some((c) => c.net === 'mainnet') ? ` · Mainnet ${sol(totals.mainnet, 3)} SOL` : ''}
            {at ? ` · updated ${timeAgo(at / 1000) || 'just now'}` : ''}
          </span>
          <button className="adm-btn ghost" onClick={() => void reload()}>
            Reload
          </button>
        </div>
        <div className="adm-table">
          {wallets.map((w) => {
            const v = bal[`${w.net}:${w.address}`];
            const low = w.warnBelow !== undefined && typeof v === 'bigint' && v < w.warnBelow;
            return (
              <div className={`adm-row ${low ? 'low' : ''}`} key={`${w.net}:${w.address}`}>
                <div className="adm-wallet">
                  <b>{w.label}</b>
                  <a href={explorerAddr(w.address, w.net)} target="_blank" rel="noreferrer">
                    {short(w.address)}
                  </a>
                </div>
                <span className={`adm-net ${w.net}`}>{w.net}</span>
                <span className="adm-bal">{v === undefined ? '…' : v === 'error' ? 'error' : w.net === 'mainnet' ? <Amount lamports={v} max={3} /> : `${sol(v)} SOL`}</span>
                {w.fixed ? (
                  <span className="adm-x" />
                ) : (
                  <button className="adm-x" onClick={() => remove(w)} aria-label={`Stop tracking ${w.label}`} title="Stop tracking">
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <form className="adm-add" onSubmit={add}>
          <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Wallet address" spellCheck={false} aria-label="Wallet address" />
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" maxLength={24} aria-label="Label" />
          <select value={net} onChange={(e) => setNet(e.target.value as Net)} aria-label="Network">
            <option value="mainnet">Mainnet</option>
            <option value="devnet">Devnet</option>
          </select>
          <button className="adm-btn" disabled={!addrOk || dupe}>
            Track
          </button>
        </form>
        <div className="adm-muted adm-hint">{addr && !addrOk ? 'Not a valid Solana address.' : dupe ? 'Already tracked.' : 'Wallets you add are saved only in this browser, never in the site code.'}</div>
      </section>

      <div className="adm-split">
        <section className="panel adm-card">
          <h2>{HOUSE_NAME}</h2>
          <div className="adm-stats">
            <div>
              <span>Games</span>
              <b>{s.house.games}</b>
            </div>
            <div>
              <span>Won / lost</span>
              <b>
                {s.house.wins} / {s.house.games - s.house.wins}
              </b>
            </div>
            <div>
              <span>Win rate</span>
              <b>{s.house.games ? `${((s.house.wins / s.house.games) * 100).toFixed(1)}%` : '—'}</b>
            </div>
            <div>
              <span>Staked</span>
              <b>{sol(s.house.volume, 2)}</b>
            </div>
            <div>
              <span>Profit / loss</span>
              <b className={s.house.pnl >= 0n ? 'pos' : 'neg'}>
                {s.house.pnl >= 0n ? '+' : ''}
                {sol(s.house.pnl)} SOL
              </b>
            </div>
          </div>
        </section>
        <section className="panel adm-card">
          <h2>Jackpot</h2>
          <div className="adm-stats">
            <div>
              <span>Rounds</span>
              <b>{s.jp.rounds}</b>
            </div>
            <div>
              <span>Volume</span>
              <b>{sol(s.jp.volume, 2)}</b>
            </div>
            <div>
              <span>Fees</span>
              <b>{sol(s.jp.fees)}</b>
            </div>
            <div>
              <span>Biggest pot</span>
              <b>{sol(s.jp.biggest, 2)}</b>
            </div>
            <div>
              <span>Avg players</span>
              <b>{s.jp.rounds ? (s.jp.players / s.jp.rounds).toFixed(1) : '—'}</b>
            </div>
          </div>
        </section>
      </div>

      <div className="adm-split">
        <section className="panel adm-card">
          <h2>Top players (coinflip staked)</h2>
          {s.top.length === 0 ? (
            <div className="adm-muted">{scanning ? 'Reading history…' : 'No games yet.'}</div>
          ) : (
            <ol className="adm-list">
              {s.top.map(([a, p]) => (
                <li key={a}>
                  <span className="adm-name">{name(a)}</span>
                  <span className="adm-muted">
                    {p.games} games · {p.wins} won
                  </span>
                  <b>{sol(p.volume, 2)}</b>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="panel adm-card">
          <h2>Recent activity</h2>
          {s.recent.length === 0 ? (
            <div className="adm-muted">{scanning ? 'Reading history…' : 'Nothing yet.'}</div>
          ) : (
            <ul className="adm-list">
              {s.recent.map((r) => (
                <li key={`${r.sig}-${r.kind}`}>
                  <span className="adm-name">{r.kind}</span>
                  <span className="adm-muted">
                    {name(r.who)} · {timeAgo(r.t) || '—'}
                  </span>
                  <a href={explorerTx(r.sig)} target="_blank" rel="noreferrer">
                    {sol(r.amt, 2)}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
