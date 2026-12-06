// Vercel function: the DegenWild marketing department (one function on purpose: Vercel Hobby allows 12).
//
//   POST /api/marketing?task=tick       pg_cron, every minute. Header x-marketing-secret.
//   POST /api/marketing?task=enqueue    Claude's agents queue drafts. Header x-marketing-secret. Body { posts: [...] }
//   POST /api/marketing?task=admin      #admin actions, signed by the admin wallet (approve, cancel, retry, edit…)
//   POST /api/marketing?task=discord    Discord Interactions Endpoint (slash commands), Ed25519-signed by Discord
//   GET  /api/marketing?task=overview   #admin → Marketing: mode, integrations (yes/no only), recent errors
//
// Secrets (Vercel env, never in git): MARKETING_SECRET, SUPABASE_SERVICE_ROLE_KEY, DISCORD_BOT_TOKEN, BUFFER_API_KEY.
// This function never holds a wallet key and never sends a Solana transaction.
import { type AdminAction, adminAction, enqueue, envFromProcess, policyContext, tick } from './marketing/core.ts';
import { handleInteraction, verifyInteraction } from './marketing/discord.ts';
import { SupabaseStore } from './marketing/store.ts';
import { verify } from '../api/site-settings.ts';
import { outreachPOST } from './outreach.ts';

const PREFIX = 'DegenWild marketing\n';
/** Vercel: allow up to 60 s (the first ticks read the on-chain history in chunks). */
export const maxDuration = 60;
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function setup() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return { store: new SupabaseStore(key), env: envFromProcess() };
}

/** Non-secret settings (Discord channel ids, invite, public key, mode…) live in marketing_state 'config' so they can be
 * changed without a redeploy. Secrets (bot token, Buffer key) stay in Vercel env only. Env vars win over the stored config. */
async function setupFull() {
  const d = setup();
  if (!d) return null;
  const cfg = (await d.store.getState<Record<string, string>>('config').catch(() => null)) ?? {};
  const merged: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(cfg)) if (!/TOKEN|KEY$|SECRET/.test(k) || k === 'DISCORD_PUBLIC_KEY') merged[k] = typeof v === 'string' ? v : JSON.stringify(v);
  return { store: d.store, env: envFromProcess({ ...merged, ...process.env }) };
}

