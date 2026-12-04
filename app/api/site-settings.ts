// Vercel function: the owner changes live site settings from #admin (no redeploy).
//   POST /api/site-settings  { text, signature }
//   GET  /api/site-settings?geo=1  -> { country, region, enabled, restricted, blocked, notes } for the visitor (IP location)
// `text` is "DegenWild admin settings\n" + JSON { wild_mint?, creator_wallet?, domain?, demo_players?, geo_block_enabled?,
// geo_blocked?, geo_notes?, ts }, signed with the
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
const GEO_CODE = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/; // same as src/geo.ts
const MAX_TEXT = 8000; // room for a long country list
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
  if (!text.startsWith(PREFIX) || text.length > MAX_TEXT) return reply(400, { error: 'Bad request.' });
  if (!(await verify(text, String(body?.signature ?? '')))) return reply(401, { error: 'Only the admin wallet can change settings.' });

  let s: Record<string, unknown>;
  try {
    s = JSON.parse(text.slice(PREFIX.length));
  } catch {
    return reply(400, { error: 'Bad settings.' });
  }
  if (typeof s.ts !== 'number' || Math.abs(Date.now() - s.ts) > MAX_AGE_MS) return reply(400, { error: 'Signature expired, try again.' });

  const patch: Record<string, unknown> = {};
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
  if ('geo_block_enabled' in s) {
    if (typeof s.geo_block_enabled !== 'boolean') return reply(400, { error: 'geo_block_enabled must be true or false.' });
    patch.geo_block_enabled = s.geo_block_enabled;
  }
  if ('geo_blocked' in s) {
    const list = s.geo_blocked;
    if (!Array.isArray(list) || list.length > 300 || !list.every((c) => typeof c === 'string' && GEO_CODE.test(c)))
      return reply(400, { error: 'Country list: use codes like US or UA-43 (max 300).' });
    patch.geo_blocked = [...new Set(list as string[])].sort();
  }
  if ('geo_notes' in s) {
    const n = s.geo_notes as Record<string, unknown>;
    if (!n || typeof n !== 'object' || Array.isArray(n) || !Object.entries(n).every(([k, v]) => GEO_CODE.test(k) && (v === 'legal' || v === 'voluntary')))
      return reply(400, { error: 'Bad country notes.' });
    patch.geo_notes = n;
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

// ---- geographic restriction (read side) ----
type GeoRow = { geo_block_enabled?: boolean; geo_blocked?: string[]; geo_notes?: Record<string, string> };
const PUBLIC_KEY = 'sb_publishable_h_Lw-h0OKGHDLhu9LvpVSA_VOX4jurl'; // same publishable key the browser uses
let geoCache: { at: number; row: GeoRow } | null = null;

async function geoSettings(fresh = false): Promise<GeoRow> {
  if (!fresh && geoCache && Date.now() - geoCache.at < 30_000) return geoCache.row;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || PUBLIC_KEY;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/site_settings?id=eq.1&select=geo_block_enabled,geo_blocked,geo_notes`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
  // before the 0012 migration the columns don't exist (400): treat as "restrictions off"
  const row: GeoRow = r.ok ? (((await r.json()) as GeoRow[])[0] ?? {}) : {};
  geoCache = { at: Date.now(), row };
  return row;
}

/** Is this request's IP location on the owner's list? Exported for other functions. Fails open (null country = allowed). */
export async function geoCheck(req: Request, fresh = false) {
  const country = (req.headers.get('x-vercel-ip-country') ?? '').toUpperCase() || null;
  const sub = (req.headers.get('x-vercel-ip-country-region') ?? '').toUpperCase() || null;
  const region = country && sub ? `${country}-${sub}` : null;
  const row = await geoSettings(fresh).catch((): GeoRow => ({}));
  const enabled = row.geo_block_enabled === true;
  const blocked = row.geo_blocked ?? [];
  const restricted = enabled && !!country && (blocked.includes(country) || (!!region && blocked.includes(region)));
  return { country, region, enabled, restricted, blocked, notes: row.geo_notes ?? {}, ready: 'geo_block_enabled' in row };
}

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  if (!q.has('geo')) return reply(400, { error: 'Use ?geo=1.' });
  return reply(200, await geoCheck(req, q.has('fresh')));
}
