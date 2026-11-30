// Runs the demo-players function locally a few times against devnet (same wallets as production).
//   FAUCET_SECRET_KEY="$(cat ~/.config/solana/degenwild-faucet.json)" FAUCET_RPC_URL=... N=6 npx tsx scripts/demo-check.mts
import { GET, POST } from '../server/demo.ts';
const n = Number(process.env.N ?? 4);
for (let i = 0; i < n; i++) {
  const r = await (await POST()).json();
  console.log(new Date().toISOString().slice(11, 19), JSON.stringify(r.actions), 'active', r.active, '-', r.message);
  if (i < n - 1) await new Promise((r) => setTimeout(r, 11_000));
}
const g = await (await GET()).json();
const lam = g.wallets.map((w: { lamports: number }) => w.lamports / 1e9);
console.log('enabled', g.enabled, 'wallets', g.wallets.length, 'total SOL', lam.reduce((a: number, b: number) => a + b, 0).toFixed(3), 'min', Math.min(...lam).toFixed(3), 'max', Math.max(...lam).toFixed(3));
