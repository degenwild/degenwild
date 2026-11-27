// Keeps the $WILD holder-fee minimum at HOLDER_PERKS.minWild whole tokens (a fixed amount, not a USD value).
// Called from the jackpot keeper; throttled per instance and only writes when the on-chain minimum differs,
// so most calls cost one account read. Does nothing until the holder config exists, is enabled and the
// keeper is this wallet.
import { type Rpc, type SolanaRpcApi, type TransactionSigner } from '@solana/kit';
import { buildSetHolderMin, fetchHolderConfig } from '../src/chain.ts';
import { HOLDER_PERKS } from '../src/config.ts';

const EVERY_MS = 10 * 60_000;
const WILD_DECIMALS = 6; // pump.fun coins use 6 decimals
let nextAt = 0;

/** The instruction to set the minimum, or null when nothing needs to change. */
export async function holderMinUpdate(rpc: Rpc<SolanaRpcApi>, keeper: TransactionSigner) {
  if (Date.now() < nextAt) return null;
  nextAt = Date.now() + EVERY_MS;
  const cfg = await fetchHolderConfig(rpc, { fresh: true });
  if (!cfg || !cfg.enabled || cfg.keeper !== keeper.address) return null;
  const want = BigInt(HOLDER_PERKS.minWild) * 10n ** BigInt(WILD_DECIMALS);
  if (cfg.minAmount === want) return null;
  return buildSetHolderMin(keeper, want);
}
