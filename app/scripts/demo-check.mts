// Runs the demo-players function locally a few times against devnet (same wallets as production).
//   FAUCET_SECRET_KEY="$(cat ~/.config/solana/degenwild-faucet.json)" FAUCET_RPC_URL=... N=6 npx tsx scripts/demo-check.mts
import { POST } from '../server/demo.ts';
const n = Number(process.env.N ?? 4);
for (let i = 0; i < n; i++) {
  const r = await (await POST()).json();
  console.log(new Date().toISOString().slice(11, 19), r.action, '-', r.message);
  if (i < n - 1) await new Promise((r) => setTimeout(r, 13_000));
}
