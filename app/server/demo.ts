// Vercel function: devnet demo players. A handful of automated wallets play coinflips and the Degen jackpot
// so a visitor sees the arena working. Devnet only (disclosed in the FAQ); switched off with DEMO_PLAYERS=0.
//
// Open pages call this every ~20 s. Each call does at most ONE thing, chosen from the on-chain state:
//   - top up a demo wallet that runs low (from the house wallet),
//   - open a coinflip (at most MAX_OPEN demo battles at a time, so there's always one for a visitor to join),
//   - join an older demo coinflip with another demo wallet, then settle it,
//   - start, join or fill a Degen jackpot round (so the wheel spins, also for a real player who is alone).
// Each demo wallet floats ~0.4 SOL: topped up from the house when low, winnings above 0.8 SOL go back to the house.
// So the SOL is reused; only the 3.5% fee leaves (to the treasury, as for any game).
//
// The wallets are derived from the house secret (no extra keys to manage) and appear as plain addresses.
//
//   POST /api/demo      -> { message, action }
//
// Env: FAUCET_SECRET_KEY (house wallet), FAUCET_RPC_URL (private devnet RPC), DEMO_PLAYERS ("0" = off).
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
import {
  type BattleView,
  buildCreate,
  buildEnterJackpot,
  buildJoin,
  buildSettle,
  describeError,
  fetchAllBattles,
  fetchBattle,
  fetchJackpot,
  fetchRandomness,
} from '../src/chain.ts';
import { BattleStatus, JackpotStatus } from '../src/generated/index.ts';
import { POST as jackpotKeeper } from './jackpot.ts';
import { POST as settleKeeper } from './settle.ts';

const RPC_URL = process.env.FAUCET_RPC_URL ?? 'https://api.devnet.solana.com';
const WALLETS = 8;
const SOL = 1_000_000_000n;
const sol = (n: number) => BigInt(Math.round(n * 1e9));
/** Top a demo wallet up to TOP_UP_TO when it falls below LOW; send anything above HIGH back to the house
 *  (down to TOP_UP_TO), so the SOL keeps circulating. The house always keeps HOUSE_KEEP. */
const LOW = sol(0.15);
const TOP_UP_TO = sol(0.4);
const HIGH = sol(0.8);
const HOUSE_KEEP = 6n * SOL;
/** Room for fees + rent on top of a stake. */
const SPARE = sol(0.02);
const MAX_OPEN = 2;
const JACKPOT_MAX_PLAYERS = 30;
const COINFLIP_STAKES = [0.05, 0.05, 0.05, 0.1, 0.1, 0.1, 0.15, 0.2].map(sol);
const JACKPOT_STAKES = [0.05, 0.05, 0.08, 0.1, 0.12, 0.15].map(sol);
/** One action per instance at most this often; pages poll every ~20 s. */
const MIN_GAP_MS = 12_000;
let busyUntil = 0;
let lastActionAt = 0;

