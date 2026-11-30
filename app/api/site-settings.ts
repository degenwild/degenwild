// Vercel function: the owner changes live site settings from #admin (no redeploy).
//   POST /api/site-settings  { text, signature }
// `text` is "DegenWild admin settings\n" + JSON { wild_mint?, creator_wallet?, domain?, demo_players?, ts }, signed with the
// platform admin wallet (Phantom). We check the signature, the signer and the time (5 min), validate every field,
// then update the single public.site_settings row with the service role key. Anyone can READ that row.
//
// Env: SUPABASE_SERVICE_ROLE_KEY (Supabase → Project Settings → API → service_role). Never sent to browsers.
import { getBase58Encoder, getAddressEncoder, address } from '@solana/kit';

const SUPABASE_URL = 'https://qotqwwthqdkarnvymxfy.supabase.co';
const ADMIN = '4VUJ1pCqT1TWQhKFSyDC7EP9HkEAUSGrcaBpYhCEfx7b'; // = PLATFORM_ADMIN in src/config.ts and the program
const PREFIX = 'DegenWild admin settings\n';
const MAX_AGE_MS = 5 * 60_000;
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Same bytes Solana wallets sign for a text message (signMessage on the UTF-8 text). */
export async function verify(text: string, sigB58: string, signer: string = ADMIN): Promise<boolean> {
  try {
    const pub = new Uint8Array(getAddressEncoder().encode(address(signer)));
    const sig = new Uint8Array(getBase58Encoder().encode(sigB58));
    const key = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, sig, new TextEncoder().encode(text));
  } catch {
    return false;
  }
}

export async function POST(req: Request): Promise<Response> {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return reply(503, { error: 'Not set up: add SUPABASE_SERVICE_ROLE_KEY in Vercel.' });
  const body = (await req.json().catch(() => null)) as { text?: string; signature?: string } | null;
  const text = String(body?.text ?? '');
  if (!text.startsWith(PREFIX) || text.length > 600) return reply(400, { error: 'Bad request.' });
  if (!(await verify(text, String(body?.signature ?? '')))) return reply(401, { error: 'Only the admin wallet can change settings.' });

  let s: Record<string, unknown>;
  try {
    s = JSON.parse(text.slice(PREFIX.length));
  } catch {
    return reply(400, { error: 'Bad settings.' });
  }
  if (typeof s.ts !== 'number' || Math.abs(Date.now() - s.ts) > MAX_AGE_MS) return reply(400, { error: 'Signature expired, try again.' });

  const patch: Record<string, string | boolean | null> = {};
  for (const k of ['wild_mint', 'creator_wallet'] as const) {
    if (!(k in s)) continue;
    const v = s[k] === '' || s[k] === null ? null : String(s[k]).trim();
    if (v !== null && !B58.test(v)) return reply(400, { error: `${k} is not a valid Solana address.` });
    patch[k] = v;
  }
  if ('domain' in s) {
    const v = s.domain === '' || s.domain === null ? null : String(s.domain).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (v !== null && !DOMAIN.test(v)) return reply(400, { error: 'Not a valid domain (like degenwild.com).' });
    patch.domain = v;
  }
  if ('demo_players' in s) {
    if (typeof s.demo_players !== 'boolean') return reply(400, { error: 'demo_players must be true or false.' });
    patch.demo_players = s.demo_players;
  }
  if (!Object.keys(patch).length) return reply(400, { error: 'Nothing to change.' });

  const res = await fetch(`${SUPABASE_URL}/rest/v1/site_settings?id=eq.1`, {
    method: 'PATCH',
    headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json', prefer: 'return=representation' },
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString(), updated_by: ADMIN }),
  });
  if (!res.ok) return reply(502, { error: `Database error ${res.status}.` });
  const [row] = (await res.json()) as object[];
  return reply(200, { ok: true, settings: row });
}
