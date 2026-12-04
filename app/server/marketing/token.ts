// Verifies the $WILD contract address against the chain before any post may contain it.
// Verified = site_settings has the mint AND on Solana mainnet: the mint account exists, is an SPL token mint, and
// pump.fun's bonding curve for it exists (so it really is the coin launched on pump.fun, not a lookalike).
import { address, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress } from '@solana/kit';

const PUMP = address('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
const TOKEN_PROGRAMS = new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type TokenCheck = { mint: string | null; verified: boolean; reason: string; creator?: string | null };

// Anchor discriminator of pump.fun's BondingCurve account: sha256("account:BondingCurve")[0..8]
const CURVE_DISC = [23, 183, 248, 55, 96, 216, 172, 96];

export async function verifyToken(mint: string | null, rpcUrl: string): Promise<TokenCheck> {
  if (!mint) return { mint: null, verified: false, reason: 'no $WILD mint saved in site settings (not launched)' };
  if (!B58.test(mint)) return { mint, verified: false, reason: 'saved mint is not a valid address' };
  const info = async (a: string, length: number) => {
    const r = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [a, { encoding: 'base64', dataSlice: { offset: 0, length } }] }),
    });
    const j = (await r.json()) as { result?: { value: { owner: string; data: [string, string] } | null }; error?: { message: string } };
    if (j.error) throw new Error(j.error.message);
    const v = j.result?.value;
    return v ? { owner: v.owner, data: Uint8Array.from(atob(v.data[0]), (c) => c.charCodeAt(0)) } : null;
  };
  try {
    const m = await info(mint, 0);
    if (!m) return { mint, verified: false, reason: 'mint account does not exist on mainnet' };
    if (!TOKEN_PROGRAMS.has(m.owner)) return { mint, verified: false, reason: 'address is not an SPL token mint' };
    const [curve] = await getProgramDerivedAddress({ programAddress: PUMP, seeds: [new TextEncoder().encode('bonding-curve'), getAddressEncoder().encode(address(mint))] });
    // Anyone can send lamports to the curve address, so "an account exists there" proves nothing:
    // it must be owned by the pump.fun program and be a BondingCurve account.
    const c = await info(curve, 81);
    if (!c || c.owner !== PUMP || CURVE_DISC.some((b, i) => c.data[i] !== b)) return { mint, verified: false, reason: 'no pump.fun bonding curve for this mint' };
    // layout: disc 8, five u64 reserves (40), complete bool (1), creator pubkey (32, newer coins)
    const creator = c.data.length >= 81 ? getAddressDecoder().decode(c.data.slice(49, 81)) : null;
    return { mint, verified: true, reason: 'mint exists on mainnet and is a pump.fun coin', creator };
  } catch (e) {
    return { mint, verified: false, reason: `could not check mainnet: ${(e as Error).message}` };
  }
}
