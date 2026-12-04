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

const PREFIX = 'DegenWild marketing\n';
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function setup() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return { store: new SupabaseStore(key), env: envFromProcess() };
}

/** constant-time compare for the shared secret */
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((n, c, i) => n | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
const secretOk = (req: Request) => {
  const s = process.env.MARKETING_SECRET;
  return !!s && s.length >= 24 && same(req.headers.get('x-marketing-secret') ?? '', s);
};

export async function GET(req: Request): Promise<Response> {
  const task = new URL(req.url).searchParams.get('task');
  if (task !== 'overview') return reply(404, { error: 'Unknown task.' });
  const d = setup();
  const e = envFromProcess();
  const base = {
    mode: e.mode,
    autopublish: e.autopublish,
    cluster: e.cluster,
    integrations: {
      database: !!d,
      scheduler: !!process.env.MARKETING_SECRET,
      discordBot: !!e.discord,
      discordChannels: Object.keys(e.discord?.channels ?? {}),
      discordCommands: !!e.discord?.publicKey,
      discordScamWatch: (e.discord?.watch.length ?? 0) > 0,
      xVia: e.buffer ? (e.buffer.draftOnly ? 'buffer-drafts' : 'buffer') : 'manual',
    },
  };
  if (!d) return reply(200, { ...base, ready: false });
  try {
    const [lastTick, token, events] = await Promise.all([d.store.getState('last-tick'), d.store.getState('token'), d.store.getState<{ ready: boolean; slot: number }>('events')]);
    return reply(200, { ...base, ready: true, lastTick, token, scanner: events ? { ready: events.ready, slot: events.slot } : null });
  } catch (err) {
    return reply(200, { ...base, ready: false, error: String(err).includes('marketing_state') ? 'Database tables missing (migration 0011 not applied).' : 'Database error.' });
  }
}

export async function POST(req: Request): Promise<Response> {
  const task = new URL(req.url).searchParams.get('task');

  if (task === 'discord') {
    const pk = process.env.DISCORD_PUBLIC_KEY;
    const body = await req.text();
    if (!pk || !(await verifyInteraction(pk, req.headers.get('x-signature-ed25519') ?? '', req.headers.get('x-signature-timestamp') ?? '', body)))
      return new Response('bad signature', { status: 401 });
    const d = setup();
    const ctx = d ? await policyContext(d.store, d.env).catch(() => null) : null;
    const facts = { site: 'https://www.degenwild.app', verifiedMint: ctx?.verifiedMint ?? null, mintReason: ctx?.mintReason ?? '', x: process.env.X_HANDLE ? `https://x.com/${process.env.X_HANDLE}` : undefined };
    return reply(200, handleInteraction(JSON.parse(body), facts));
  }

  const d = setup();
  if (!d) return reply(503, { error: 'Not set up: SUPABASE_SERVICE_ROLE_KEY missing.' });

  if (task === 'tick') {
    if (!secretOk(req)) return reply(401, { error: 'Bad secret.' });
    return reply(200, await tick(d));
  }

  if (task === 'enqueue') {
    if (!secretOk(req)) return reply(401, { error: 'Bad secret.' });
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
