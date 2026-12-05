// Event-driven drafts: reads new rows of public.chain_tx (the server copy of the program's history, synced every 30 s)
// and turns verified on-chain results into post drafts. Only real players count: Degen Bot (house) and the devnet demo
// players are excluded. Players are named by their on-chain username, else a shortened address (never the full one).
import { type Signature, getBase58Encoder } from '@solana/kit';
import { ENTER_JACKPOT_DISCRIMINATOR } from '../../src/generated/index.ts';
import { LEGACY_ENTER_WHALE_JACKPOT_DISCRIMINATOR } from '../../src/legacyIx.ts';
import { type GameResult, type JackpotResult, parseEvents } from '../../src/history.ts';
import type { NewPost, Store } from './store.ts';

export type EventConfig = {
  bigJackpotSol: number;
  bigFlipSol: number;
  /** max event posts per UTC day, per platform (avoid spam) */
  dailyCap: { x: number; discord: number };
  site: string;
  /** devnet wording until the switch */
  cluster: 'devnet' | 'mainnet';
};
export const DEFAULT_EVENTS: EventConfig = {
  bigJackpotSol: 1,
  bigFlipSol: 1,
  dailyCap: { x: 3, discord: 8 },
  site: 'https://www.degenwild.app',
  cluster: 'devnet',
};
const MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

type Counters = { slot: number; battles: number; rounds: number; players: string[]; ready: boolean };
/** rank: pot size in SOL, so the daily cap keeps the biggest highlights */
export type Draft = Omit<NewPost, 'status' | 'sensitive'> & { rank?: number };

const b58 = getBase58Encoder();
const starts = (a: Uint8Array, d: ArrayLike<number>) => d.length <= a.length && Array.from(d).every((x, i) => a[i] === x);
export const isEnter = (d58: string) => {
  try {
    const d = new Uint8Array(b58.encode(d58));
    return starts(d, ENTER_JACKPOT_DISCRIMINATOR) || starts(d, LEGACY_ENTER_WHALE_JACKPOT_DISCRIMINATOR);
  } catch {
    return false;
  }
};
const sol = (l: bigint) => (Number(l) / 1e9).toFixed(2).replace(/\.00$/, '');
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
/** pick a template variant from the signature, so the wording rotates but stays stable for the same event */
const pick = <T>(sig: string, list: T[]) => list[[...sig].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];

export async function scanEvents(store: Store, cfg: EventConfig, nameOf: (a: string) => Promise<string>, maxPages = 5): Promise<Draft[]> {
  const bots = await store.botWallets();
  let c = await store.getState<Counters>('events');
  c ??= { slot: 0, battles: 0, rounds: 0, players: [], ready: false };
  // until the scanner has caught up with the whole history it only counts (no drafts for old events)
  const first = !c.ready;
  const players = new Set(c.players);
  const drafts: Draft[] = [];
  const label = cfg.cluster === 'devnet' ? 'Devnet arena, free to play.' : '';

  for (let page = 0; page < maxPages; page++) {
    const rows = await store.chainTxAfter(c.slot, 1000);
    if (rows.length < 1000) c.ready = true;
    if (!rows.length) break;
    for (const row of rows) {
      c.slot = Math.max(c.slot, row.slot);
      const { games, jackpots } = parseEvents(row.logs ?? [], row.signature as Signature, row.block_time);
      for (const g of games) {
        if (g.kind !== 'settled') continue;
        const real = [g.creator, g.opponent].filter((a) => !bots.has(a));
        if (!real.length) continue; // bot vs bot
        c.battles++;
        for (const a of real) players.add(a);
        if (!first) drafts.push(...(await flipDraft(g, cfg, nameOf, bots, label)));
        if (!first) drafts.push(...milestone('battles', c.battles - 1, c.battles, cfg, label));
      }
      for (const j of jackpots) {
        c.rounds++;
        if (!first) drafts.push(...(await jackpotDraft(j, cfg, nameOf, bots, label)));
        if (!first) drafts.push(...milestone('rounds', c.rounds - 1, c.rounds, cfg, label));
      }
      // jackpot entrants: enter_jackpot instructions carry the player as account 0 (see wagersOf in fullHistory.ts)
      for (const ix of (row.ixs as { d?: string; a?: string[] }[] | null) ?? []) {
        const p = ix?.a?.[0];
        if (p && ix.d && isEnter(ix.d) && !bots.has(p)) players.add(p);
      }
    }
    const before = c.players.length;
    if (!first) drafts.push(...milestone('players', before, players.size, cfg, label));
    c.players = [...players];
    if (rows.length < 1000) break;
  }
  await store.setState('events', c);
  if (first && c.ready) await store.log('info', 'events-init', { slot: c.slot, battles: c.battles, rounds: c.rounds, players: players.size });
  return drafts;
}

