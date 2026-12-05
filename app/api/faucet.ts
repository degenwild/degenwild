// Vercel function: sends free devnet SOL to a demo wallet so visitors can try DegenWild.
//
// Env (set in Vercel → Project → Settings → Environment Variables):
//   FAUCET_SECRET_KEY  JSON array of the faucet keypair's 64 bytes (a dedicated devnet-only wallet)
//   FAUCET_RPC_URL     optional, defaults to the public devnet RPC
//
// Abuse limits: devnet only, fixed amount (FAUCET_DRIP_SOL, default 0.4), only to wallets that are nearly empty,
// never below a 20 SOL house reserve (Degen Bot + demo players + keepers live on it), and claims decided by one locked
// SQL check shared by every instance (public.faucet_claim, migration 0016): per IP 1 per 10 min and 3 per day, per
// wallet 1 per day, 20 per hour and 120 per day overall. Until that function exists, the old per-instance limits apply.
// Why: 5 Dec 2026 22:04-22:10 UTC, 36 fresh wallets claimed in same-second bursts (each burst = fresh instances with
// empty in-memory limits) and swept 14.4 devnet SOL to one collector.
import {
  AccountRole,
  type Address,
  type Instruction,
  address,
  appendTransactionMessageInstruction,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  getU32Encoder,
  getU64Encoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit';

const RPC_URL = process.env.FAUCET_RPC_URL ?? 'https://api.devnet.solana.com';
const DRIP = BigInt(Math.round(Number(process.env.FAUCET_DRIP_SOL ?? 0.4) * 1e9)); // default 0.4 SOL
const MIN_DRIP = 200_000_000n; // if the faucet runs low, still send at least 0.2 SOL
const ONLY_BELOW = 60_000_000n; // only fund wallets holding less than 0.06 SOL
const IP_COOLDOWN_MS = 10 * 60_000;
const HOUSE_RESERVE = 20_000_000_000n; // never drip below 20 SOL: the same wallet is Degen Bot's + the demo players' bankroll
const HOURLY_CAP = 60;
const SYSTEM_PROGRAM = address('11111111111111111111111111111111');

const lastByIp = new Map<string, number>();
const SUPABASE_URL = 'https://qotqwwthqdkarnvymxfy.supabase.co';
const CLAIM_TEXT: Record<string, string> = {
  wallet: 'This wallet already got demo SOL today.',
  ip: 'You just got demo SOL. Try again in 10 minutes.',
  'ip-day': 'Demo SOL limit reached for today. Come back tomorrow.',
  hour: 'The faucet is busy. Try again later.',
  day: 'The faucet is resting for today. Come back tomorrow.',
};
const sb = (path: string, init: RequestInit) => {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' } });
};
/** Shared claim check across all instances. 'ok', a refusal reason, or null when it isn't available (fall back). */
async function claim(ip: string, wallet: string): Promise<string | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const r = await sb('rpc/faucet_claim', { method: 'POST', body: JSON.stringify({ p_ip: ip, p_wallet: wallet, p_hourly: 20, p_daily: 120, p_ip_daily: 3 }) });
    return r.ok ? String(await r.json()) : null;
  } catch {
    return null;
  }
}
const unclaim = (wallet: string) => sb(`faucet_drips?wallet=eq.${wallet}&at=gte.${new Date(Date.now() - 120_000).toISOString()}`, { method: 'DELETE' }).catch(() => {});
let hour = { start: Date.now(), count: 0 };

const json = (status: number, message: string, extra: object = {}) =>
  new Response(JSON.stringify({ message, ...extra }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

function transferIx(from: Parameters<typeof setTransactionMessageFeePayerSigner>[0], to: Address, lamports: bigint): Instruction {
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

export async function POST(req: Request): Promise<Response> {
  if (process.env.VITE_CLUSTER === 'mainnet' || /mainnet/i.test(RPC_URL)) return json(403, 'The faucet only runs on devnet.');
  const secret = process.env.FAUCET_SECRET_KEY;
  if (!secret) return json(503, 'The demo faucet is not set up yet.');

  let to: Address;
  try {
    const body = (await req.json()) as { address?: unknown };
    to = address(String(body.address));
  } catch {
    return json(400, 'Invalid wallet address.');
  }

  const ip = (req.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim();
  const now = Date.now();
  if (now - (lastByIp.get(ip) ?? 0) < IP_COOLDOWN_MS) {
    const mins = Math.ceil((IP_COOLDOWN_MS - (now - lastByIp.get(ip)!)) / 60_000);
    return json(429, `You just got demo SOL — try again in ${mins} min.`);
  }
  if (now - hour.start > 3_600_000) hour = { start: now, count: 0 };
  if (hour.count >= HOURLY_CAP) return json(429, 'The faucet is busy — try again later.');

  const rpc = createSolanaRpc(RPC_URL);
  let claimed = false;
  try {
    const { value: balance } = await rpc.getBalance(to, { commitment: 'confirmed' }).send();
    if (balance >= ONLY_BELOW) return json(400, 'This wallet already has enough demo SOL to play.');
    const c = await claim(ip, to);
    if (c && c !== 'ok') return json(429, CLAIM_TEXT[c] ?? 'The faucet is busy. Try again later.');
    claimed = c === 'ok';

    const faucet = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(secret) as number[]));
    const { value: faucetBalance } = await rpc.getBalance(faucet.address, { commitment: 'confirmed' }).send();
    // Send the full drip, or whatever the faucet can spare (but at least MIN_DRIP).
    const spare = faucetBalance - HOUSE_RESERVE;
    const amount = spare >= DRIP ? DRIP : spare;
    if (amount < MIN_DRIP) {
      if (claimed) await unclaim(to);
      return json(503, 'The faucet is empty right now — check back soon.');
    }

    lastByIp.set(ip, now);
    hour.count++;

    const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(faucet, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      (m) => appendTransactionMessageInstruction(transferIx(faucet, to, amount), m),
    );
    const tx = await signTransactionMessageWithSigners(msg);
    const sig = getSignatureFromTransaction(tx);
    await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64', preflightCommitment: 'confirmed' }).send();

    // Wait (briefly) for confirmation so the site sees the new balance right away.
    for (let i = 0; i < 20; i++) {
      const { value } = await rpc.getSignatureStatuses([sig]).send();
      const st = value[0];
      if (st?.err) return json(502, 'The transfer failed — try again.');
      if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') break;
      await new Promise((r) => setTimeout(r, 750));
    }
    return json(200, `Sent ${Number(amount) / 1e9} free demo SOL — pick a side and flip!`, { signature: sig });
  } catch (e) {
    lastByIp.delete(ip);
    if (claimed) await unclaim(to);
    console.error(e);
    return json(502, 'The faucet hit a network error — try again in a minute.');
  }
}

export function GET(): Response {
  return json(405, 'POST { address } to get demo SOL.');
}
