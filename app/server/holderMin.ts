// Keeps the $WILD holder-fee minimum worth ~$150 (HOLDER_PERKS.feeMinUsd) as the $WILD price moves.
// Called from the jackpot keeper; throttled per instance and only writes when the minimum is >5% off,
// so most calls cost one price fetch. Does nothing until the holder config exists, is enabled and has
// a mint with a market price.
import { type Rpc, type SolanaRpcApi, type TransactionSigner } from '@solana/kit';
import { buildSetHolderMin, fetchHolderConfig } from '../src/chain.ts';
import { HOLDER_PERKS } from '../src/config.ts';

const EVERY_MS = 10 * 60_000;
const WILD_DECIMALS = 6; // pump.fun coins use 6 decimals
let nextAt = 0;

/** USD price of one whole token from Jupiter's price API, or null. */
async function usdPrice(mint: string): Promise<number | null> {
  try {
    const r = await fetch(`https://lite-api.jup.ag/price/v3?ids=${mint}`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const j = (await r.json()) as Record<string, { usdPrice?: number } | undefined>;
    const p = j[mint]?.usdPrice;
    return typeof p === 'number' && p > 0 ? p : null;
  } catch {
    return null;
  }
}

/** The instruction to move the minimum, or null when nothing needs to change. */
export async function holderMinUpdate(rpc: Rpc<SolanaRpcApi>, keeper: TransactionSigner) {
  if (Date.now() < nextAt) return null;
  nextAt = Date.now() + EVERY_MS;
  const cfg = await fetchHolderConfig(rpc, { fresh: true });
  if (!cfg || !cfg.enabled || cfg.keeper !== keeper.address) return null;
  const price = await usdPrice(cfg.wildMint);
  if (!price) return null;
  const want = BigInt(Math.ceil((HOLDER_PERKS.feeMinUsd / price) * 10 ** WILD_DECIMALS));
  const have = cfg.minAmount;
  const off = have === 0n ? Infinity : Math.abs(Number(want - have)) / Number(have);
  if (off < 0.05) return null;
  return buildSetHolderMin(keeper, want);
}
