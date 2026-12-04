// Vercel function: devnet demo players. 30 automated wallets keep the arena busy so a visitor sees it working:
// 2 to 4 open coinflips at all times and a jackpot round that never stops. Devnet only, disclosed in the FAQ,
// switched on/off from #admin (site_settings.demo_players) and refused on a mainnet RPC.
//
// Open pages POST every ~15 s. Each call:
//   1. keeps the books: every demo wallet holds FLOAT SOL. Winnings above it go straight back to the house,
//      wallets that lost are topped up from the house (batched, a few transactions at most),
//   2. moves due demo games along (jackpot draw/payout, coinflip payouts) via the existing keepers,
//   3. does up to two game actions: one for the jackpot, one for coinflips (about 1 in 3 demo flips is joined by
//      Degen Bot, the house wallet, instead of another demo wallet). Bets are 0.05 to 0.25 SOL: mostly round amounts, sometimes odd cents (2 decimals max).
// The 3.5% fee is taken by the program like on any game and lands in the platform treasury.
//
// The wallets are derived from the house key (no extra secrets) and appear as plain addresses.
//
//   POST /api/demo   -> { message, actions, active }   (active = demo wallets that played in the last 20 min, shown as online in chat)
//   GET  /api/demo   -> { enabled, house, float, wallets: [{ address, lamports }] }   (public, for #admin stats)
//
// Env: FAUCET_SECRET_KEY (house wallet), FAUCET_RPC_URL (private devnet RPC).
import {
  AccountRole,
  type Address,
  type Instruction,
  type KeyPairSigner,
  address,
  createClient,
  createKeyPairSignerFromBytes,
  createKeyPairSignerFromPrivateKeyBytes,
  getU32Encoder,
  getU64Encoder,
} from '@solana/kit';
import { solanaRpc } from '@solana/kit-plugin-rpc';
import { signer } from '@solana/kit-plugin-signer';
import { type BattleView, buildCreate, buildEnterJackpot, buildJoin, describeError, fetchAllBattles, fetchJackpot } from '../src/chain.ts';
import { BattleStatus, JackpotStatus } from '../src/generated/index.ts';
import { POST as jackpotKeeper } from './jackpot.ts';
import { POST as settleKeeper } from './settle.ts';

const RPC_URL = process.env.FAUCET_RPC_URL ?? 'https://api.devnet.solana.com';
const SUPABASE_URL = 'https://qotqwwthqdkarnvymxfy.supabase.co'; // = src/chat.ts
const SUPABASE_KEY = 'sb_publishable_h_Lw-h0OKGHDLhu9LvpVSA_VOX4jurl'; // public read key, = src/chat.ts

export const DEMO_WALLETS = 30;
const SOL = 1_000_000_000n;
const sol = (n: number) => BigInt(Math.round(n * 1e9));
/** Every demo wallet holds FLOAT. Below NEED it gets topped back up; above FLOAT + DUST the rest goes to the house. */
const FLOAT = sol(0.3);
const NEED = sol(0.27); // biggest bet (0.25) + room for fees and rent
const DUST = sol(0.005);
const HOUSE_KEEP = 6n * SOL;
/** Same pause as server/house.ts (HOUSE_PAUSED_UNTIL, set at the mainnet switch to +48 h): Degen Bot joins nothing before it. */
const housePaused = () => Date.now() < (Date.parse(process.env.HOUSE_PAUSED_UNTIL ?? '') || 0);
const MIN_BET = 5n; // in 0.01 SOL
const MAX_BET = 25n;
const MAX_OPEN = 4; // at rush hour; fewer when it's quiet
const HOUSE_JOIN_MAX = SOL / 2n; // Degen Bot joins real players' battles up to 0.5 SOL (same limit as the Play house button)
const JACKPOT_MAX_PLAYERS = 30;
/** One pass per instance at most this often; pages poll every ~15 s. */
const MIN_GAP_MS = 10_000;
const PER_TX_SIGNED = 8; // transfers signed by demo wallets per transaction (signatures take space)
const PER_TX_HOUSE = 15; // transfers from the house per transaction
let busyUntil = 0;
let lastRunAt = 0;
let enabledCache = { at: 0, on: true };
/** Jackpot pacing (per instance): when the pot went empty / got its first player, and how long to wait. */
let jpIdle = { since: 0, wait: 0 };
let jpLone = { round: -1n, since: 0, wait: 0 };
/** When this instance last opened a demo coinflip, and how long to wait before the next one. */
let lastCreateAt = 0;
let createGapMs = 0;
/** Demo wallets that played in the last ACTIVE_WINDOW_MS (public.demo_activity): the chat counts them as online. */
let active = 0;
let activeAt = 0; // when `active` was last read from the shared table
const ACTIVE_WINDOW_MS = 20 * 60_000;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const SYSTEM_PROGRAM = address('11111111111111111111111111111111');
const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
const chance = (p: number) => Math.random() < p;
const ROUND_BETS = [0.05, 0.1, 0.15, 0.2, 0.25].map(sol);
/** A bet between 0.05 and 0.25 SOL: 70% a round amount (0.05, 0.10, ... 0.25), 30% any other cent amount (like 0.13). */
const randomBet = (): bigint =>
  chance(0.7) ? pick(ROUND_BETS) : (MIN_BET + BigInt(Math.floor(Math.random() * Number(MAX_BET - MIN_BET + 1n)))) * 10_000_000n;
