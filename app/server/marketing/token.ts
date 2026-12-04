// Verifies the $WILD contract address against the chain before any post may contain it.
// Verified = site_settings has the mint AND on Solana mainnet: the mint account exists, is an SPL token mint, and
// pump.fun's bonding curve for it exists (so it really is the coin launched on pump.fun, not a lookalike).
import { address, getAddressEncoder, getProgramDerivedAddress } from '@solana/kit';

const PUMP = address('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
const TOKEN_PROGRAMS = new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type TokenCheck = { mint: string | null; verified: boolean; reason: string };

export async function verifyToken(mint: string | null, rpcUrl: string): Promise<TokenCheck> {
  if (!mint) return { mint: null, verified: false, reason: 'no $WILD mint saved in site settings (not launched)' };
  if (!B58.test(mint)) return { mint, verified: false, reason: 'saved mint is not a valid address' };
  const info = async (a: string) => {
    const r = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [a, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }] }),
    });
    const j = (await r.json()) as { result?: { value: { owner: string } | null }; error?: { message: string } };
    if (j.error) throw new Error(j.error.message);
    return j.result?.value ?? null;
  };
  try {
    const m = await info(mint);
    if (!m) return { mint, verified: false, reason: 'mint account does not exist on mainnet' };
    if (!TOKEN_PROGRAMS.has(m.owner)) return { mint, verified: false, reason: 'address is not an SPL token mint' };
    const [curve] = await getProgramDerivedAddress({ programAddress: PUMP, seeds: [new TextEncoder().encode('bonding-curve'), getAddressEncoder().encode(address(mint))] });
    if (!(await info(curve))) return { mint, verified: false, reason: 'no pump.fun bonding curve for this mint' };
    return { mint, verified: true, reason: 'mint exists on mainnet and is a pump.fun coin' };
  } catch (e) {
    return { mint, verified: false, reason: `could not check mainnet: ${(e as Error).message}` };
  }
}
