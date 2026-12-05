// The program's whole transaction history, cached in localStorage and topped up with only the new
// transactions. Shared by the admin dashboard, Top Wagers and the sidebar's luckiest win.
//
// Source: the server copy in Supabase (public.chain_tx, filled by the `history-sync` edge function)
// once it reaches back to the start; otherwise, or if Supabase is down, the browser reads the chain itself.
//
// Besides the result events (history.ts parseEvents) it keeps every enter_jackpot / leave_jackpot,
// because a jackpot round account is closed after payout: who staked how much only survives in its transactions.
import { type Address, type Signature, getBase58Encoder, getU64Decoder } from '@solana/kit';
import { useEffect, useSyncExternalStore } from 'react';
import { client } from './client';
import { CLUSTER, HOUSE_WALLET } from './config';
import {
  DEGENWILD_PROGRAM_ADDRESS,
  ENTER_JACKPOT_DISCRIMINATOR,
  LEAVE_JACKPOT_DISCRIMINATOR,
} from './generated';
import { LEGACY_ENTER_WHALE_JACKPOT_DISCRIMINATOR, LEGACY_LEAVE_WHALE_JACKPOT_DISCRIMINATOR } from './legacyIx';

/** Enter / leave instructions of either pot (Degen and Whale Mode use the same account order: player, state, round). */
const isEnter = (d: Uint8Array) => starts(d, ENTER_JACKPOT_DISCRIMINATOR) || starts(d, LEGACY_ENTER_WHALE_JACKPOT_DISCRIMINATOR);
const isLeave = (d: Uint8Array) => starts(d, LEAVE_JACKPOT_DISCRIMINATOR) || starts(d, LEGACY_LEAVE_WHALE_JACKPOT_DISCRIMINATOR);
import { type GameResult, type JackpotResult, parseEvents } from './history';
import { SUPABASE_KEY, SUPABASE_URL } from './chat';

const rpc = client.rpc;
const CACHE_KEY = 'dw-history-v3';
const OLD_KEYS = ['dw-admin-history-v1', 'dw-history-v2'];
const POLL_MS = 60_000;

/** One enter (amount set) or leave (amount undefined) in a jackpot round, ordered by slot then position. */
export type JackpotOp = { slot: number; i: number; round: Address; player: Address; amount?: bigint };

export type FullHistory = {
  cluster: string;
  newest?: Signature;
  oldest?: Signature;
  done: boolean;
  scanned: number;
  games: GameResult[];
  jackpots: JackpotResult[];
  jpOps: JackpotOp[];
  /** 'server' once filled from Supabase; then the browser never scans the chain itself. */
  source?: 'server' | 'client';
  /** Server mode: highest slot read so far, and the signatures already read at that slot. */
  serverSlot?: number;
  serverSigs?: string[];
};

const empty = (): FullHistory => ({ cluster: CLUSTER, done: false, scanned: 0, games: [], jackpots: [], jpOps: [] });
const replacer = (_: string, v: unknown) => (typeof v === 'bigint' ? { $b: v.toString() } : v);
const reviver = (_: string, v: unknown) => (v && typeof v === 'object' && '$b' in v ? BigInt((v as { $b: string }).$b) : v);

function load(): FullHistory {
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null', reviver) as FullHistory | null;
    return c && c.cluster === CLUSTER && Array.isArray(c.jpOps) ? c : empty();
  } catch {
    return empty();
  }
}
function save(c: FullHistory) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c, replacer));
  } catch {
    /* too big or blocked: rescans next visit */
  }
}

// ---------------------------------------------------------------- reading transactions

type SigInfo = { signature: Signature; err: unknown; blockTime: bigint | number | null; slot: bigint | number };
const b58 = getBase58Encoder();
const u64 = getU64Decoder();
const starts = (a: Uint8Array, d: ArrayLike<number>) => d.length <= a.length && Array.from(d).every((x, i) => a[i] === x);