async function flipDraft(g: Extract<GameResult, { kind: 'settled' }>, cfg: EventConfig, nameOf: (a: string) => Promise<string>, bots: Set<string>, label: string): Promise<Draft[]> {
  const pot = g.payout + g.fee;
  if (Number(pot) / 1e9 < cfg.bigFlipSol || bots.has(g.winner)) return [];
  const loser = g.winner === g.creator ? g.opponent : g.creator;
  const w = await nameOf(g.winner);
  const l = bots.has(loser) ? 'Degen Bot' : await nameOf(loser);
  const side = g.coin ? 'TAILS' : 'HEADS';
  const link = `${cfg.site}/w/${g.signature}`;
  const x = pick(g.signature, [
    `${w} called it. ${sol(pot)} SOL coinflip vs ${l}, landed ${side}, winner takes the pot.\n\n${label}\n${link}`,
    `One flip. ${sol(pot)} SOL on the line. ${w} walks away with all of it.\n\n${label} Your call next:\n${link}`,
    `${side}. ${w} takes a ${sol(pot)} SOL battle off ${l}.\n\nEvery flip on-chain, every result provable. ${label}\n${link}`,
  ]);
  const d = `**Big flip.** ${w} won a ${sol(pot)} SOL coinflip vs ${l} (landed ${side}). ${label}\n${link}`;
  return [
    { platform: 'discord', target: 'wins', category: 'gameplay', parts: [{ text: d }], scheduled_at: new Date().toISOString(), dedupe_key: `flip:${g.signature}:discord`, source: 'event:big-flip', rank: Number(pot) / 1e9 },
    { platform: 'x', target: null, category: 'gameplay', parts: [{ text: x }], scheduled_at: new Date().toISOString(), dedupe_key: `flip:${g.signature}:x`, source: 'event:big-flip', rank: Number(pot) / 1e9 },
  ];
}

async function jackpotDraft(j: JackpotResult, cfg: EventConfig, nameOf: (a: string) => Promise<string>, bots: Set<string>, label: string): Promise<Draft[]> {
  if (Number(j.total) / 1e9 < cfg.bigJackpotSol || bots.has(j.winner)) return [];
  const w = await nameOf(j.winner);
  const pot = j.mode === 'whale' ? 'Whale' : 'Degen';
  const link = `${cfg.site}/w/${j.signature}`;
  const x = pick(j.signature, [
    `${j.players} players. One winner. ${w} takes the ${pot} jackpot: ${sol(j.total)} SOL.\n\n${label}\n${link}`,
    `The wheel stopped on ${w}. ${sol(j.total)} SOL ${pot} pot, round #${j.roundId}.\n\n${label} Spin in:\n${link}`,
    `${w} just ate the whole ${pot} pot. ${sol(j.total)} SOL from ${j.players} players, decided by on-chain randomness.\n\n${label}\n${link}`,
  ]);
  const d = `**Jackpot hit.** ${w} took the ${pot} pot: ${sol(j.total)} SOL from ${j.players} players (round #${j.roundId}). ${label}\n${link}`;
  return [
    { platform: 'discord', target: 'wins', category: 'gameplay', parts: [{ text: d }], scheduled_at: new Date().toISOString(), dedupe_key: `jackpot:${j.signature}:discord`, source: 'event:big-jackpot', rank: Number(j.total) / 1e9 },
    { platform: 'x', target: null, category: 'gameplay', parts: [{ text: x }], scheduled_at: new Date().toISOString(), dedupe_key: `jackpot:${j.signature}:x`, source: 'event:big-jackpot', rank: Number(j.total) / 1e9 },
  ];
}

function milestone(kind: 'battles' | 'rounds' | 'players', before: number, after: number, cfg: EventConfig, label: string): Draft[] {
  const hit = MILESTONES.filter((m) => before < m && after >= m).pop();
  if (!hit) return [];
  const n = hit.toLocaleString('en-US');
  const text = {
    battles: `${n} coinflip battles settled on DegenWild. Every stake, flip and payout on-chain. ${label}\n${cfg.site}`,
    rounds: `${n} jackpot rounds spun. ${n} winners took the whole pot. ${label}\n${cfg.site}`,
    players: `${n} players have stepped into the DegenWild arena. ${label} Pull up:\n${cfg.site}`,
  }[kind];
  return (['discord', 'x'] as const).map((platform) => ({
    platform,
    target: platform === 'discord' ? 'announcements' : null,
    category: 'community',
    parts: [{ text }],
    scheduled_at: new Date().toISOString(),
    dedupe_key: `milestone:${kind}:${hit}:${platform}`,
    source: `event:milestone`,
  }));
}

export { short };
