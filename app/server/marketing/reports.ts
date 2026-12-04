// Growth Analyst numbers. Platform usage comes ONLY from on-chain results (public.chain_tx), excluding Degen Bot and
// the devnet demo players. Token trading is NOT platform usage and is reported separately (holders) or not at all.
import type { Signature } from '@solana/kit';
import { parseEvents } from '../../src/history.ts';
import { isEnter } from './events.ts';
import type { Store } from './store.ts';

export type Report = {
  period: 'day' | 'week';
  from: string;
  to: string;
  cluster: 'devnet' | 'mainnet';
  platform: {
    activePlayers: number;
    newPlayers: number;
    returningPlayers: number;
    battles: number;
    battlesVsBot: number;
    refunds: number;
    jackpotRounds: number;
    whaleRounds: number;
    avgPlayersPerRound: number;
    wageredSol: number;
    feesSol: number;
  };
  discord: { members: number; online: number } | null;
  posts: { published: number; failed: number; manual: number; waitingApproval: number; byCategory: Record<string, number> };
  x: Record<string, number> | null;
  notes: string[];
};

const s = (l: bigint) => Math.round((Number(l) / 1e9) * 1000) / 1000;

export async function buildReport(
  store: Store,
  period: 'day' | 'week',
  start: Date,
  cluster: 'devnet' | 'mainnet',
  extras: { discord: { members: number; online: number } | null; x: Record<string, number> | null },
): Promise<Report> {
  const end = new Date(start.getTime() + (period === 'day' ? 1 : 7) * 86_400_000);
  const from = Math.floor(start.getTime() / 1000);
  const to = Math.floor(end.getTime() / 1000);
  const bots = await store.botWallets();
  const seenBefore = (await store.getState<string[]>('players-seen')) ?? [];
  const before = new Set(seenBefore);
  const rows = await store.chainTxBetween(from, to);
  const active = new Set<string>();
  const days = new Map<string, Set<string>>();
  const touch = (a: string, t: number | null) => {
    if (bots.has(a)) return;
    active.add(a);
    const d = t ? new Date(t * 1000).toISOString().slice(0, 10) : '?';
    days.set(a, (days.get(a) ?? new Set()).add(d));
  };
  let battles = 0, battlesVsBot = 0, refunds = 0, rounds = 0, whale = 0, roundPlayers = 0;
  let wagered = 0n, fees = 0n;
  for (const r of rows) {
    const ev = parseEvents(r.logs ?? [], r.signature as Signature, r.block_time);
    for (const g of ev.games) {
      const real = [g.creator, g.opponent].filter((a) => !bots.has(a));
      if (!real.length) continue;
      if (g.kind === 'refunded') {
        refunds++;
        continue;
      }
      battles++;
      if (real.length === 1) battlesVsBot++;
      // count only the real players' stakes
      wagered += ((g.payout + g.fee) / 2n) * BigInt(real.length);
      fees += g.fee;
      for (const a of real) touch(a, g.blockTime);
    }
    for (const j of ev.jackpots) {
      rounds++;
      if (j.mode === 'whale') whale++;
      roundPlayers += j.players;
      fees += j.fee;
      wagered += j.total; // includes bot stakes in the same round: noted below
    }
    for (const ix of (r.ixs as { d?: string; a?: string[] }[] | null) ?? []) if (ix?.a?.[0] && ix.d && isEnter(ix.d)) touch(ix.a[0], r.block_time);
  }
  const newPlayers = [...active].filter((a) => !before.has(a)).length;
  const returning = [...active].filter((a) => before.has(a) || (days.get(a)?.size ?? 0) > 1).length;
  if (period === 'day') await store.setState('players-seen', [...new Set([...seenBefore, ...active])]);

  const posts = await store.listPosts({ since: start, limit: 1000 });
  const inPeriod = posts.filter((p) => Date.parse(p.created_at) < end.getTime());
  const byCategory: Record<string, number> = {};
  for (const p of inPeriod.filter((x) => x.status === 'published')) byCategory[p.category] = (byCategory[p.category] ?? 0) + 1;

  const notes: string[] = [];
  if (cluster === 'devnet') notes.push('Devnet: SOL here is free test SOL. Read it as interest, not revenue.');
  if (rounds) notes.push('Jackpot SOL wagered includes Degen Bot / demo stakes in the same rounds.');
  if (!extras.x) notes.push('X numbers: not available (needs Buffer connected; metrics update once a day).');

  return {
    period,
    from: start.toISOString(),
    to: end.toISOString(),
    cluster,
    platform: {
      activePlayers: active.size,
      newPlayers,
      returningPlayers: returning,
      battles,
      battlesVsBot,
      refunds,
      jackpotRounds: rounds,
      whaleRounds: whale,
      avgPlayersPerRound: rounds ? Math.round((roundPlayers / rounds) * 10) / 10 : 0,
      wageredSol: s(wagered),
      feesSol: s(fees),
    },
    discord: extras.discord,
    posts: {
      published: inPeriod.filter((p) => p.status === 'published').length,
      failed: inPeriod.filter((p) => p.status === 'failed').length,
      manual: inPeriod.filter((p) => p.status === 'manual').length,
      waitingApproval: inPeriod.filter((p) => p.status === 'needs_approval').length,
      byCategory,
    },
    x: extras.x,
    notes,
  };
}

export function reportText(r: Report): string {
  const p = r.platform;
  const label = r.period === 'day' ? `Daily report ${r.from.slice(0, 10)}` : `Weekly report ${r.from.slice(0, 10)} to ${r.to.slice(0, 10)}`;
  return [
    `**${label}** (${r.cluster})`,
    `Players: ${p.activePlayers} active, ${p.newPlayers} new, ${p.returningPlayers} returning`,
    `Coinflip: ${p.battles} battles (${p.battlesVsBot} vs Degen Bot), ${p.refunds} refunds`,
    `Jackpot: ${p.jackpotRounds} rounds (${p.whaleRounds} Whale), ${p.avgPlayersPerRound} players per round`,
    `Wagered ${p.wageredSol} SOL, fees ${p.feesSol} SOL`,
    r.discord ? `Discord: ${r.discord.members} members, ${r.discord.online} online` : 'Discord: n/a',
    `Posts: ${r.posts.published} published, ${r.posts.manual} waiting to be posted by hand, ${r.posts.waitingApproval} waiting approval, ${r.posts.failed} failed`,
    ...r.notes.map((n) => `_${n}_`),
  ].join('\n');
}