/** constant-time compare for the shared secret */
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((n, c, i) => n | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
/** The cron's shared secret: MARKETING_SECRET in Vercel, or the one generated inside Supabase (marketing_state 'cron_secret'). */
const secretOk = async (req: Request, store: SupabaseStore) => {
  const s = process.env.MARKETING_SECRET ?? (await store.getState<string>('cron_secret').catch(() => null));
  return !!s && s.length >= 24 && same(req.headers.get('x-marketing-secret') ?? '', s);
};

export async function GET(req: Request): Promise<Response> {
  const task = new URL(req.url).searchParams.get('task');
  if (task !== 'overview') return reply(404, { error: 'Unknown task.' });
  const d = await setupFull().catch(() => setup());
  const e = d?.env ?? envFromProcess();
  const base = {
    mode: e.mode,
    autopublish: e.autopublish,
    cluster: e.cluster,
    integrations: {
      database: !!d,
      scheduler: !!process.env.MARKETING_SECRET || !!(d && (await d.store.getState('cron_secret').catch(() => null))),
      discordBot: !!e.discord,
      discordChannels: Object.keys(e.discord?.channels ?? {}),
      discordCommands: !!e.discord?.publicKey,
      discordScamWatch: (e.discord?.watch.length ?? 0) > 0,
      xVia: e.buffer ? (e.buffer.draftOnly ? 'buffer-drafts' : 'buffer') : 'manual',
    },
  };
  if (!d) return reply(200, { ...base, ready: false });
  try {
    const [lastTick, token, events, buffer] = await Promise.all([d.store.getState('last-tick'), d.store.getState('token'), d.store.getState<{ ready: boolean; slot: number }>('events'), d.store.getState('buffer-check')]);
    return reply(200, { ...base, ready: true, lastTick, token, buffer, scanner: events ? { ready: events.ready, slot: events.slot } : null });
  } catch (err) {
    return reply(200, { ...base, ready: false, error: String(err).includes('marketing_state') ? 'Database tables missing (migration 0011 not applied).' : 'Database error.' });
  }
}

export async function POST(req: Request): Promise<Response> {
  const task = new URL(req.url).searchParams.get('task');
  if (task === 'outreach' || task === 'outreach-enqueue') return outreachPOST(req, task === 'outreach-enqueue' ? 'enqueue' : null);

  if (task === 'discord') {
    const body = await req.text();
    const d0 = await setupFull().catch(() => null);
    const stored = d0 ? await d0.store.getState<Record<string, string>>('config').catch(() => null) : null;
    const pk = process.env.DISCORD_PUBLIC_KEY ?? stored?.DISCORD_PUBLIC_KEY;
    if (!pk || !(await verifyInteraction(pk, req.headers.get('x-signature-ed25519') ?? '', req.headers.get('x-signature-timestamp') ?? '', body)))
      return new Response('bad signature', { status: 401 });
    const d = await setupFull().catch(() => null);
    const ctx = d ? await policyContext(d.store, d.env).catch(() => null) : null;
    const facts = { site: 'https://www.degenwild.app', verifiedMint: ctx?.verifiedMint ?? null, mintReason: ctx?.mintReason ?? '', x: `https://x.com/${d?.env.xHandle ?? 'DegenWild'}` }; // X_HANDLE is unset in prod: /links showed no X link
    return reply(200, handleInteraction(JSON.parse(body), facts));
  }

  const d = await setupFull();
  if (!d) return reply(503, { error: 'Not set up: SUPABASE_SERVICE_ROLE_KEY missing.' });

  if (task === 'tick') {
    if (!(await secretOk(req, d.store as SupabaseStore))) return reply(401, { error: 'Bad secret.' });
    try {
      return reply(200, await tick(d));
    } catch (e) {
      return reply(500, { error: String((e as Error)?.stack ?? e).slice(0, 600) });
    }
  }

  if (task === 'enqueue') {
    if (!(await secretOk(req, d.store as SupabaseStore))) return reply(401, { error: 'Bad secret.' });
    const body = (await req.json().catch(() => null)) as { posts?: unknown[] } | null;
    if (!Array.isArray(body?.posts) || body.posts.length > 50) return reply(400, { error: 'Body: { posts: [...] } (max 50).' });
    const ctx = await policyContext(d.store, d.env);
    const results = [];
    for (const p of body.posts as Parameters<typeof enqueue>[1][]) {
      if (!p || !['x', 'discord'].includes(p.platform) || !Array.isArray(p.parts) || typeof p.source !== 'string') {
        results.push({ ok: false, reason: 'refused', errors: ['malformed post'] });
        continue;
      }
      results.push(await enqueue(d, p, ctx));
    }
    return reply(200, { results });
  }

  if (task === 'admin') {
    const body = (await req.json().catch(() => null)) as { text?: string; signature?: string } | null;
    const text = String(body?.text ?? '');
    if (!text.startsWith(PREFIX) || text.length > 8000) return reply(400, { error: 'Bad request.' });
    if (!(await verify(text, String(body?.signature ?? '')))) return reply(401, { error: 'Only the admin wallet can do this.' });
    let a: AdminAction & { ts?: number };
    try {
      a = JSON.parse(text.slice(PREFIX.length));
    } catch {
      return reply(400, { error: 'Bad action.' });
    }
    if (typeof a.ts !== 'number' || Math.abs(Date.now() - a.ts) > 5 * 60_000) return reply(400, { error: 'Signature expired, try again.' });
    const r = await adminAction(d, a);
    return reply(r.ok ? 200 : 400, r);
  }

  return reply(404, { error: 'Unknown task.' });
}