const SYSTEM_PROGRAM = address('11111111111111111111111111111111');
const json = (status: number, message: string, action = 'none') =>
  new Response(JSON.stringify({ message, action }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
const chance = (p: number) => Math.random() < p;
/** battleId = Date.now() * 1000 + rand (see buildCreate), so it tells when the battle was opened. */
const ageMs = (b: BattleView) => Date.now() - Number(b.battleId / 1000n);

/** Demo wallet i: a fixed key derived from the house secret, so the addresses stay the same. */
async function demoWallets(houseKey: Uint8Array): Promise<KeyPairSigner[]> {
  const out: KeyPairSigner[] = [];
  for (let i = 0; i < WALLETS; i++) {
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

export async function POST(): Promise<Response> {
  if (/mainnet/i.test(RPC_URL)) return json(403, 'Devnet only.');
  if (process.env.DEMO_PLAYERS === '0') return json(200, 'Demo players are off.', 'off');
  const secret = process.env.FAUCET_SECRET_KEY;
  if (!secret) return json(503, 'Not set up.');
  if (Date.now() < busyUntil || Date.now() - lastActionAt < MIN_GAP_MS) return json(200, 'Resting.', 'rest');
  busyUntil = Date.now() + 30_000;

  try {
    const houseKey = new Uint8Array(JSON.parse(secret) as number[]);
    const house = await createKeyPairSignerFromBytes(houseKey);
    const hc = await clientFor(house);
    const demos = await demoWallets(houseKey);
    const isDemo = new Set<string>(demos.map((d) => d.address));

    const { value: accs } = await hc.rpc
      .getMultipleAccounts([house.address, ...demos.map((d) => d.address)], { commitment: 'confirmed', encoding: 'base64' })
      .send();
    const houseBal = accs[0]?.lamports ?? 0n;
    const bal = new Map(demos.map((d, i) => [d.address as string, accs[i + 1]?.lamports ?? 0n]));

    // 1. Winnings above HIGH go back to the house, so only a small float stays in the demo wallets.
    const rich = demos.find((d) => (bal.get(d.address) ?? 0n) > HIGH);
    if (rich) {
      await (await clientFor(rich)).sendTransaction([transferIx(rich, house.address, (bal.get(rich.address) ?? 0n) - TOP_UP_TO)]);
      lastActionAt = Date.now();
      return json(200, 'A demo wallet sent its winnings back to the house.', 'return');
    }
    // Keep the demo wallets playable (wins and losses mostly cancel out, the fee slowly drains them).
    const low = demos.find((d) => (bal.get(d.address) ?? 0n) < LOW);
    if (low && houseBal > HOUSE_KEEP + TOP_UP_TO) {
      await hc.sendTransaction([transferIx(house, low.address, TOP_UP_TO - (bal.get(low.address) ?? 0n))]);
      lastActionAt = Date.now();
      return json(200, 'Topped up a demo wallet.', 'topup');
    }
    const canPay = (d: KeyPairSigner, amount: bigint) => (bal.get(d.address) ?? 0n) >= amount + SPARE;

    const [battles, jp] = await Promise.all([fetchAllBattles(hc.rpc), fetchJackpot(hc.rpc, 'degen')]);
    const demoOpen = battles
      .filter((b) => b.status === BattleStatus.Open && isDemo.has(b.creator))
      .sort((a, b) => Number(a.battleId - b.battleId)); // oldest first
    const busy = new Set<string>(demoOpen.map((b) => b.creator));
    const round = jp.round;
    const inRound = new Set<string>(round?.entries.map((e) => e.player) ?? []);

    // Keep demo games moving even when nobody has the Jackpot page open (that page normally pokes the keepers).
    const nowS = BigInt(Math.floor(Date.now() / 1000));
    const roundDue = round && (round.status !== JackpotStatus.Open || (round.countdownEnd > 0n && nowS >= round.countdownEnd));
    const flipDue = battles.some((b) => b.status === BattleStatus.RandomnessPending && (isDemo.has(b.creator) || (b.opponent.__option === 'Some' && isDemo.has(b.opponent.value))));
    if (roundDue || flipDue) {
      await Promise.allSettled([roundDue ? jackpotKeeper() : null, flipDue ? settleKeeper() : null]);
      if (roundDue) return json(200, 'Moved the jackpot along.', 'keeper');
    }

    // 2. Jackpot first: a lone player (real or demo) shouldn't wait for nobody.
    if (jp.state) {
      const now = BigInt(Math.floor(Date.now() / 1000));
      const open = round && round.status === JackpotStatus.Open && round.entries.length < JACKPOT_MAX_PLAYERS;
      const timeLeft = round && round.countdownEnd > 0n ? round.countdownEnd - now : null;
      const demoCount = round ? round.entries.filter((e) => isDemo.has(e.player)).length : 0;
      let wantJoin = false;
      if (open && round.entries.length === 1) wantJoin = chance(0.6); // get the wheel spinning
      else if (open && timeLeft !== null && timeLeft > 15n && demoCount < 4) wantJoin = chance(0.3); // a few more players
      else if (!round) wantJoin = chance(0.2); // start a new round now and then
      if (wantJoin) {
        const amount = pick(JACKPOT_STAKES);
        const who = demos.filter((d) => !inRound.has(d.address) && canPay(d, amount));
        if (who.length) {
          const d = pick(who);
          const roundId = round ? round.roundId : jp.state.currentRound;
          await (await clientFor(d)).sendTransaction([await buildEnterJackpot(d, amount, roundId, 'degen')]);
          lastActionAt = Date.now();
          return json(200, round ? 'A demo player joined the jackpot.' : 'A demo player started a jackpot round.', 'jackpot');
        }
      }
    }

    // 3. Coinflip: join an older demo battle (keep one open for visitors), or open a new one.
    const oldest = demoOpen[0];
    if (oldest && (demoOpen.length >= MAX_OPEN ? chance(0.5) : ageMs(oldest) > 150_000 && chance(0.4))) {
      const who = demos.filter((d) => d.address !== oldest.creator && !busy.has(d.address) && canPay(d, oldest.amount));
      if (who.length) {
        const d = pick(who);
        const dc = await clientFor(d);
        await dc.sendTransaction([await buildJoin(dc.rpc, d, oldest)]);
        lastActionAt = Date.now();
        // Wait for the fair result, then pay out (the settle keeper catches it otherwise).
        for (let i = 0; i < 8; i++) {
          await sleep(2000);
          try {
            if ((await fetchRandomness(dc.rpc, oldest.randomnessAccount)).state !== 'fulfilled') continue;
            const fresh = await fetchBattle(dc.rpc, oldest.address);
            if (fresh && fresh.status === BattleStatus.RandomnessPending) await dc.sendTransaction([await buildSettle(dc.rpc, fresh)]);
          } catch {
            continue;
          }
          break;
        }
        return json(200, 'A demo player joined a coinflip.', 'join');
      }
    }
    if (demoOpen.length < MAX_OPEN && chance(0.45)) {
      const amount = pick(COINFLIP_STAKES);
      const who = demos.filter((d) => !busy.has(d.address) && canPay(d, amount));
      if (who.length) {
        const d = pick(who);
        const { ix } = await buildCreate(d, amount, chance(0.5) ? 0 : 1);
        await (await clientFor(d)).sendTransaction([ix]);
        lastActionAt = Date.now();
        return json(200, 'A demo player opened a coinflip.', 'create');
      }
    }
    return json(200, 'Nothing this time.', 'none');
  } catch (e) {
    console.error(e);
    return json(200, describeError(e), 'error');
  } finally {
    busyUntil = 0;
  }
}

export function GET(): Response {
  return json(405, 'POST to let the demo players act.');
}
