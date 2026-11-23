import { type Address, type Signature, createSolanaRpc, isAddress } from '@solana/kit';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { client } from '../client';
import { CLUSTER, HOUSE_NAME, HOUSE_WALLET, PLATFORM_ADMIN, explorerTx } from '../config';
import { fetchAllBattles, fetchJackpot, fetchTreasury } from '../chain';
import { BattleStatus, DEGENWILD_PROGRAM_ADDRESS } from '../generated';
import { type GameResult, type JackpotResult, parseEvents } from '../history';
import { fmtSol, short, timeAgo, type Names } from '../format';
import { fmtUsd, useSolPrice } from '../price';
import { type WalletStats, fetchWalletStats, useOnlineBreakdown } from '../chat';

/**
 * Owner-only dashboard (#admin). App only renders it while PLATFORM_ADMIN is the connected wallet.
 * Read-only: it never builds or signs a transaction. Everything shown is public chain data.
 */

type Net = 'devnet' | 'mainnet';
type Tracked = { address: string; label: string; net: Net; fixed?: boolean; warnBelow?: bigint; critBelow?: bigint; note?: string };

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

function useWalletStats() {
  const [stats, setStats] = useState<WalletStats | null>(null);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      const s = await fetchWalletStats();
      if (!stop && s) setStats(s);
    };
    void load();
    const id = window.setInterval(load, LIVE_MS);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);
  return stats;
}

// ---------------------------------------------------------------- stats


const DAY = 86_400;
const DAYS = 14;
type Day = { t: number; flips: number; jps: number; vol: bigint };

