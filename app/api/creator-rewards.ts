// Vercel function: the $WILD creator-rewards tracker for #admin (mainnet, read-only, cached 60 s).
//   GET /api/creator-rewards  -> { creator, bondingVaultSol, ammVaultSol, walletSol, at }
// Unclaimed pump.fun creator fees sit in the creator vault PDA ["creator-vault", creator] of the pump program while
// the coin is on the bonding curve, and in PumpSwap's creator vault (WSOL account of PDA ["creator_vault", creator])
// after it graduates. Only the creator wallet saved in site_settings is served (no RPC abuse).
import { address, getAddressEncoder, getProgramDerivedAddress } from '@solana/kit';

const SUPABASE_URL = 'https://qotqwwthqdkarnvymxfy.supabase.co';
const SUPABASE_KEY = 'sb_publishable_h_Lw-h0OKGHDLhu9LvpVSA_VOX4jurl'; // public (read-only) key, same as the site's
const RPC =
  process.env.HOLDERS_RPC_URL ??
  process.env.MAINNET_RPC_URL ??
  (process.env.FAUCET_RPC_URL?.includes('devnet') ? process.env.FAUCET_RPC_URL.replace('devnet', 'mainnet') : undefined) ??
  'https://api.mainnet-beta.solana.com';
const PUMP = address('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
const PUMP_AMM = address('pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA');
const WSOL = address('So11111111111111111111111111111111111111112');
const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const SYSTEM_RENT = 890_880; // rent-exempt minimum of an empty system account, not claimable

let cache: { at: number; body: object } | null = null;
const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = (await r.json()) as { result?: T; error?: { message: string } };
  if (j.error) throw new Error(j.error.message);
  return j.result as T;
}

export async function GET(): Promise<Response> {
  if (cache && Date.now() - cache.at < 60_000) return reply(200, cache.body);
  try {
    const s = await fetch(`${SUPABASE_URL}/rest/v1/site_settings?id=eq.1&select=creator_wallet`, { headers: { apikey: SUPABASE_KEY } });
    const [row] = (await s.json()) as { creator_wallet: string | null }[];
    if (!row?.creator_wallet) return reply(200, { creator: null });
    const creator = address(row.creator_wallet);
    const enc = getAddressEncoder();
    const [bondingVault] = await getProgramDerivedAddress({ programAddress: PUMP, seeds: [new TextEncoder().encode('creator-vault'), enc.encode(creator)] });
    const [ammAuthority] = await getProgramDerivedAddress({ programAddress: PUMP_AMM, seeds: [new TextEncoder().encode('creator_vault'), enc.encode(creator)] });
    const [ammVault] = await getProgramDerivedAddress({ programAddress: ATA_PROGRAM, seeds: [enc.encode(ammAuthority), enc.encode(TOKEN_PROGRAM), enc.encode(WSOL)] });

    const [vault, wallet, amm] = await Promise.all([
      rpc<{ value: number }>('getBalance', [bondingVault, { commitment: 'confirmed' }]),
      rpc<{ value: number }>('getBalance', [creator, { commitment: 'confirmed' }]),
      rpc<{ value: { amount: string } }>('getTokenAccountBalance', [ammVault, { commitment: 'confirmed' }]).catch(() => ({ value: { amount: '0' } })),
    ]);
    const body = {
      creator,
      bondingVault,
      ammVault,
      bondingVaultSol: Math.max(0, vault.value - SYSTEM_RENT) / 1e9,
      ammVaultSol: Number(amm.value.amount) / 1e9,
      walletSol: wallet.value / 1e9,
      at: Date.now(),
    };
    cache = { at: Date.now(), body };
    return reply(200, body);
  } catch (e) {
    console.error(e);
    return reply(502, { error: 'Could not read mainnet right now.' });
  }
}