/** battleId = Date.now() * 1000 + rand (see buildCreate), so it tells when the battle was opened. */
const ageMs = (b: BattleView) => Date.now() - Number(b.battleId / 1000n);
/** How long a demo battle waits before another demo wallet joins it: 90 to 150 s, fixed per battle. */
const joinAfterMs = (b: BattleView) => 90_000 + Number(b.battleId % 61n) * 1000;
const between = (a: number, b: number) => a + Math.random() * (b - a);
/** A real player's battle gets joined after 20-60 s, fixed per battle. */
const realJoinAfterMs = (b: BattleView) => 20_000 + Number(b.battleId % 41n) * 1000;
/** How many players a jackpot round fills up to, fixed per round so every server instance agrees:
 *  2 (30%), 3 (25%), 4 (15%), 5-6 (15%), 7-10 (15%). Real players come on top. */
/**
 * How busy the arena "is" right now, 0.2 (dead of night) to 1 (rush hour). Follows the time of day in UTC (quiet in
 * the early morning, busy in the evening for Europe and the US) and drifts on its own over 30-90 minute stretches,
 * so no two days look the same. Every pacing knob below scales with it.
 */
const HOURLY = [0.55, 0.45, 0.35, 0.3, 0.25, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.9, 1, 1, 1, 0.95, 0.85, 0.7];
export function intensity(now = Date.now()): number {
  const h = (now / 3_600_000) % 24;
  const i = Math.floor(h);
  const base = HOURLY[i] + (HOURLY[(i + 1) % 24] - HOURLY[i]) * (h - i);
  const m = now / 60_000;
  const drift = 0.8 + 0.12 * Math.sin(m / 9.5) + 0.08 * Math.sin(m / 23 + 1.3) + 0.06 * Math.sin(m / 4.1 + 0.7);
  return Math.min(1, Math.max(0.2, base * drift + 0.05));
}

function roundTarget(roundId: bigint, level = intensity()): number {
  return Math.max(2, Math.round(baseTarget(roundId) * (0.5 + 0.6 * level)));
}
function baseTarget(roundId: bigint): number {
  const r = Number((roundId * 2654435761n + 97n) % 1000n) / 1000;
  if (r < 0.3) return 2;
  if (r < 0.55) return 3;
  if (r < 0.7) return 4;
  if (r < 0.85) return 5 + Math.floor((r - 0.7) / 0.075);
  return 7 + Math.floor((r - 0.85) / 0.0375);
}
const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Demo wallet i: a fixed key derived from the house key, so the addresses never change. */
export async function demoWallets(houseKey: Uint8Array): Promise<KeyPairSigner[]> {
  const out: KeyPairSigner[] = [];
  for (let i = 0; i < DEMO_WALLETS; i++) {
    const tag = new TextEncoder().encode(`degenwild-demo-v1:${i}:`);
    const seed = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...tag, ...houseKey])));
    out.push(await createKeyPairSignerFromPrivateKeyBytes(seed));
  }
  return out;
}

function transferIx(from: KeyPairSigner, to: Address, lamports: bigint): Instruction {
  const data = new Uint8Array(12);
  data.set(getU32Encoder().encode(2), 0); // SystemInstruction::Transfer
  data.set(getU64Encoder().encode(lamports), 4);
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: from.address, role: AccountRole.WRITABLE_SIGNER, signer: from } as never,
      { address: to, role: AccountRole.WRITABLE },
    ],
    data,
  };
}

