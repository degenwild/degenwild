// Vercel function: keeps the jackpot moving without anyone pressing a button.
// When the countdown is over it requests the randomness (the house wallet pays ORAO's fee),
// and once the result lands it pays the winner. Refunds a round whose randomness never came.
// Safe to call any time and from anyone: every step is checked on-chain.
//
//   POST /api/jackpot      -> { message, step }
//
// Env: FAUCET_SECRET_KEY (house wallet), FAUCET_RPC_URL (private devnet RPC). Devnet only.
import { createClient, createKeyPairSignerFromBytes } from '@solana/kit';
import { solanaRpc } from '@solana/kit-plugin-rpc';
import { signer } from '@solana/kit-plugin-signer';
import {
  buildDrawJackpot,
  buildRefundJackpot,
  buildSettleJackpot,
  describeError,
  fetchJackpot,
  fetchRandomnessBytes,
  JACKPOT_MODES,
  type JackpotMode,
} from '../src/chain.ts';
import { JackpotStatus } from '../src/generated/index.ts';
import { holderMinUpdate } from './holderMin.ts';

const RPC_URL = process.env.FAUCET_RPC_URL ?? 'https://api.devnet.solana.com';
const REFUND_TIMEOUT_SLOTS = 750n;
let busyUntil = 0;

const json = (status: number, message: string, step = 'none') =>
  new Response(JSON.stringify({ message, step }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export async function POST(): Promise<Response> {
  if (/mainnet/i.test(RPC_URL)) return json(403, 'Devnet only.');
  const secret = process.env.FAUCET_SECRET_KEY;
  if (!secret) return json(503, 'The jackpot keeper is not set up yet.');
  // One step at a time per instance; callers poll every few seconds anyway.
  if (Date.now() < busyUntil) return json(200, 'Working on it…', 'busy');
  busyUntil = Date.now() + 8_000;

  try {
    const house = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(secret) as number[]));
    const c = await makeClient(house);
    // Side job: keep the $WILD holder minimum (fee + usernames) at HOLDER_PERKS.minWild (250K) (throttled, usually a no-op).
    try {
      const ix = await holderMinUpdate(c.rpc, house);
      if (ix) await c.sendTransaction([ix]);
    } catch (e) {
      console.error('holder min update', e);
    }
    // Both pots (Degen and Whale Mode) get the same treatment; one failing doesn't block the other.
    const results: { mode: JackpotMode; message: string; step: string }[] = [];
    for (const mode of JACKPOT_MODES) {
      try {
        results.push({ mode, ...(await step(c, house, mode)) });
      } catch (e) {
        console.error(mode, e);
        results.push({ mode, message: describeError(e), step: 'error' }); // most often another caller did it first
      }
    }
    // The Degen pot's answer stays the main one (the page polls it); the Whale pot's is added alongside.
    const main = results[0];
    return new Response(JSON.stringify({ message: main.message, step: main.step, modes: results }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  } catch (e) {
    console.error(e);
    // Most often another caller did the same step first.
    return json(200, describeError(e), 'error');
  } finally {
    busyUntil = 0;
  }
}

export function GET(): Response {
  return json(405, 'POST to advance the jackpot.');
}

type Client = Awaited<ReturnType<typeof makeClient>>;
const makeClient = async (house: Awaited<ReturnType<typeof createKeyPairSignerFromBytes>>) =>
  createClient().use(signer(house)).use(solanaRpc({ rpcUrl: RPC_URL, transactionConfig: { version: 0 } }));

/** One keeper step for one pot: draw after the countdown, settle once the randomness lands, refund on timeout. */
async function step(c: Client, house: Awaited<ReturnType<typeof createKeyPairSignerFromBytes>>, mode: JackpotMode) {
  const { round } = await fetchJackpot(c.rpc, mode);
  if (!round) return { message: 'No active round.', step: 'none' };

  if (round.status === JackpotStatus.Open) {
    const now = BigInt(Math.floor(Date.now() / 1000));
    if (round.countdownEnd === 0n || now < round.countdownEnd) return { message: 'Countdown still running.', step: 'none' };
    await c.sendTransaction([await buildDrawJackpot(c.rpc, house, round.address, round.roundId, mode)]);
    return { message: 'Spinning…', step: 'draw' };
  }

  // Drawing: settle once the randomness is in, refund if it never arrives.
  if (await fetchRandomnessBytes(c.rpc, round.randomnessAccount)) {
    await c.sendTransaction([await buildSettleJackpot(c.rpc, round, mode)]);
    return { message: 'Winner paid.', step: 'settle' };
  }
  const slot = await c.rpc.getSlot({ commitment: 'confirmed' }).send();
  if (slot >= round.drawnSlot + REFUND_TIMEOUT_SLOTS) {
    await c.sendTransaction([await buildRefundJackpot(round, mode)]);
    return { message: 'Randomness timed out: everyone refunded.', step: 'refund' };
  }
  return { message: 'Waiting for the fair result…', step: 'waiting' };
}
