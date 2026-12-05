// Vercel function: influencer outreach for #admin → Marketing. Nothing here contacts anyone: the owner approves a pitch,
// then sends it himself (mail draft or copy + open profile) and marks it sent. Table public.outreach (migration 0017),
// service role only.
//
//   POST /api/outreach?task=enqueue  agents add researched drafts. Header x-marketing-secret (same secret as the
//                                    marketing cron). Body { items: [...] }. Existing (platform, handle) rows are kept.
//   POST /api/outreach               #admin: { text, signature } signed by the admin wallet.
//                                    text = "DegenWild outreach\n" + JSON { action, id?, ..., ts }
//     action list                    signature valid 12 h, so #admin signs once per session
//     action approve|skip|unskip|sent|followed_up|replied|deal|declined   status changes (5 min signature)
//     action edit { pitch?, follow_up?, terms?, notes? }
// Self-contained on purpose (Vercel loads api/*.ts without bundling): verify() is the same as api/site-settings.ts.
import { address, getAddressEncoder, getBase58Encoder } from '@solana/kit';

const SUPABASE_URL = 'https://qotqwwthqdkarnvymxfy.supabase.co';
const ADMIN = '4VUJ1pCqT1TWQhKFSyDC7EP9HkEAUSGrcaBpYhCEfx7b'; // = PLATFORM_ADMIN
const PREFIX = 'DegenWild outreach\n';
const ACT_AGE = 5 * 60_000;
const LIST_AGE = 12 * 3_600_000;
const STATUS: Record<string, string> = {
  approve: 'approved',
  skip: 'skipped',
  unskip: 'draft',
  sent: 'sent',
  replied: 'replied',
  deal: 'deal',
  declined: 'declined',
};
const STAMP: Record<string, string> = { approve: 'approved_at', sent: 'sent_at', replied: 'replied_at', followed_up: 'followed_up_at' };
const COLS = 'id,created_at,updated_at,name,platform,handle,profile_url,contact,contact_kind,followers,niche,why,tier,risk_notes,evidence_urls,pitch,follow_up,status,approved_at,sent_at,followed_up_at,replied_at,terms,notes,source';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function verify(text: string, sigB58: string): Promise<boolean> {
  try {
    const pub = new Uint8Array(getAddressEncoder().encode(address(ADMIN)));
    const sig = new Uint8Array(getBase58Encoder().encode(sigB58));
    const key = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, sig, new TextEncoder().encode(text));
  } catch {
    return false;
  }
}

function db(path: string, init: RequestInit = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
}

/** Same secret as the marketing cron: MARKETING_SECRET in Vercel, else marketing_state 'cron_secret'. */
async function secretOk(given: string | null): Promise<boolean> {
  if (!given) return false;
  let secret = process.env.MARKETING_SECRET ?? '';
  if (!secret) {
    const r = await db('marketing_state?key=eq.cron_secret&select=value');
    const [row] = r.ok ? ((await r.json()) as { value: string }[]) : [];
    secret = typeof row?.value === 'string' ? row.value : '';
  }
  return !!secret && secret.length === given.length && [...secret].reduce((n, c, i) => n | (c.charCodeAt(0) ^ given.charCodeAt(i)), 0) === 0;
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

function clean(x: Record<string, unknown>) {
  const handle = str(x.handle, 80);
  const pitch = str(x.pitch, 1200);
  const platform = str(x.platform, 20)?.toLowerCase() ?? null;
  if (!handle || !pitch || !platform || !str(x.name, 120)) return null;
  const urls = Array.isArray(x.evidence_urls) ? x.evidence_urls.filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u)).slice(0, 8) : [];
  const profile = str(x.profile_url, 300);
  return {
    name: str(x.name, 120),
    platform,
    handle,
    profile_url: profile && /^https:\/\//.test(profile) ? profile : null,
    contact: str(x.contact, 200),
    contact_kind: str(x.contact_kind, 20),
    followers: typeof x.followers === 'number' && Number.isFinite(x.followers) ? Math.round(x.followers) : null,
    niche: str(x.niche, 200),
    why: str(x.why, 600),
    tier: str(x.tier, 20),
    risk_notes: str(x.risk_notes, 400),
    evidence_urls: urls,
    pitch,
    follow_up: str(x.follow_up, 600),
    source: str(x.source, 40) ?? 'agent',
  };
}

export async function POST(req: Request): Promise<Response> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Outreach is not set up (service key missing).' });
  const task = new URL(req.url).searchParams.get('task');
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return reply(400, { error: 'Bad request.' });

  if (task === 'enqueue') {
    if (!(await secretOk(req.headers.get('x-marketing-secret')))) return reply(401, { error: 'Bad secret.' });
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 100).map((x) => clean(x as Record<string, unknown>)).filter((x) => !!x);
    if (!items.length) return reply(400, { error: 'No valid items.' });
    // existing rows win (the owner may already have approved / edited them)
    const r = await db('outreach?on_conflict=platform,handle', { method: 'POST', headers: { prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(items) });
    if (!r.ok) return reply(502, { error: `db ${r.status}` });
    const added = ((await r.json()) as unknown[]).length;
    return reply(200, { added, skipped: items.length - added });
  }

  const text = String(body.text ?? '');
  if (!text.startsWith(PREFIX) || text.length > 4000) return reply(400, { error: 'Bad request.' });
  if (!(await verify(text, String(body.signature ?? '')))) return reply(401, { error: 'Only the admin wallet can do this.' });
  let a: Record<string, unknown>;
  try {
    a = JSON.parse(text.slice(PREFIX.length));
  } catch {
    return reply(400, { error: 'Bad request.' });
  }
  const action = String(a.action ?? '');
  const age = Date.now() - Number(a.ts ?? 0);
  if (!(age >= -60_000 && age < (action === 'list' ? LIST_AGE : ACT_AGE))) return reply(400, { error: 'Signature expired, sign again.' });

  if (action === 'list') {
    const r = await db(`outreach?select=${COLS}&order=status.asc,tier.asc,followers.desc.nullslast&limit=500`);
    return r.ok ? reply(200, { items: await r.json() }) : reply(502, { error: `db ${r.status}` });
  }

  const id = Number(a.id);
  if (!Number.isInteger(id) || id <= 0) return reply(400, { error: 'Bad id.' });
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };
  if (action === 'edit') {
    for (const k of ['pitch', 'follow_up', 'terms', 'notes'] as const) if (k in a) patch[k] = typeof a[k] === 'string' ? (a[k] as string).slice(0, 1200) : null;
    if ('pitch' in a && !str(a.pitch, 1200)) return reply(400, { error: 'The pitch cannot be empty.' });
  } else if (action in STATUS || action === 'followed_up') {
    if (action in STATUS) patch.status = STATUS[action];
    if (STAMP[action]) patch[STAMP[action]] = now;
  } else return reply(400, { error: 'Unknown action.' });
  const r = await db(`outreach?id=eq.${id}`, { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify(patch) });
  if (!r.ok) return reply(502, { error: `db ${r.status}` });
  const [row] = (await r.json()) as unknown[];
  return row ? reply(200, { item: row }) : reply(404, { error: 'Not found.' });
}

export function GET(): Response {
  return reply(405, { error: 'POST only.' });
}
