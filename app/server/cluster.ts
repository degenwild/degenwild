// Which Solana cluster the keepers run on. One switch for every server function:
//   devnet  (default): FAUCET_RPC_URL (private devnet RPC), else the public devnet RPC.
//   mainnet (VITE_CLUSTER=mainnet in Vercel): MAINNET_RPC_URL (private mainnet RPC, e.g. Helius). Required.
// A URL that names the other cluster is refused, so a half-done env change can't send devnet keepers to mainnet
// (or the reverse).
export const MAINNET = process.env.VITE_CLUSTER === 'mainnet';
export const RPC_URL = MAINNET
  ? (process.env.MAINNET_RPC_URL ?? '')
  : (process.env.FAUCET_RPC_URL ?? 'https://api.devnet.solana.com');

/** Why the configured RPC can't be used for this cluster, or null when it's fine. */
export function clusterProblem(): string | null {
  if (!RPC_URL) return 'MAINNET_RPC_URL is not set.';
  if (MAINNET && /devnet/i.test(RPC_URL)) return 'Mainnet mode with a devnet RPC.';
  if (!MAINNET && /mainnet/i.test(RPC_URL)) return 'Devnet mode with a mainnet RPC.';
  return null;
}
