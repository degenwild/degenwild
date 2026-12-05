// Vercel function: the owner changes live site settings from #admin (no redeploy).
//   POST /api/site-settings  { text, signature }
//   GET  /api/site-settings?geo=1  -> { country, region, enabled, restricted, blocked, notes } for the visitor (IP location)
// `text` is "DegenWild admin settings\n" + JSON { wild_mint?, creator_wallet?, domain?, demo_players?, maintenance?, geo_block_enabled?,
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
  const kyc = new URL(req.url).searchParams.get('kyc');
  if (kyc === 'start') return kycStart(req);
  if (kyc === 'admin') return kycAdmin(req);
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
  if ('maintenance' in s) {
    if (typeof s.maintenance !== 'boolean') return reply(400, { error: 'maintenance must be true or false.' });
    patch.maintenance = s.maintenance;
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
  for (const k of ['usernames_live', 'holder_live'] as const) {
    if (k in s) {
      if (typeof s[k] !== 'boolean') return reply(400, { error: `${k} must be true or false.` });
      patch[k] = s[k];
    }
  }
  if ('mainnet_at' in s) {
    const v = s.mainnet_at;
    if (v !== null && (typeof v !== 'string' || Number.isNaN(Date.parse(v)))) return reply(400, { error: 'mainnet_at must be a date or null.' });
    patch.mainnet_at = v === null ? null : new Date(v as string).toISOString();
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
  if (q.get('kyc') === 'status') return kycStatus(req);
  if (!q.has('geo')) return reply(400, { error: 'Use ?geo=1.' });
  return reply(200, await geoCheck(req, q.has('fresh')));
}

// ---- KYC for wager race winners (Didit hosted verification) ----
//   POST ?kyc=start   { text: "DegenWild KYC\n" + JSON {wallet, ts}, signature }  (signed by that wallet) -> { url }
//   GET  ?kyc=status&wallet=…                                                     -> { required, status }
//   POST ?kyc=admin   { text: PREFIX + JSON {kyc: {action, wallet?, note?}, ts}, signature } (admin) -> list / changes
// Env: DIDIT_API_KEY, DIDIT_WORKFLOW_ID (Didit Business Console). Without them KYC answers 503 "not set up".
// We keep only: status, document country (alpha-2), 18+ yes/no. Names, birth dates and images stay with Didit.
const KYC_PREFIX = 'DegenWild KYC\n';
const DIDIT = 'https://verification.didit.me/v3';
const FINAL = new Set(['Approved', 'Declined']);
type KycRow = { wallet: string; required: boolean; note: string | null; status: string; session_id: string | null; doc_country: string | null; adult: boolean | null; checked_at: string | null; decided_at: string | null; created_at: string };

// ISO 3166-1 alpha-3 -> alpha-2 (Didit reports the document's issuing_state as alpha-3; our geo list is alpha-2)
const ISO3 = Object.fromEntries(
  ('AFG:AF ALA:AX ALB:AL DZA:DZ ASM:AS AND:AD AGO:AO AIA:AI ATA:AQ ATG:AG ARG:AR ARM:AM ABW:AW AUS:AU AUT:AT AZE:AZ BHS:BS BHR:BH BGD:BD BRB:BB BLR:BY BEL:BE BLZ:BZ ' +
    'BEN:BJ BMU:BM BTN:BT BOL:BO BES:BQ BIH:BA BWA:BW BVT:BV BRA:BR IOT:IO BRN:BN BGR:BG BFA:BF BDI:BI CPV:CV KHM:KH CMR:CM CAN:CA CYM:KY CAF:CF TCD:TD CHL:CL CHN:CN ' +
    'CXR:CX CCK:CC COL:CO COM:KM COG:CG COD:CD COK:CK CRI:CR CIV:CI HRV:HR CUB:CU CUW:CW CYP:CY CZE:CZ DNK:DK DJI:DJ DMA:DM DOM:DO ECU:EC EGY:EG SLV:SV GNQ:GQ ERI:ER ' +
    'EST:EE SWZ:SZ ETH:ET FLK:FK FRO:FO FJI:FJ FIN:FI FRA:FR GUF:GF PYF:PF ATF:TF GAB:GA GMB:GM GEO:GE DEU:DE GHA:GH GIB:GI GRC:GR GRL:GL GRD:GD GLP:GP GUM:GU GTM:GT ' +
    'GGY:GG GIN:GN GNB:GW GUY:GY HTI:HT HMD:HM VAT:VA HND:HN HKG:HK HUN:HU ISL:IS IND:IN IDN:ID IRN:IR IRQ:IQ IRL:IE IMN:IM ISR:IL ITA:IT JAM:JM JPN:JP JEY:JE JOR:JO ' +
    'KAZ:KZ KEN:KE KIR:KI PRK:KP KOR:KR KWT:KW KGZ:KG LAO:LA LVA:LV LBN:LB LSO:LS LBR:LR LBY:LY LIE:LI LTU:LT LUX:LU MAC:MO MDG:MG MWI:MW MYS:MY MDV:MV MLI:ML MLT:MT ' +
    'MHL:MH MTQ:MQ MRT:MR MUS:MU MYT:YT MEX:MX FSM:FM MDA:MD MCO:MC MNG:MN MNE:ME MSR:MS MAR:MA MOZ:MZ MMR:MM NAM:NA NRU:NR NPL:NP NLD:NL NCL:NC NZL:NZ NIC:NI NER:NE ' +
    'NGA:NG NIU:NU NFK:NF MKD:MK MNP:MP NOR:NO OMN:OM PAK:PK PLW:PW PSE:PS PAN:PA PNG:PG PRY:PY PER:PE PHL:PH PCN:PN POL:PL PRT:PT PRI:PR QAT:QA REU:RE ROU:RO RUS:RU ' +
    'RWA:RW BLM:BL SHN:SH KNA:KN LCA:LC MAF:MF SPM:PM VCT:VC WSM:WS SMR:SM STP:ST SAU:SA SEN:SN SRB:RS SYC:SC SLE:SL SGP:SG SXM:SX SVK:SK SVN:SI SLB:SB SOM:SO ZAF:ZA ' +
    'SGS:GS SSD:SS ESP:ES LKA:LK SDN:SD SUR:SR SJM:SJ SWE:SE CHE:CH SYR:SY TWN:TW TJK:TJ TZA:TZ THA:TH TLS:TL TGO:TG TKL:TK TON:TO TTO:TT TUN:TN TUR:TR TKM:TM TCA:TC ' +
    'TUV:TV UGA:UG UKR:UA ARE:AE GBR:GB USA:US UMI:UM URY:UY UZB:UZ VUT:VU VEN:VE VNM:VN VGB:VG VIR:VI WLF:WF ESH:EH YEM:YE ZMB:ZM ZWE:ZW XKX:XK')
    .split(' ')
    .map((p) => p.split(':')),
);

async function db<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=representation', ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error(`Database error ${r.status}.`);
  const t = await r.text();
  return (t ? JSON.parse(t) : undefined) as T;
}
const kycRow = async (wallet: string) => (await db<KycRow[]>(`kyc_checks?wallet=eq.${wallet}`))[0] ?? null;
const kycPatch = (wallet: string, patch: Partial<KycRow>) => db<KycRow[]>(`kyc_checks?wallet=eq.${wallet}`, { method: 'PATCH', body: JSON.stringify(patch) });