async function readTxs(sigs: readonly SigInfo[]) {
  const ok = sigs.filter((s) => s.err === null);
  const out = { games: [] as GameResult[], jackpots: [] as JackpotResult[], jpOps: [] as JackpotOp[] };
  // A few at a time so the RPC doesn't rate-limit us.
  for (let i = 0; i < ok.length; i += 6) {
    await Promise.all(
      ok.slice(i, i + 6).map(async (s) => {
        try {
          const tx = await rpc
            .getTransaction(s.signature, { maxSupportedTransactionVersion: 1, encoding: 'json', commitment: 'confirmed' })
            .send();
          if (!tx) return;
          const ev = parseEvents(tx.meta?.logMessages ?? [], s.signature, s.blockTime === null ? null : Number(s.blockTime));
          out.games.push(...ev.games);
          out.jackpots.push(...ev.jackpots);
          const msg = tx.transaction.message;
          const keys: string[] = [...msg.accountKeys, ...(tx.meta?.loadedAddresses?.writable ?? []), ...(tx.meta?.loadedAddresses?.readonly ?? [])];
          msg.instructions.forEach((ix, n) => {
            if (keys[ix.programIdIndex] !== DEGENWILD_PROGRAM_ADDRESS) return;
            const data = new Uint8Array(b58.encode(ix.data));
            const base = { slot: Number(s.slot), i: n, player: keys[ix.accounts[0]] as Address, round: keys[ix.accounts[2]] as Address };
            if (isEnter(data)) out.jpOps.push({ ...base, amount: u64.decode(data, 8) });
            else if (isLeave(data)) out.jpOps.push(base);
          });
        } catch {
          /* skip this one */
        }
      }),
    );
  }
  return out;
}

const page = (opts: { limit: number; until?: Signature; before?: Signature }) =>
  rpc.getSignaturesForAddress(DEGENWILD_PROGRAM_ADDRESS, { ...opts, commitment: 'confirmed' }).send();

const byTimeDesc = <T extends { blockTime: number | null }>(a: T, b: T) => (b.blockTime ?? 0) - (a.blockTime ?? 0);

// ---------------------------------------------------------------- shared store

type State = { data: FullHistory; scanning: boolean; error: string | null };
let state: State | null = null;
const listeners = new Set<() => void>();
const get = () => (state ??= { data: load(), scanning: false, error: null });
const set = (patch: Partial<State>) => {
  state = { ...get(), ...patch };
  if (patch.data) save(patch.data);
  listeners.forEach((l) => l());
};
const merge = (c: FullHistory, got: Awaited<ReturnType<typeof readTxs>>): FullHistory => ({
  ...c,
  games: [...c.games, ...got.games].sort(byTimeDesc),
  jackpots: [...c.jackpots, ...got.jackpots].sort(byTimeDesc),
  jpOps: [...c.jpOps, ...got.jpOps],
});

// ---------------------------------------------------------------- server copy (Supabase)

type ChainRow = { signature: Signature; slot: number; block_time: number | null; logs: string[]; ixs: { d: string; a: [Address, Address] }[] };
const rest = async <T,>(path: string): Promise<T> => {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_KEY } });
  if (!res.ok) throw new Error(`history ${res.status}`);
  return res.json() as Promise<T>;
};

/** Reads new rows from the server copy. Returns false while the server copy isn't complete yet (or unreachable). */
async function serverRefresh(): Promise<boolean> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return false;
  // Nudge the server to fetch new transactions (it throttles itself); don't wait for it.
  void fetch(`${SUPABASE_URL}/functions/v1/history-sync`, { method: 'POST', headers: { apikey: SUPABASE_KEY } }).catch(() => {});
  const [st] = await rest<{ done: boolean }[]>('chain_sync?select=done');
  if (!st?.done) return false;

  // Switching from a browser-built cache: start over from the server copy.
  const c = get().data.source === 'server' ? get().data : { ...empty(), source: 'server' as const, done: true };
  const from = c.serverSlot ?? 0;
  const seen = new Set(c.serverSigs ?? []);
  const rows: ChainRow[] = [];
  const PAGE = 1000;
  for (let offset = 0; ; offset += PAGE) {
    const page = await rest<ChainRow[]>(`chain_tx?select=signature,slot,block_time,logs,ixs&slot=gte.${from}&order=slot.asc,signature.asc&limit=${PAGE}&offset=${offset}`);
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  const fresh = rows.filter((r) => !(r.slot === c.serverSlot && seen.has(r.signature)));
  if (!fresh.length) {
    if (get().data.source !== 'server') set({ data: c });
    return true;
  }
  const got = { games: [] as GameResult[], jackpots: [] as JackpotResult[], jpOps: [] as JackpotOp[] };
  for (const r of fresh) {
    const ev = parseEvents(r.logs, r.signature, r.block_time);
    got.games.push(...ev.games);
    got.jackpots.push(...ev.jackpots);
    r.ixs.forEach((ix, i) => {
      const data = new Uint8Array(b58.encode(ix.d));
      const base = { slot: r.slot, i, player: ix.a[0], round: ix.a[1] };
      if (isEnter(data)) got.jpOps.push({ ...base, amount: u64.decode(data, 8) });
      else if (isLeave(data)) got.jpOps.push(base);
    });
  }
  const top = rows[rows.length - 1].slot;
  set({
    data: {
      ...merge(c, got),
      source: 'server',
      done: true,
      scanned: c.scanned + fresh.length,
      serverSlot: top,
      serverSigs: rows.filter((r) => r.slot === top).map((r) => r.signature),
    },
  });
  return true;
}