function useStats(games: GameResult[], jackpots: JackpotResult[]) {
  return useMemo(() => {
    const now = Date.now() / 1000;
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const first = midnight.getTime() / 1000 - (DAYS - 1) * DAY;
    const daily: Day[] = Array.from({ length: DAYS }, (_, i) => ({ t: first + i * DAY, flips: 0, jps: 0, vol: 0n }));
    const dayOf = (t: number | null) => (t === null ? -1 : Math.floor((t - first) / DAY));

    const settled = games.filter((g): g is Extract<GameResult, { kind: 'settled' }> => g.kind === 'settled');
    const players = new Set<string>();
    const byPlayer = new Map<string, { volume: bigint; games: number; wins: number }>();
    let volume = 0n;
    let fees = 0n;
    let day = { n: 0, vol: 0n };
    const house = { games: 0, wins: 0, pnl: 0n, volume: 0n };
    for (const g of settled) {
      const pot = g.payout + g.fee;
      const stake = pot / 2n;
      volume += pot;
      fees += g.fee;
      if (g.blockTime && now - g.blockTime < DAY) day = { n: day.n + 1, vol: day.vol + pot };
      const d = dayOf(g.blockTime);
      if (d >= 0 && d < DAYS) {
        daily[d].flips++;
        daily[d].vol += pot;
      }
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
    // Degen Bot's running profit, oldest game first (SOL, starts at 0).
    const pnlLine = [0];
    for (const g of settled.filter((g) => g.creator === HOUSE_WALLET || g.opponent === HOUSE_WALLET).sort((a, b) => (a.blockTime ?? 0) - (b.blockTime ?? 0))) {
      const stake = Number((g.payout + g.fee) / 2n) / 1e9;
      pnlLine.push(pnlLine[pnlLine.length - 1] + (g.winner === HOUSE_WALLET ? Number(g.payout) / 1e9 - stake : -stake));
    }

    const jp = { rounds: jackpots.length, volume: 0n, fees: 0n, biggest: 0n, players: 0 };
    for (const j of jackpots) {
      jp.volume += j.total;
      jp.fees += j.fee;
      jp.players += j.players;
      if (j.total > jp.biggest) jp.biggest = j.total;
      players.add(j.winner);
      const d = dayOf(j.blockTime);
      if (d >= 0 && d < DAYS) {
        daily[d].jps++;
        daily[d].vol += j.total;
      }
    }
    const top = [...byPlayer.entries()]
      .filter(([a]) => a !== HOUSE_WALLET)
      .sort((a, b) => (b[1].volume > a[1].volume ? 1 : b[1].volume < a[1].volume ? -1 : 0))
      .slice(0, 6);
    const recent = [
      ...games.map((g) =>
        g.kind === 'settled'
          ? { t: g.blockTime ?? 0, sig: g.signature, kind: 'flip' as const, who: g.winner, amt: g.payout + g.fee }
          : { t: g.blockTime ?? 0, sig: g.signature, kind: 'refund' as const, who: g.creator, amt: g.amount },
      ),
      ...jackpots.map((j) => ({ t: j.blockTime ?? 0, sig: j.signature, kind: 'jackpot' as const, who: j.winner, amt: j.total })),
    ]
      .sort((a, b) => b.t - a.t)
      .slice(0, 10);
    return {
      games: settled.length,
      refunds: games.length - settled.length,
      volume,
      fees,
      day,
      players: players.size,
      house,
      pnlLine,
      jp,
      top,
      recent,
      daily,
      first: Math.min(...[...games, ...jackpots].map((x) => x.blockTime ?? Infinity)),
    };
  }, [games, jackpots]);
}

// ---------------------------------------------------------------- small pieces

const explorerAddr = (a: string, net: Net) => `https://explorer.solana.com/address/${a}${net === 'mainnet' ? '' : '?cluster=devnet'}`;
const sol = (l: bigint, d = 2) => `${l < 0n ? '-' : ''}${fmtSol(l < 0n ? -l : l, d)}`;
const solNum = (n: number) => `${n < 0 ? '-' : n > 0 ? '+' : ''}${Math.abs(n).toFixed(2)}`;
const toSol = (l: bigint) => Number(l) / 1e9;
const COL_FLIP = '#ff3038';
const COL_JP = '#e0a526';

type Health = 'ok' | 'low' | 'critical';
const HEALTH_LABEL: Record<Health, string> = { ok: 'OK', low: 'Low', critical: 'Critical' };

function Usd({ lamports }: { lamports: bigint }) {
  const price = useSolPrice();
  return price ? <>≈ {fmtUsd(toSol(lamports) * price.usd)}</> : null;
}

function Tile({ label, value, sub, good }: { label: string; value: React.ReactNode; sub?: React.ReactNode; good?: React.ReactNode }) {
  return (
    <div className="adm-tile panel">
      <div className="adm-label">{label}</div>
      <div className="adm-value">{value}</div>
      <div className="adm-sub">
        {good && <span className="adm-up">{good}</span>}
        {sub}
      </div>
    </div>
  );
}

function SectionHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="adm-head">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

function niceMax(v: number) {
  for (const n of [2, 4, 6, 8, 10, 12, 16, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400, 500, 1000]) if (v <= n) return n;
  return Math.ceil(v / 500) * 500;
}

/** Rounded top (4px), square at the baseline. */
function colPath(x: number, top: number, w: number, h: number, round: boolean) {
  if (h <= 0) return '';
  const r = round ? Math.min(4, h, w / 2) : 0;
  return `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${top + h}Z`;
}

/** Games per day, last 14 days: coinflips with jackpot rounds stacked on top. */
function DailyChart({ days }: { days: Day[] }) {
  const [hov, setHov] = useState<number | null>(null);
  const W = 640;
  const H = 190;
  const P = { l: 30, r: 6, t: 12, b: 26 };
  const max = niceMax(Math.max(1, ...days.map((d) => d.flips + d.jps)));
  const band = (W - P.l - P.r) / days.length;
  const bw = Math.min(24, band * 0.62);
  const ph = H - P.t - P.b;
  const y = (v: number) => P.t + ph * (1 - v / max);
  const label = (t: number, i: number) =>
    i === days.length - 1 ? 'Today' : new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const h = hov === null ? null : days[hov];
  return (
    <div className="adm-chart" onPointerLeave={() => setHov(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Games per day over the last 14 days">
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'adm-axis' : 'adm-grid'} />
            <text x={P.l - 7} y={y(v)} className="adm-tick" textAnchor="end" dominantBaseline="middle">
              {v}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = P.l + band * i + (band - bw) / 2;
          const hf = (ph * d.flips) / max;
          const hj = (ph * d.jps) / max;
          const gap = d.flips && d.jps ? 2 : 0;
          return (
            <g
              key={d.t}
              className={`adm-col ${hov === i ? 'hot' : ''}`}
              tabIndex={0}
              onPointerEnter={() => setHov(i)}
              onFocus={() => setHov(i)}
              onBlur={() => setHov(null)}
              aria-label={`${label(d.t, i)}: ${d.flips} coinflips, ${d.jps} jackpot rounds, ${sol(d.vol)} SOL`}
            >
              <rect x={P.l + band * i} y={P.t} width={band} height={ph} fill="transparent" />
              <path d={colPath(x, y(d.flips), bw, hf, !d.jps)} fill={COL_FLIP} />
              <path d={colPath(x, y(d.flips + d.jps), bw, Math.max(0, hj - gap), true)} fill={COL_JP} />
              {(i % 3 === 1 || i === days.length - 1) && (
                <text x={x + bw / 2} y={H - 8} className="adm-tick" textAnchor="middle">
                  {label(d.t, i)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {h && hov !== null && (
        <div className="adm-tip" style={{ left: `${((P.l + band * (hov + 0.5)) / W) * 100}%` }}>
          <div className="adm-tip-title">{label(h.t, hov)}</div>
          <div>
            <i style={{ background: COL_FLIP }} />
            <b>{h.flips}</b> coinflips
          </div>
          <div>
            <i style={{ background: COL_JP }} />
            <b>{h.jps}</b> jackpot rounds
          </div>
          <div className="adm-tip-muted">{sol(h.vol)} SOL volume</div>
        </div>
      )}
    </div>
  );
}

/** Degen Bot's running profit/loss, one point per game, with a zero line. */
function PnlChart({ pts }: { pts: number[] }) {
  const [hov, setHov] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  if (pts.length < 2) return <div className="adm-empty">No house games yet.</div>;
  const W = 640;
  const H = 150;
  const P = { l: 44, r: 10, t: 12, b: 12 };
  const lo = Math.min(0, ...pts);
  const hi = Math.max(0, ...pts);
  const pad = (hi - lo || 1) * 0.12;
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - (v - (lo - pad)) / (hi - lo + 2 * pad));
  const x = (i: number) => P.l + ((W - P.l - P.r) * i) / (pts.length - 1);
  const last = pts[pts.length - 1];
  const tone = last >= 0 ? 'pos' : 'neg';
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const move = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setHov(Math.max(0, Math.min(pts.length - 1, Math.round(((px - P.l) / (W - P.l - P.r)) * (pts.length - 1)))));
  };
  return (
    <div className="adm-chart" onPointerLeave={() => setHov(null)}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className={tone} onPointerMove={move} role="img" aria-label={`Degen Bot profit over ${pts.length - 1} games, now ${solNum(last)} SOL`}>
        <line x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} className="adm-axis" />
        <text x={P.l - 7} y={y(0)} className="adm-tick" textAnchor="end" dominantBaseline="middle">
          0
        </text>
        {[hi, lo].filter((v) => v !== 0).map((v) => (
          <text key={v} x={P.l - 7} y={y(v)} className="adm-tick" textAnchor="end" dominantBaseline="middle">
            {solNum(v)}
          </text>
        ))}
        <path d={`${d}L${x(pts.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} className="adm-pnl-fill" />
        <path d={d} className="adm-pnl-line" />
        {hov !== null && <line x1={x(hov)} x2={x(hov)} y1={P.t} y2={H - P.b} className="adm-cross" />}
        <circle cx={x(hov ?? pts.length - 1)} cy={y(pts[hov ?? pts.length - 1])} r={4.5} className="adm-pnl-dot" />
      </svg>
      {hov !== null && (
        <div className="adm-tip" style={{ left: `${(x(hov) / W) * 100}%` }}>
          <div className="adm-tip-title">{hov === 0 ? 'Start' : `After game ${hov}`}</div>
          <div>
            <b className={pts[hov] >= 0 ? 'pos' : 'neg'}>{solNum(pts[hov])} SOL</b>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- page

export function AdminPage({ names }: { names: Names }) {
  const live = useLive();
  const [custom, setCustom] = useState<Tracked[]>(loadCustom);
  const wallets = useMemo<Tracked[]>(
    () => [
      { address: PLATFORM_ADMIN, label: 'Admin (Phantom)', net: 'devnet', fixed: true, warnBelow: SOL / 10n },
      ...(live?.treasury && live.treasury !== PLATFORM_ADMIN ? [{ address: live.treasury, label: 'Fee treasury', net: 'devnet' as Net, fixed: true }] : []),
      { address: HOUSE_WALLET, label: HOUSE_NAME, net: 'devnet', fixed: true, warnBelow: 4n * SOL, critBelow: 3n * SOL, note: 'House + faucet, keeps a 3 SOL reserve' },
      { address: UPGRADE_AUTHORITY, label: 'CLI / upgrade authority', net: 'devnet', fixed: true, warnBelow: 3n * SOL, critBelow: SOL / 2n, note: 'Needs ~3 SOL to upgrade the program' },
      ...custom,
    ],
    [live?.treasury, custom],
  );
  const { bal, at, reload } = useBalances(wallets);
  const online = useOnlineBreakdown();
  const ws = useWalletStats();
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

  const health = (w: Tracked, v: bigint | 'error' | undefined): Health | null => {
    if (w.warnBelow === undefined || typeof v !== 'bigint') return null;
    if (v < (w.critBelow ?? w.warnBelow / 2n)) return 'critical';
    return v < w.warnBelow ? 'low' : 'ok';
  };
  const alerts = wallets.filter((w) => {
    const h = health(w, bal[`${w.net}:${w.address}`]);
    return h === 'low' || h === 'critical';
  });

  const totalFees = s.fees + s.jp.fees;
  const feeShare = totalFees > 0n ? Number((s.fees * 1000n) / totalFees) / 10 : 0;
  const winRate = s.house.games ? (s.house.wins / s.house.games) * 100 : 0;
  const topMax = s.top.length ? s.top[0][1].volume : 1n;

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
          <span>{scanning ? `Reading history… ${cache.scanned.toLocaleString()} tx` : error ? 'History error, retrying' : `${cache.scanned.toLocaleString()} transactions read`}</span>
          <button className="adm-btn ghost" onClick={() => void refresh()} disabled={scanning}>
            Refresh
          </button>
          <button className="adm-btn ghost" onClick={rescan} disabled={scanning} title="Forget the cached history and read it again">
            Rescan
          </button>
        </div>
      </section>

      {alerts.map((w) => {
        const v = bal[`${w.net}:${w.address}`] as bigint;
        const h = health(w, v)!;
        return (
          <div key={w.address} className={`adm-alert ${h}`}>
            <span className={`adm-pill ${h}`}>{HEALTH_LABEL[h]}</span>
            <span>
              <b>{w.label}</b> has {sol(v, 3)} SOL{w.note ? `. ${w.note}.` : '.'}
            </span>
          </div>
        );
      })}

      {/* ---- money at a glance ---- */}
      <div className="adm-top">
        <div className="adm-hero-fig panel">
          <div className="adm-label">Fees earned, all time</div>
          <div className="adm-big">
            <span>◎</span>
            {sol(totalFees, 3)}
          </div>
          <div className="adm-sub">
            <Usd lamports={totalFees} />
          </div>
          {totalFees > 0n && (
            <>
              <div className="adm-seg" role="img" aria-label={`Coinflip ${feeShare}%, Jackpot ${(100 - feeShare).toFixed(1)}%`}>
                <i style={{ width: `${feeShare}%`, background: COL_FLIP }} />
                <i style={{ width: `${100 - feeShare}%`, background: COL_JP }} />
              </div>
              <div className="adm-legend">
                <span>
                  <i style={{ background: COL_FLIP }} />
                  Coinflip <b>{sol(s.fees, 3)}</b>
                </span>
                <span>
                  <i style={{ background: COL_JP }} />
                  Jackpot <b>{sol(s.jp.fees, 3)}</b>
                </span>
              </div>
            </>
          )}
        </div>
        <div className="adm-tiles">
          <Tile label="Volume" value={<>◎ {sol(s.volume + s.jp.volume)}</>} sub="coinflip + jackpot" good={s.day.vol > 0n ? `+${sol(s.day.vol)} today ` : undefined} />
          <Tile label="Games played" value={s.games.toLocaleString()} sub={`${s.jp.rounds} jackpot rounds`} good={s.day.n ? `+${s.day.n} today ` : undefined} />
          <Tile label="Players" value={s.players.toLocaleString()} sub={Number.isFinite(s.first) ? `since ${new Date(s.first * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : 'all time'} />
          <Tile label="Open battles" value={live ? live.open : '…'} sub={live ? (live.open ? `◎ ${sol(live.openStake)} waiting` : 'lobby is empty') : ''} />
        </div>
      </div>

      {/* ---- audience ---- */}
      <section className="panel adm-card adm-people">
        <div className="adm-live">
          <span className="adm-live-dot" />
          <div>
            <div className="adm-label">Online now</div>
            <div className="adm-mid">{online.visitors}</div>
            <div className="adm-sub">visitors with the site open</div>
          </div>
        </div>
        <div>
          <div className="adm-label">Wallets online</div>
          <div className="adm-mid">{online.wallets + online.demo}</div>
          <div className="adm-sub">
            {online.wallets} real · {online.demo} demo
          </div>
        </div>
        <div>
          <div className="adm-label">Wallets connected, all time</div>
          <div className="adm-mid">{ws ? ws.total + ws.demo : '…'}</div>
          <div className="adm-sub">{ws ? `${ws.total} real · ${ws.demo} demo` : 'loading'}</div>
        </div>
        <div>
          <div className="adm-label">New wallets</div>
          <div className="adm-mid">{ws ? ws.new_24h : '…'}</div>
          <div className="adm-sub">{ws ? `today · ${ws.new_7d} this week` : ''}</div>
        </div>
        <div>
          <div className="adm-label">Active wallets</div>
          <div className="adm-mid">{ws ? ws.active_24h : '…'}</div>
          <div className="adm-sub">{ws ? `today · ${ws.active_7d} this week` : ''}</div>
        </div>
      </section>

      {/* ---- activity ---- */}
      <section className="panel adm-card">
        <SectionHead title="Games per day">
          <div className="adm-legend">
            <span>
              <i style={{ background: COL_FLIP }} />
              Coinflip
            </span>
            <span>
              <i style={{ background: COL_JP }} />
              Jackpot
            </span>
            <span className="adm-muted">last 14 days</span>
          </div>
        </SectionHead>
        <DailyChart days={s.daily} />
      </section>

      <div className="adm-split">
        {/* ---- wallets ---- */}
        <section className="panel adm-card">
          <SectionHead title="Wallets">
            <span className="adm-muted">{at ? `updated ${timeAgo(at / 1000) || 'just now'}` : 'loading'}</span>
            <button className="adm-btn ghost sm" onClick={() => void reload()}>
              Reload
            </button>
          </SectionHead>
          <div className="adm-wallets">
            {wallets.map((w) => {
              const v = bal[`${w.net}:${w.address}`];
              const h = health(w, v);
              const frac = h && typeof v === 'bigint' ? Math.min(1, toSol(v) / (toSol(w.warnBelow!) * 2)) : 0;
              return (
                <div className={`adm-wallet ${h ?? ''}`} key={`${w.net}:${w.address}`}>
                  <div className="adm-wallet-top">
                    <div className="adm-wallet-name">
                      <b>{w.label}</b>
                      <span>
                        <a href={explorerAddr(w.address, w.net)} target="_blank" rel="noreferrer">
                          {short(w.address)}
                        </a>
                        <span className={`adm-net ${w.net}`}>{w.net}</span>
                        {h && <span className={`adm-pill ${h}`}>{HEALTH_LABEL[h]}</span>}
                      </span>
                    </div>
                    <div className="adm-wallet-bal">
                      {v === undefined ? '…' : v === 'error' ? <span className="adm-muted">unavailable</span> : <>◎ {sol(v, 3)}</>}
                      {typeof v === 'bigint' && w.net === 'mainnet' && (
                        <small>
                          <Usd lamports={v} />
                        </small>
                      )}
                    </div>
                    {!w.fixed && (
                      <button className="adm-x" onClick={() => remove(w)} aria-label={`Stop tracking ${w.label}`} title="Stop tracking">
                        ×
                      </button>
                    )}
                  </div>
                  {h && (
                    <div className="adm-meter" title={`Warns below ${fmtSol(w.warnBelow!)} SOL`}>
                      <i className={h} style={{ width: `${Math.max(2, frac * 100)}%` }} />
                      <em style={{ left: '50%' }} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <form className="adm-add" onSubmit={add}>
            <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Add a wallet address" spellCheck={false} aria-label="Wallet address" />
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" maxLength={24} aria-label="Label" />
            <select value={net} onChange={(e) => setNet(e.target.value as Net)} aria-label="Network">
              <option value="mainnet">Mainnet</option>
              <option value="devnet">Devnet</option>
            </select>
            <button className="adm-btn" disabled={!addrOk || dupe}>
              Track
            </button>
          </form>
          <div className="adm-hint">{addr && !addrOk ? 'Not a valid Solana address.' : dupe ? 'Already tracked.' : 'Saved only in this browser, never in the site code. The line marks the warning level.'}</div>
        </section>

        {/* ---- Degen Bot ---- */}
        <section className="panel adm-card">
          <SectionHead title={HOUSE_NAME}>
            <span className="adm-muted">{s.house.games} games</span>
          </SectionHead>
          <div className="adm-bot">
            <div>
              <div className="adm-label">Profit / loss</div>
              <div className={`adm-mid ${s.house.pnl >= 0n ? 'pos' : 'neg'}`}>
                {s.house.pnl >= 0n ? '+' : ''}
                {sol(s.house.pnl, 3)} <small>SOL</small>
              </div>
            </div>
            <div>
              <div className="adm-label">Win rate</div>
              <div className="adm-mid">{s.house.games ? `${winRate.toFixed(0)}%` : '—'}</div>
              <div className="adm-meter thin" title="50% is a fair coin">
                <i className="neutral" style={{ width: `${winRate}%` }} />
                <em style={{ left: '50%' }} />
              </div>
              <div className="adm-sub">
                {s.house.wins} won · {s.house.games - s.house.wins} lost
              </div>
            </div>
          </div>
          <PnlChart pts={s.pnlLine} />
        </section>
      </div>

      <div className="adm-split">
        {/* ---- jackpot ---- */}
        <section className="panel adm-card">
          <SectionHead title="Jackpot" />
          <div className="adm-jp-now">
            <div>
              <div className="adm-label">In the pot now</div>
              <div className="adm-mid gold">◎ {live ? sol(live.jpTotal) : '…'}</div>
            </div>
            <div className="adm-jp-players">
              {live ? (
                <>
                  <b>{live.jpPlayers}</b> player{live.jpPlayers === 1 ? '' : 's'}
                  {live.jpRound !== null && <span>round #{live.jpRound.toString()}</span>}
                </>
              ) : (
                '…'
              )}
            </div>
          </div>
          <div className="adm-facts">
            <div>
              <span>Rounds</span>
              <b>{s.jp.rounds}</b>
            </div>
            <div>
              <span>Volume</span>
              <b>◎ {sol(s.jp.volume)}</b>
            </div>
            <div>
              <span>Biggest pot</span>
              <b>◎ {sol(s.jp.biggest)}</b>
            </div>
            <div>
              <span>Avg players</span>
              <b>{s.jp.rounds ? (s.jp.players / s.jp.rounds).toFixed(1) : '—'}</b>
            </div>
          </div>
        </section>

        {/* ---- top players ---- */}
        <section className="panel adm-card">
          <SectionHead title="Top players">
            <span className="adm-muted">SOL staked in coinflips</span>
          </SectionHead>
          {s.top.length === 0 ? (
            <div className="adm-empty">{scanning ? 'Reading history…' : 'No games yet.'}</div>
          ) : (
            <div className="adm-bars">
              {s.top.map(([a, p], i) => (
                <div key={a} className="adm-bar-row" title={`${p.games} games, ${p.wins} won`}>
                  <span className="adm-rank">{i + 1}</span>
                  <span className="adm-name">{name(a)}</span>
                  <span className="adm-bar">
                    <i style={{ width: `${Math.max(3, (toSol(p.volume) / toSol(topMax)) * 100)}%` }} />
                  </span>
                  <b>◎ {sol(p.volume)}</b>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ---- recent ---- */}
      <section className="panel adm-card">
        <SectionHead title="Recent activity" />
        {s.recent.length === 0 ? (
          <div className="adm-empty">{scanning ? 'Reading history…' : 'Nothing yet.'}</div>
        ) : (
          <div className="adm-feed">
            {s.recent.map((r) => (
              <a key={`${r.sig}-${r.kind}`} className="adm-feed-row" href={explorerTx(r.sig)} target="_blank" rel="noreferrer">
                <span className={`adm-kind ${r.kind}`}>{r.kind === 'flip' ? 'Coinflip' : r.kind === 'jackpot' ? 'Jackpot' : 'Refund'}</span>
                <span className="adm-name">
                  {name(r.who)} <span className="adm-muted">{r.kind === 'refund' ? 'refunded' : 'won'}</span>
                </span>
                <b>◎ {sol(r.amt)}</b>
                <span className="adm-muted adm-when">{timeAgo(r.t) || '—'}</span>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
