// Runs the in-browser "Verify fairness" check against recent devnet games.
import { createSolanaRpc } from '@solana/kit';
import { GameHistory, resultToBattle } from '../src/history.ts';
import { verifyCoinflip, verifyJackpot } from '../src/verify.ts';
const rpc = createSolanaRpc(process.env.RPC ?? 'https://api.devnet.solana.com') as never;
const n = Number(process.env.N ?? 3);
const { games, jackpots } = await new GameHistory(rpc).poll();
const show = (name: string, r: Awaited<ReturnType<typeof verifyCoinflip>>) => {
  console.log(`${r.ok ? 'PASS' : 'FAIL'} ${name}`);
  for (const s of r.steps) console.log(`   ${s.ok ? '✓' : '✗'} ${s.label}${s.detail ? ` (${s.detail})` : ''}`);
};
for (const g of games.filter((g) => g.kind === 'settled').slice(0, n)) show(`coinflip #${g.battleId}`, await verifyCoinflip(rpc, resultToBattle(g)));
for (const j of jackpots.slice(0, n)) show(`${j.mode ?? 'degen'} jackpot #${j.roundId}`, await verifyJackpot(rpc, j));