let busy = false;
export async function refreshHistory() {
  if (busy) return;
  busy = true;
  set({ scanning: true, error: null });
  try {
    const fromServer = await serverRefresh().catch(() => false);
    // Once the cache came from the server, never fall back to a partial browser scan on a hiccup.
    if (!fromServer && get().data.source !== 'server') await clientScan();
  } catch (e) {
    set({ error: e instanceof Error ? e.message : 'Could not read history.' });
  } finally {
    busy = false;
    set({ scanning: false });
  }
}

/** Fallback: read the chain from this browser (the server copy is incomplete or unreachable). */
async function clientScan() {
  {
    // Newer than what we have.
    if (get().data.newest) {
      const fresh: SigInfo[] = [];
      let before: Signature | undefined;
      for (;;) {
        const sigs = await page({ limit: 100, until: get().data.newest, before });
        fresh.push(...sigs);
        if (sigs.length < 100) break;
        before = sigs[sigs.length - 1].signature;
      }
      if (fresh.length) {
        const c = get().data;
        set({ data: { ...merge(c, await readTxs(fresh)), newest: fresh[0].signature, scanned: c.scanned + fresh.length } });
      }
    }
    // Older, back to the start of the program's history.
    while (!get().data.done) {
      const c = get().data;
      const sigs = await page({ limit: 100, before: c.oldest });
      if (!sigs.length) {
        set({ data: { ...c, done: true } });
        break;
      }
      const got = await readTxs(sigs);
      const now = get().data;
      set({
        data: {
          ...merge(now, got),
          newest: now.newest ?? sigs[0].signature,
          oldest: sigs[sigs.length - 1].signature,
          done: sigs.length < 100,
          scanned: now.scanned + sigs.length,
        },
      });
    }
  }
}

export function rescanHistory() {
  if (busy) return;
  set({ data: empty() });
  void refreshHistory();
}

let timer = 0;
/** Full history; starts reading on first use and keeps polling while any page uses it. */
export function useFullHistory(opts: { delayMs?: number } = {}) {
  const s = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    get,
  );
  useEffect(() => {
    // Widgets on every page wait a moment so the lobby's own reads go first.
    const start = window.setTimeout(() => {
      void refreshHistory();
      if (!timer) timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') void refreshHistory();
      }, POLL_MS);
    }, opts.delayMs ?? 0);
    return () => {
      window.clearTimeout(start);
      // Stop polling once nobody is looking (the store's own listener set is empty after unmount).
      window.setTimeout(() => {
        if (listeners.size === 0 && timer) {
          window.clearInterval(timer);
          timer = 0;
        }
      }, 0);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...s, refresh: refreshHistory, rescan: rescanHistory };
}

// ---------------------------------------------------------------- wagers

export type Game = 'flip' | 'jackpot';
/** One player's stake in one finished game. */
export type Wager = { player: Address; game: Game; amount: bigint; t: number | null; won: boolean; prize: bigint; opponent?: Address };

