// Vercel cron function: moves the house wallet's surplus to the external treasury wallet.
// The house wallet's key lives on this server (it pays jackpot draws, payouts and is Degen Bot's bankroll), so
// we keep only a working reserve in it and send everything above that to a wallet whose key is NOT on any server.
//
//   GET /api/sweep            (Vercel Cron, every 3 days at 00:00 UTC, see vercel.json)
//   GET /api/sweep?dry=1      same checks, reports what it would send, sends nothing
//
// Auth: Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; anything else is rejected.
// Env: FAUCET_SECRET_KEY (house wallet), FAUCET_RPC_URL, CRON_SECRET (required),
//      SWEEP_TO (default: the treasury below), SWEEP_RESERVE_SOL (default 20).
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
/** External treasury (owner's wallet, not referenced by the program). */
const TREASURY = address(process.env.SWEEP_TO ?? '6ADgKCNLhXRdqaiHwLoRjheUEkKvpXwJj1d1hEhtEZ15');
const RESERVE = BigInt(Math.round(Number(process.env.SWEEP_RESERVE_SOL ?? 20) * 1e9));
const TX_FEE = 5_000n;
/** Don't bother sending dust. */
const MIN_SWEEP = 10_000_000n; // 0.01 SOL
const SYSTEM_PROGRAM = address('11111111111111111111111111111111');

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** How much to send: everything above the reserve, minus the network fee; 0 if that's dust or nothing. */
export function sweepAmount(balance: bigint, reserve = RESERVE): bigint {
  const surplus = balance - reserve - TX_FEE;
  return surplus >= MIN_SWEEP ? surplus : 0n;
}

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

export async function GET(req: Request): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return json(503, { message: 'Sweep is not set up: CRON_SECRET is missing.' });
  if (req.headers.get('authorization') !== `Bearer ${cronSecret}`) return json(401, { message: 'Unauthorized.' });
  const secret = process.env.FAUCET_SECRET_KEY;
  if (!secret) return json(503, { message: 'House wallet key is not set.' });
  const dry = new URL(req.url).searchParams.get('dry') === '1';

  try {
    const house = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(secret) as number[]));
    if (house.address === TREASURY) return json(400, { message: 'Treasury must be a different wallet.' });
    const rpc = createSolanaRpc(RPC_URL);
    const { value: balance } = await rpc.getBalance(house.address, { commitment: 'confirmed' }).send();
    const amount = sweepAmount(balance);
    const report = { house: house.address, treasury: TREASURY, balanceSol: Number(balance) / 1e9, reserveSol: Number(RESERVE) / 1e9, sendSol: Number(amount) / 1e9 };
    if (amount === 0n) return json(200, { message: 'Nothing above the reserve.', ...report });
    if (dry) return json(200, { message: 'Dry run: nothing sent.', ...report });

    const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(house, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      (m) => appendTransactionMessageInstruction(transferIx(house, TREASURY, amount), m),
    );
    const tx = await signTransactionMessageWithSigners(msg);
    const signature = getSignatureFromTransaction(tx);
    await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64', preflightCommitment: 'confirmed' }).send();
    console.log('sweep', report, signature);
    return json(200, { message: 'Swept.', signature, ...report });
  } catch (e) {
    console.error('sweep failed', e);
    return json(502, { message: 'Sweep failed; it will run again at the next schedule.' });
  }
}