function diditEnv() {
  const key = process.env.DIDIT_API_KEY, workflow = process.env.DIDIT_WORKFLOW_ID;
  return key && workflow ? { key, workflow } : null;
}

/** 18+ from an ISO date of birth, without keeping the date. */
function adultFrom(dob: unknown): boolean | null {
  if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const d = new Date(dob.slice(0, 10) + 'T00:00:00Z'), now = new Date();
  const age = now.getUTCFullYear() - d.getUTCFullYear() - (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate()) ? 1 : 0);
  return age >= 18;
}

/** Pull the latest decision from Didit for an open session and keep only status / country / 18+. */
async function refreshKyc(row: KycRow, force = false): Promise<KycRow> {
  const env = diditEnv();
  if (!env || !row.session_id || FINAL.has(row.status)) return row;
  if (!force && row.checked_at && Date.now() - Date.parse(row.checked_at) < 20_000) return row;
  const r = await fetch(`${DIDIT}/session/${row.session_id}/decision/`, { headers: { 'x-api-key': env.key } });
  if (!r.ok) return row;
  const d = (await r.json()) as { status?: string; id_verifications?: { issuing_state?: string; date_of_birth?: string }[] };
  const idv = d.id_verifications?.[0];
  const status = String(d.status ?? row.status);
  const patch: Partial<KycRow> = { status, checked_at: new Date().toISOString() };
  if (idv?.issuing_state) patch.doc_country = ISO3[idv.issuing_state.toUpperCase()] ?? null;
  if (idv?.date_of_birth) patch.adult = adultFrom(idv.date_of_birth);
  if (FINAL.has(status)) patch.decided_at = new Date().toISOString();
  const [u] = await kycPatch(row.wallet, patch);
  return u ?? { ...row, ...patch };
}

