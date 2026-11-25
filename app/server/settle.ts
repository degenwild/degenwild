// Vercel function: pays out coinflips without the winner having to be online.
// Settle and refund are permissionless (the payout always goes to the winner, rent back to the creator),
// so the house wallet just pays the network fee (~0.000005 SOL each).
// Settles every battle whose randomness has landed; refunds battles whose randomness never arrived.
// Safe to call any time and from anyone: every step is checked on-chain. Pages call it when they see
// a decided but unpaid flip, so the loser's lobby and the feeds update even if the winner left.
//
//   POST /api/settle      -> { message, settled, refunded }
//
// Env: FAUCET_SECRET_KEY (house wallet), FAUCET_RPC_URL (private devnet RPC). Devnet only.
import { createClient, createKeyPairSignerFromBytes } from '@solana/kit';
import { solanaRpc } from '@solana/kit-plugin-rpc';
import { signer } from '@solana/kit-plugin-signer';
import { buildRefund, buildSettle, describeError, fetchAllBattles, fetchRandomness, refundDeadline } from '../src/chain.ts';
import { BattleStatus } from '../src/generated/index.ts';

const RPC_URL = process.env.FAUCET_RPC_URL ?? 'https://api.devnet.solana.com';
/** At most this many transactions per call, so one request stays well inside the function timeout. */
const MAX_PER_CALL = 4;
let busyUntil = 0;

const json = (status: number, message: string, settled = 0, refunded = 0) =>
  new Response(JSON.stringify({ message, settled, refunded }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export async function POST(): Promise<Response> {
  if (/mainnet/i.test(RPC_URL)) return json(403, 'Devnet only.');
  const secret = process.env.FAUCET_SECRET_KEY;
  if (!secret) return json(503, 'The settle keeper is not set up yet.');
  // One pass at a time per instance; pages call again a few seconds later anyway.
  if (Date.now() < busyUntil) return json(200, 'Working on it…');
  busyUntil = Date.now() + 15_000;

  let settled = 0;
  let refunded = 0;
  try {
    const house = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(secret) as number[]));
    const c = await createClient().use(signer(house)).use(solanaRpc({ rpcUrl: RPC_URL, transactionConfig: { version: 0 } }));
    const pending = (await fetchAllBattles(c.rpc)).filter((b) => b.status === BattleStatus.RandomnessPending);
    if (!pending.length) return json(200, 'Nothing to settle.');
    const slot = await c.rpc.getSlot({ commitment: 'confirmed' }).send();

    for (const b of pending) {
      if (settled + refunded >= MAX_PER_CALL) break;
      try {
        const r = await fetchRandomness(c.rpc, b.randomnessAccount);
        if (r.state === 'fulfilled') {
          await c.sendTransaction([await buildSettle(c.rpc, b)]);
          settled++;
        } else if (slot >= refundDeadline(b)) {
          await c.sendTransaction([buildRefund(b)]);
          refunded++;
        }
      } catch (e) {
        // Most often the winner's own page (or another caller) settled it first.
        console.error('settle', b.address, describeError(e));
      }
    }
    return json(200, settled || refunded ? 'Done.' : 'Waiting for the fair result…', settled, refunded);
  } catch (e) {
    console.error(e);
    return json(200, describeError(e), settled, refunded);
  } finally {
    busyUntil = 0;
  }
}