const clientFor = (s: KeyPairSigner) => createClient().use(signer(s)).use(solanaRpc({ rpcUrl: RPC_URL, transactionConfig: { version: 0 } }));

/** The #admin switch (public.site_settings.demo_players), re-read every 30 s. Defaults to on if unreadable. */
async function enabled(): Promise<boolean> {
  if (Date.now() - enabledCache.at < 30_000) return enabledCache.on;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/site_settings?id=eq.1&select=demo_players`, { headers: { apikey: SUPABASE_KEY } });
    const [row] = (await r.json()) as { demo_players?: boolean }[];
    enabledCache = { at: Date.now(), on: row?.demo_players !== false };
  } catch {
    enabledCache = { at: Date.now(), on: enabledCache.on };
  }
  return enabledCache.on;
}

/** Stamp these demo wallets as active now, then count the ones active in the last 20 min. Null if unavailable. */
async function recordActivity(addrs: string[]): Promise<number | null> {
  if (!SERVICE_KEY) return null;
  const h = { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}`, 'content-type': 'application/json' };
  try {
    if (addrs.length) {
      const now = new Date().toISOString();
      await fetch(`${SUPABASE_URL}/rest/v1/demo_activity`, {
        method: 'POST',
        headers: { ...h, prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(addrs.map((address) => ({ address, last_at: now }))),
      });
    }
    const since = new Date(Date.now() - ACTIVE_WINDOW_MS).toISOString();
    const r = await fetch(`${SUPABASE_URL}/rest/v1/demo_activity?select=address&last_at=gte.${encodeURIComponent(since)}`, { headers: h });
    if (!r.ok) return null;
    return ((await r.json()) as unknown[]).length;
  } catch {
    return null;
  }
}

async function setup() {
  const secret = process.env.FAUCET_SECRET_KEY;
  if (!secret) return null;
  const houseKey = new Uint8Array(JSON.parse(secret) as number[]);
  const house = await createKeyPairSignerFromBytes(houseKey);
  return { house, demos: await demoWallets(houseKey) };
}

async function balances(rpc: Awaited<ReturnType<typeof clientFor>>['rpc'], addrs: Address[]): Promise<bigint[]> {
  const out: bigint[] = [];
  for (const part of chunks(addrs, 100)) {
    const { value } = await rpc.getMultipleAccounts(part, { commitment: 'confirmed', encoding: 'base64' }).send();
    out.push(...value.map((a) => a?.lamports ?? 0n));
  }
  return out;
}

export async function GET(): Promise<Response> {
  try {
    const s = await setup();
    if (!s) return reply(503, { error: 'Not set up.' });
    const c = await clientFor(s.house);
    const bals = await balances(c.rpc, s.demos.map((d) => d.address));
    return reply(200, {
      enabled: await enabled(),
      devnet: !/mainnet/i.test(RPC_URL),
      house: s.house.address,
      float: Number(FLOAT),
      wallets: s.demos.map((d, i) => ({ address: d.address, lamports: Number(bals[i]) })),
    });
  } catch (e) {
    return reply(500, { error: describeError(e) });
  }
}