async function kycStart(req: Request): Promise<Response> {
  const env = diditEnv();
  if (!env || !process.env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Identity checks are not set up yet.' });
  const body = (await req.json().catch(() => null)) as { text?: string; signature?: string } | null;
  const text = String(body?.text ?? '');
  if (!text.startsWith(KYC_PREFIX) || text.length > 300) return reply(400, { error: 'Bad request.' });
  let m: { wallet?: string; ts?: number };
  try {
    m = JSON.parse(text.slice(KYC_PREFIX.length));
  } catch {
    return reply(400, { error: 'Bad request.' });
  }
  const wallet = String(m.wallet ?? '');
  if (!B58.test(wallet) || typeof m.ts !== 'number' || Math.abs(Date.now() - m.ts) > MAX_AGE_MS) return reply(400, { error: 'Signature expired, try again.' });
  if (!(await verify(text, String(body?.signature ?? ''), wallet))) return reply(401, { error: 'Sign with the winning wallet.' });
  const row = await kycRow(wallet);
  if (!row?.required) return reply(403, { error: 'This wallet has no prize waiting for an identity check.' });
  if (row.status === 'Approved') return reply(409, { error: 'Already verified.' });
  // Didit returns the same unfinished session for the same vendor_data, so retries don't cost extra
  const r = await fetch(`${DIDIT}/session/`, {
    method: 'POST',
    headers: { 'x-api-key': env.key, 'content-type': 'application/json' },
    body: JSON.stringify({ workflow_id: env.workflow, vendor_data: wallet, callback: 'https://www.degenwild.app/#wagers', language: 'en' }),
  });
  if (!r.ok) return reply(502, { error: `Verification service error ${r.status}.` });
  const s = (await r.json()) as { session_id?: string; url?: string; status?: string };
  if (!s.url || !s.session_id) return reply(502, { error: 'Verification service gave no link.' });
  await kycPatch(wallet, { session_id: s.session_id, status: s.status ?? 'Not Started', checked_at: new Date().toISOString(), decided_at: null });
  return reply(200, { url: s.url });
}

async function kycStatus(req: Request): Promise<Response> {
  const wallet = new URL(req.url).searchParams.get('wallet') ?? '';
  if (!B58.test(wallet)) return reply(400, { error: 'Bad wallet.' });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return reply(200, { required: false, status: null, ready: false });
  let row = await kycRow(wallet).catch(() => null);
  if (row?.required) row = await refreshKyc(row).catch(() => row);
  // public answer: no country, no age
  return reply(200, { required: !!row?.required, status: row?.status ?? null, ready: !!diditEnv() });
}

async function kycAdmin(req: Request): Promise<Response> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not set up: add SUPABASE_SERVICE_ROLE_KEY in Vercel.' });
  const body = (await req.json().catch(() => null)) as { text?: string; signature?: string } | null;
  const text = String(body?.text ?? '');
  if (!text.startsWith(PREFIX) || text.length > 1000) return reply(400, { error: 'Bad request.' });
  if (!(await verify(text, String(body?.signature ?? '')))) return reply(401, { error: 'Only the admin wallet can do this.' });
  let s: { kyc?: { action?: string; wallet?: string; note?: string }; ts?: number };
  try {
    s = JSON.parse(text.slice(PREFIX.length));
  } catch {
    return reply(400, { error: 'Bad request.' });
  }
  if (typeof s.ts !== 'number' || Math.abs(Date.now() - s.ts) > MAX_AGE_MS) return reply(400, { error: 'Signature expired, try again.' });
  const a = s.kyc ?? {};
  const wallet = String(a.wallet ?? '').trim();
  const needWallet = () => (B58.test(wallet) ? null : reply(400, { error: 'Not a valid Solana address.' }));
  switch (a.action) {
    case 'list': {
      const rows = await db<KycRow[]>('kyc_checks?order=created_at.desc&limit=200');
      const fresh = await Promise.all(rows.map((r) => (r.required ? refreshKyc(r).catch(() => r) : r)));
      return reply(200, { ok: true, rows: fresh, ready: !!diditEnv() });
    }
    case 'require': {
      const bad = needWallet();
      if (bad) return bad;
      const note = a.note ? String(a.note).slice(0, 120) : null;
      await db('kyc_checks', { method: 'POST', body: JSON.stringify({ wallet, required: true, note }), headers: { prefer: 'resolution=merge-duplicates,return=minimal' } });
      return reply(200, { ok: true });
    }
    case 'unrequire': {
      const bad = needWallet();
      if (bad) return bad;
      await kycPatch(wallet, { required: false });
      return reply(200, { ok: true });
    }
    case 'refresh': {
      const bad = needWallet();
      if (bad) return bad;
      const row = await kycRow(wallet);
      return reply(200, { ok: true, row: row ? await refreshKyc(row, true) : null });
    }
    case 'reset': {
      // a declined/expired check can be retried: start over with a new Didit session
      const bad = needWallet();
      if (bad) return bad;
      await kycPatch(wallet, { status: 'Required', session_id: null, doc_country: null, adult: null, decided_at: null, checked_at: null, required: true });
      return reply(200, { ok: true });
    }
  }
  return reply(400, { error: 'Unknown action.' });
}