/** Every stake in a settled coinflip or a settled jackpot round (refunded games and left rounds don't count). */
export function wagersOf(h: FullHistory): Wager[] {
  const out: Wager[] = [];
  for (const g of h.games) {
    if (g.kind !== 'settled') continue;
    const stake = (g.payout + g.fee) / 2n;
    for (const [p, o] of [[g.creator, g.opponent], [g.opponent, g.creator]] as const)
      out.push({ player: p, opponent: o, game: 'flip', amount: stake, t: g.blockTime, won: g.winner === p, prize: g.winner === p ? g.payout : 0n });
  }
  const rounds = jackpotStakes(h);
  for (const j of h.jackpots) {
    for (const [p, amount] of rounds.get(j.round) ?? []) {
      out.push({ player: p, game: 'jackpot', amount, t: j.blockTime, won: j.winner === p, prize: j.winner === p ? j.payout : 0n });
    }
  }
  return out;
}

/** Who staked how much in each jackpot round (by round address), from the enter/leave instructions. */
export function jackpotStakes(h: FullHistory): Map<string, Map<Address, bigint>> {
  const rounds = new Map<string, Map<Address, bigint>>();
  for (const op of [...h.jpOps].sort((a, b) => a.slot - b.slot || a.i - b.i)) {
    const r = rounds.get(op.round) ?? new Map<Address, bigint>();
    rounds.set(op.round, r);
    if (op.amount === undefined) r.delete(op.player);
    else r.set(op.player, (r.get(op.player) ?? 0n) + op.amount);
  }
  return rounds;
}

export type LuckyWin = { roundId: bigint; winner: Address; stake: bigint; total: bigint; payout: bigint; chance: number; t: number | null; result: JackpotResult };

/** The settled jackpot since `since` (unix s) whose winner had the smallest chance; ties go to the bigger pot. */
export function luckiestWin(h: FullHistory, since: number): LuckyWin | null {
  const rounds = jackpotStakes(h);
  let best: LuckyWin | null = null;
  for (const j of h.jackpots) {
    if ((j.blockTime ?? 0) < since || j.players < 2 || j.total === 0n) continue;
    const stake = rounds.get(j.round)?.get(j.winner);
    if (!stake) continue; // entries not read (yet)
    const chance = Number((stake * 1_000_000n) / j.total) / 10_000; // percent
    if (!best || chance < best.chance || (chance === best.chance && j.total > best.total)) {
      best = { roundId: j.roundId, winner: j.winner, stake, total: j.total, payout: j.payout, chance, t: j.blockTime, result: j };
    }
  }
  return best;
}

export type WagerTotals = { player: Address; total: bigint; flip: bigint; jackpot: bigint; games: number; wins: number; won: bigint };

/**
 * Per-player totals, biggest total first. The house (Degen Bot) is left out.
 * `capPerOpponent` (lamports): coinflip wagers against the same opponent only count up to this much (oldest games
 * first), so two wallets flipping each other can't farm volume. Jackpot entries are not capped.
 */
export function rankWagers(wagers: Wager[], filter: { game?: Game; since?: number; capPerOpponent?: bigint } = {}): WagerTotals[] {
  const by = new Map<Address, WagerTotals>();
  const pair = new Map<string, bigint>(); // "player>opponent" -> counted so far
  const list = filter.capPerOpponent === undefined ? wagers : [...wagers].sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
  for (const w of list) {
    if (w.player === HOUSE_WALLET) continue;
    if (filter.game && w.game !== filter.game) continue;
    if (filter.since && (w.t ?? 0) < filter.since) continue;
    let amount = w.amount;
    if (filter.capPerOpponent !== undefined && w.game === 'flip' && w.opponent) {
      const key = `${w.player}>${w.opponent}`;
      const used = pair.get(key) ?? 0n;
      amount = w.amount < filter.capPerOpponent - used ? w.amount : filter.capPerOpponent - used;
      if (amount < 0n) amount = 0n;
      pair.set(key, used + amount);
    }
    const s = by.get(w.player) ?? { player: w.player, total: 0n, flip: 0n, jackpot: 0n, games: 0, wins: 0, won: 0n };
    s.total += amount;
    s[w.game] += amount;
    s.games++;
    if (w.won) {
      s.wins++;
      s.won += w.prize;
    }
    by.set(w.player, s);
  }
  return [...by.values()].sort((a, b) => (b.total > a.total ? 1 : b.total < a.total ? -1 : b.games - a.games));
}