export async function POST(): Promise<Response> {
  if (/mainnet/i.test(RPC_URL)) return reply(403, { message: 'Devnet only.' });
  if (!(await enabled())) return reply(200, { message: 'Demo players are off.', actions: ['off'], active: 0 });
  if (Date.now() < busyUntil || Date.now() - lastRunAt < MIN_GAP_MS) {
    // Several instances run at once: one that hasn't done a pass lately re-reads the shared count instead of a stale one.
    if (Date.now() - activeAt > 30_000) {
      const n = await recordActivity([]);
      if (n !== null) {
        active = n;
        activeAt = Date.now();
      }
    }
    return reply(200, { message: 'Resting.', actions: ['rest'], active });
  }
  busyUntil = Date.now() + 40_000;
  lastRunAt = Date.now();
  const actions: string[] = [];

  try {
    const s = await setup();
    if (!s) return reply(503, { message: 'Not set up.' });
    const { house, demos } = s;
    const hc = await clientFor(house);
    const isDemo = new Set<string>(demos.map((d) => d.address));

    // 1. Books: winnings back to the house, losers topped up (batched).
    const [houseBal, ...bals] = await balances(hc.rpc, [house.address, ...demos.map((d) => d.address)]);
    const bal = new Map(demos.map((d, i) => [d.address as string, bals[i]]));
    const rich = demos.filter((d) => bal.get(d.address)! > FLOAT + DUST);
    for (const part of chunks(rich, PER_TX_SIGNED)) {
      try {
        await hc.sendTransaction(part.map((d) => transferIx(d, house.address, bal.get(d.address)! - FLOAT)));
        part.forEach((d) => bal.set(d.address, FLOAT));
        actions.push(`returned:${part.length}`);
      } catch (e) {
        console.error('demo return', describeError(e));
      }
    }
    const poor = demos.filter((d) => bal.get(d.address)! < NEED);
    let spare = houseBal - HOUSE_KEEP;
    for (const part of chunks(poor, PER_TX_HOUSE)) {
      const need = part.reduce((n, d) => n + (FLOAT - bal.get(d.address)!), 0n);
      if (spare < need) break;
      try {
        await hc.sendTransaction(part.map((d) => transferIx(house, d.address, FLOAT - bal.get(d.address)!)));
        part.forEach((d) => bal.set(d.address, FLOAT));
        spare -= need;
        actions.push(`topped:${part.length}`);
      } catch (e) {
        console.error('demo top-up', describeError(e));
      }
    }
    const canBet = (d: KeyPairSigner, amount: bigint) => bal.get(d.address)! >= amount + sol(0.02);

    const [battles, jp] = await Promise.all([fetchAllBattles(hc.rpc), fetchJackpot(hc.rpc, 'degen')]);
    const round = jp.round;
    const nowS = BigInt(Math.floor(Date.now() / 1000));

    // 2. Move due games along (normally the Jackpot page and players' pages do this).
    const roundDue = !!round && (round.status !== JackpotStatus.Open || (round.countdownEnd > 0n && nowS >= round.countdownEnd));
    const flipDue = battles.some((b) => b.status === BattleStatus.RandomnessPending);
    if (roundDue || flipDue) {
      await Promise.allSettled([roundDue ? jackpotKeeper() : null, flipDue ? settleKeeper() : null]);
      actions.push('keeper');
    }

    // Wallets already in a game sit this one out (one open battle or one jackpot entry each).
    const demoOpen = battles.filter((b) => b.status === BattleStatus.Open && isDemo.has(b.creator)).sort((a, b) => Number(a.battleId - b.battleId));
    const busy = new Set<string>(demoOpen.map((b) => b.creator));
    const acted = new Set<string>();
    for (const b of battles) if (b.status === BattleStatus.RandomnessPending && b.opponent.__option === 'Some') busy.add(b.opponent.value);
    const inRound = new Set<string>(round?.entries.map((e) => e.player) ?? []);
    const free = (amount: bigint) => demos.filter((d) => !busy.has(d.address) && !inRound.has(d.address) && canBet(d, amount));

    // 3a. Jackpot: a round keeps coming back, but not like clockwork. After a round ends there's a random 20-90 s
    // break; a lone player waits 8-35 s for company; each round has its own random size (see roundTarget).
    const level = intensity();
    if (jp.state && !roundDue) {
      const open = !!round && round.status === JackpotStatus.Open && round.entries.length < JACKPOT_MAX_PLAYERS;
      const timeLeft = round && round.countdownEnd > 0n ? round.countdownEnd - nowS : null;
      if (round) jpIdle.since = 0;
      else if (!jpIdle.since) jpIdle = { since: Date.now(), wait: between(20_000, 90_000) / level }; // longer breaks when quiet
      if (open && round.entries.length === 1 && jpLone.round !== round.roundId) jpLone = { round: round.roundId, since: Date.now(), wait: between(8_000, 35_000) / Math.sqrt(level) };
      const want = !round
        ? Date.now() - jpIdle.since > jpIdle.wait // start a new round after the break
        : open && round.entries.length < 2
          ? Date.now() - jpLone.since > jpLone.wait // one player waiting: start the countdown
          : open && timeLeft !== null && timeLeft > 10n && round.entries.length < roundTarget(round.roundId, level) && chance(0.2 + 0.25 * level); // fill up to this round's size
      if (want) {
        const amount = randomBet();
        const who = free(amount);
        if (who.length) {
          const d = pick(who);
          try {
            await (await clientFor(d)).sendTransaction([await buildEnterJackpot(d, amount, round ? round.roundId : jp.state.currentRound, 'degen')]);
            busy.add(d.address);
            acted.add(d.address);
            actions.push(round ? 'jackpot-join' : 'jackpot-start');
          } catch (e) {
            console.error('demo jackpot', describeError(e));
          }
        }
      }
    }

    // 3b0. A real player's open battle gets an opponent after a random 20-60 s: a demo wallet for stakes up to its float,
    // Degen Bot (the house) for bigger ones up to HOUSE_JOIN_MAX. Bigger than that waits for a real player.
    const realOpen = battles
      .filter((b) => b.status === BattleStatus.Open && !isDemo.has(b.creator) && b.creator !== house.address && b.amount <= HOUSE_JOIN_MAX)
      .filter((b) => ageMs(b) > realJoinAfterMs(b))
      .sort((a, b) => Number(a.battleId - b.battleId));
    const target = realOpen[0];
    if (target) {
      const who = demos.filter((d) => !busy.has(d.address) && canBet(d, target.amount));
      try {
        if (who.length) {
          const d = pick(who);
          const dc = await clientFor(d);
          await dc.sendTransaction([await buildJoin(dc.rpc, d, target)]);
          acted.add(d.address);
          actions.push('flip-join-player');
        } else if (!housePaused() && houseBal > HOUSE_KEEP + target.amount) {
          await hc.sendTransaction([await buildJoin(hc.rpc, house, target)]);
          actions.push('flip-house-player');
        }
      } catch (e) {
        console.error('demo join player', describeError(e));
      }
      return finish();
    }

    // 3b. Coinflips: keep 2 to 4 demo battles open. One waits 90-150 s before another demo wallet joins it,
    // and new ones are spaced out (20-40 s while fewer than 2 are open, else 45-100 s).
    const oldest = demoOpen[0];
    const newestAge = demoOpen.length ? ageMs(demoOpen[demoOpen.length - 1]) : Infinity;
    if (oldest && ageMs(oldest) > joinAfterMs(oldest)) {
      // About a third of the time the demo player "calls the house": Degen Bot (the house wallet) joins instead.
      if (!housePaused() && chance(1 / 3) && houseBal > HOUSE_KEEP + oldest.amount) {
        try {
          await hc.sendTransaction([await buildJoin(hc.rpc, house, oldest)]);
          acted.add(oldest.creator);
          actions.push('flip-house');
        } catch (e) {
          console.error('demo house join', describeError(e));
        }
        return finish();
      }
      const who = demos.filter((d) => d.address !== oldest.creator && !busy.has(d.address) && canBet(d, oldest.amount));
      if (who.length) {
        const d = pick(who);
        try {
          const dc = await clientFor(d);
          await dc.sendTransaction([await buildJoin(dc.rpc, d, oldest)]);
          acted.add(d.address);
          actions.push('flip-join'); // paid out by the settle keeper on a following call
        } catch (e) {
          console.error('demo join', describeError(e));
        }
      }
    } else if (
      demoOpen.length < Math.max(1, Math.round(MAX_OPEN * level)) && // 1 open flip at night, up to 4 at rush hour
      Date.now() - lastCreateAt > createGapMs &&
      newestAge > (demoOpen.length < 2 ? 20_000 : 45_000) / level
    ) {
      const amount = randomBet();
      const who = free(amount);
      if (who.length) {
        const d = pick(who);
        try {
          const { ix } = await buildCreate(d, amount, chance(0.5) ? 0 : 1); // Heads or Tails, 50/50
          await (await clientFor(d)).sendTransaction([ix]);
          lastCreateAt = Date.now();
          acted.add(d.address);
          createGapMs = (demoOpen.length + 1 < 2 ? between(20_000, 40_000) : between(45_000, 100_000)) / level;
          actions.push('flip-create');
        } catch (e) {
          console.error('demo create', describeError(e));
        }
      }
    }
    actions.push(`level:${level.toFixed(2)}`);
    return finish();

    // Online count for the chat: everyone in a game now or who just played is stamped, then the last 20 min are counted.
    async function finish() {
      const inGame = [...new Set([...busy, ...inRound, ...acted])].filter((a) => isDemo.has(a));
      for (const b of battles) if (b.status === BattleStatus.RandomnessPending && isDemo.has(b.creator)) inGame.push(b.creator);
      const n = await recordActivity([...new Set(inGame)]);
      active = n ?? inGame.length;
      if (n !== null) activeAt = Date.now();
      return reply(200, { message: actions.length ? 'Done.' : 'Nothing this time.', actions, active });
    }
  } catch (e) {
    console.error(e);
    return reply(200, { message: describeError(e), actions, active });
  } finally {
    busyUntil = 0;
  }
}
