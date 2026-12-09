// The marketing department's engine. Runs once a minute (Supabase pg_cron -> /api/marketing?task=tick), so nothing
// depends on a computer staying on. Each tick:
//   1. verifies the $WILD token (cached 10 min)
//   2. turns new on-chain results into drafts (events.ts), within daily caps
//   3. publishes due, approved posts (Discord bot / Buffer for X / manual X queue), re-checking the policy first
//   4. reads new Discord messages and flags scams to the moderators
//   5. writes the daily (and Monday: weekly) report once
// Modes: off = nothing runs; dry = everything runs but nothing is sent (payloads logged); live = sends.
import { COMMANDS, type DiscordEnv, memberCount, registerCommands, scanForScams, sendDiscord } from './discord.ts';
import { DEFAULT_EVENTS, type Draft, type EventConfig, scanEvents } from './events.ts';
import { type Part, type PolicyContext, check } from './policy.ts';
import { buildReport, reportText } from './reports.ts';
import type { NewPost, Post, Store } from './store.ts';
import { launchPack } from './launch.ts';
import { verifyToken } from './token.ts';
import { type BufferEnv, bufferCheck, bufferMetrics, createPostMutation, sendViaBuffer } from './x.ts';

export type Mode = 'off' | 'dry' | 'live';
export type Env = {
  mode: Mode;
  /** routine posts (no sensitive rule hit) publish without approval; false = everything waits for the owner */
  autopublish: boolean;
  cluster: 'devnet' | 'mainnet';
  mainnetRpc: string;
  discord: DiscordEnv | null;
  staffRoles: string[];
  buffer: BufferEnv | null;
  events: EventConfig;
  xHandle?: string;
};

export function envFromProcess(p: Record<string, string | undefined> = process.env): Env {
  const json = <T>(s: string | undefined, d: T): T => {
    try {
      return s ? (JSON.parse(s) as T) : d;
    } catch {
      return d;
    }
  };
  const list = (s?: string) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const mode = (['off', 'dry', 'live'].includes(p.MARKETING_MODE ?? '') ? p.MARKETING_MODE : 'dry') as Mode;
  return {
    mode,
    autopublish: p.MARKETING_AUTOPUBLISH === 'true',
    cluster: p.MARKETING_CLUSTER === 'mainnet' ? 'mainnet' : 'devnet',
    mainnetRpc: p.HOLDERS_RPC_URL ?? p.MAINNET_RPC_URL ?? (p.FAUCET_RPC_URL?.includes('devnet') ? p.FAUCET_RPC_URL.replace('devnet', 'mainnet') : undefined) ?? 'https://api.mainnet-beta.solana.com',
    discord: p.DISCORD_BOT_TOKEN
      ? { token: p.DISCORD_BOT_TOKEN, channels: json(p.DISCORD_CHANNELS, {}), watch: list(p.DISCORD_WATCH), publicKey: p.DISCORD_PUBLIC_KEY, invite: p.DISCORD_INVITE, appId: p.DISCORD_APP_ID }
      : null,
    staffRoles: list(p.DISCORD_STAFF_ROLES),
    buffer: p.BUFFER_API_KEY && p.BUFFER_X_CHANNEL_ID && p.BUFFER_ORG_ID ? { apiKey: p.BUFFER_API_KEY, channelId: p.BUFFER_X_CHANNEL_ID, organizationId: p.BUFFER_ORG_ID, draftOnly: p.BUFFER_DRAFT_ONLY === 'true' } : null,
    events: { ...DEFAULT_EVENTS, cluster: p.MARKETING_CLUSTER === 'mainnet' ? 'mainnet' : 'devnet', ...json<Partial<EventConfig>>(p.MARKETING_EVENTS, {}) },
    xHandle: p.X_HANDLE,
  };
}

/** What a send would have done, recorded in dry mode (and by the demo). */
export type Sent = { postId: number; platform: string; target: string | null; request: unknown };
export type Deps = {
  store: Store;
  env: Env;
  now?: Date;
  /** username for an address (on-chain), falls back to a short address */
  nameOf?: (a: string) => Promise<string>;
  /** dry-mode / test sink */
  sent?: Sent[];
  /** test hook: make sends fail */
  failSend?: (p: Post) => string | null;
};

const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export async function policyContext(store: Store, env: Env, force = false): Promise<PolicyContext & { mintReason: string }> {
  type Cached = { at: number; mint: string | null; verified: boolean; reason: string };
  const cached = await store.getState<Cached>('token');
  const settings = await store.siteSettings();
  let t = cached;
  if (force || !t || t.mint !== settings.wild_mint || Date.now() - t.at > 10 * 60_000) {
    const v = await verifyToken(settings.wild_mint, env.mainnetRpc);
    t = { at: Date.now(), ...v };
    await store.setState('token', t);
    if (cached && cached.verified !== t.verified) await store.log(t.verified ? 'info' : 'warn', 'token-status', { mint: t.mint, verified: t.verified, reason: t.reason });
  }
  return { cluster: env.cluster, verifiedMint: t.verified ? t.mint : null, discordInvite: env.discord?.invite, mintReason: t.reason };
}

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h.toString(36);
};

export type EnqueueInput = { platform: 'x' | 'discord'; target?: string | null; category: string; parts: Part[]; scheduled_at?: string; dedupe_key?: string; source: string };
export type EnqueueResult = { ok: true; id: number; status: Post['status']; sensitive: string[] } | { ok: false; reason: 'refused' | 'duplicate'; errors?: string[]; dedupe_key?: string };

/** Queue a post. Refused if the policy has errors; waits for approval if sensitive or autopublish is off. */
export async function enqueue(d: Deps, input: EnqueueInput, ctx?: PolicyContext, ownerApproved = false): Promise<EnqueueResult> {
  const c = ctx ?? (await policyContext(d.store, d.env));
  const v = check(input.parts, input.platform, c);
  if (input.platform === 'discord' && !input.target) v.errors.push('Discord post needs a target channel');
  if (v.errors.length) {
    await d.store.log('warn', 'refused', { source: input.source, platform: input.platform, errors: v.errors, text: input.parts[0]?.text.slice(0, 200) });
    return { ok: false, reason: 'refused', errors: v.errors };
  }
  // ownerApproved: queued by the owner's own signed action (the launch button), so it is approved by that signature
  // #wins: the owner asked for on-chain win highlights to land there on their own (still policy-checked, never sensitive ones)
  const autoWin = input.platform === 'discord' && input.target === 'wins' && input.source.startsWith('event:');
  const routine = ownerApproved || (!v.sensitive.length && (d.env.autopublish || autoWin));
  const row: NewPost = {
    platform: input.platform,
    target: input.platform === 'discord' ? (input.target ?? null) : null,
    category: input.category,
    parts: input.parts,
    scheduled_at: input.scheduled_at ?? (d.now ?? new Date()).toISOString(),
    status: routine ? 'approved' : 'needs_approval',
    sensitive: v.sensitive,
    dedupe_key: input.dedupe_key ?? `${input.platform}:${input.target ?? ''}:${hash(input.parts.map((p) => p.text).join('\n'))}`,
    source: input.source,
  };
  const r = await d.store.insertPost(row);
  if (r === 'duplicate') {
    await d.store.log('info', 'duplicate', { dedupe_key: row.dedupe_key, source: input.source });
    return { ok: false, reason: 'duplicate', dedupe_key: row.dedupe_key };
  }
  if (ownerApproved) {
    // the owner's signed click is the approval: stamp it, or the sender treats sensitive posts as unapproved
    r.approved_at = (d.now ?? new Date()).toISOString();
    await d.store.updatePost(r.id, { approved_at: r.approved_at });
  }
  await d.store.log('info', 'queued', { status: r.status, sensitive: r.sensitive, source: r.source }, r.id);
  if (r.status === 'needs_approval') await notify(d, `Needs your approval in #admin → Marketing: #${r.id} (${r.platform}${r.target ? ` #${r.target}` : ''}, ${r.category}${r.sensitive.length ? `; ${r.sensitive.join(', ')}` : ''}).`);
  return { ok: true, id: r.id, status: r.status, sensitive: r.sensitive };
}

/** Message to the moderators' channel (approval requests, failures, scam flags). Logged when Discord isn't set up. */
async function notify(d: Deps, text: string) {
  await d.store.log('info', 'notify', { text });
  if (d.env.mode !== 'live' || !d.env.discord?.channels.mods) {
    d.sent?.push({ postId: 0, platform: 'discord', target: 'mods', request: { content: text } });
    return;
  }
  await sendDiscord(d.env.discord, 'mods', text).catch((e) => d.store.log('error', 'notify-failed', { error: String(e) }));
}

async function send(d: Deps, p: Post): Promise<{ status: 'published' | 'manual'; id: string | null; url: string | null }> {
  const fail = d.failSend?.(p);
  if (fail) throw new Error(fail);
  const images = p.parts.flatMap((x) => (x.media ?? []).filter((m) => m.kind === 'image').map((m) => m.url));
  if (p.platform === 'discord') {
    const text = p.parts[0].text;
    if (d.env.mode !== 'live' || !d.env.discord) {
      d.sent?.push({ postId: p.id, platform: 'discord', target: p.target, request: { channel: p.target, content: text, embeds: images.map((url) => ({ image: { url } })), allowed_mentions: { parse: [] } } });
      await d.store.log('info', 'dry-send', { platform: 'discord', target: p.target }, p.id);
      return { status: 'published', id: 'dry-run', url: null };
    }
    const r = await sendDiscord(d.env.discord, p.target ?? '', text, images, p.sensitive.includes('mass-ping'));
    return { status: 'published', id: r.id, url: r.url };
  }
  // X
  if (!d.env.buffer) return { status: 'manual', id: null, url: null };
  if (d.env.mode !== 'live') {
    const fakeAssets = p.parts.map((x) => ({ text: x.text, assets: (x.media ?? []).length ? `, assets: [${(x.media ?? []).map((m) => `{ ${m.kind}: { id: "<uploaded ${m.url}>" } }`).join(', ')}]` : '' }));
    d.sent?.push({ postId: p.id, platform: 'x', target: 'buffer', request: createPostMutation(d.env.buffer, fakeAssets, new Date((d.now ?? new Date()).getTime() + 120_000).toISOString()) });
    await d.store.log('info', 'dry-send', { platform: 'x' }, p.id);
    return { status: 'published', id: 'dry-run', url: null };
  }
  const r = await sendViaBuffer(d.env.buffer, p.parts, d.now);
  return { status: 'published', id: r.id, url: r.url };
}

/** Publish due posts: re-check the policy, claim the row (no double send), send, retry with backoff, give up after 5. */
export async function publishDue(d: Deps, ctx: PolicyContext, limit = 5) {
  const now = d.now ?? new Date();
  // a post stuck in 'sending' means a crash mid-send: we can't know if it went out, so never resend automatically
  for (const p of await d.store.listPosts({ status: ['sending'] })) {
    if (now.getTime() - Date.parse(p.scheduled_at) > 10 * 60_000) {
      await d.store.transition(p.id, 'sending', 'failed', { last_error: 'interrupted while sending: check the channel, then retry or cancel' });
      await notify(d, `Post #${p.id} was interrupted while sending. Check ${p.platform} before retrying it.`);
    }
  }
  const out: { id: number; result: string }[] = [];
  for (const p of await d.store.duePosts(now, limit)) {
    const v = check(p.parts, p.platform, ctx);
    if (v.errors.length) {
      await d.store.transition(p.id, 'approved', 'failed', { last_error: `policy: ${v.errors.join('; ')}` });
      await d.store.log('warn', 'refused-at-send', { errors: v.errors }, p.id);
      await notify(d, `Post #${p.id} was stopped before sending: ${v.errors.join('; ')}`);
      out.push({ id: p.id, result: 'refused' });
      continue;
    }
    const newSensitive = v.sensitive.filter((s) => !p.sensitive.includes(s));
    if (newSensitive.length || (p.sensitive.length && !p.approved_at)) {
      await d.store.transition(p.id, 'approved', 'needs_approval', { sensitive: [...new Set([...p.sensitive, ...v.sensitive])] });
      out.push({ id: p.id, result: 'needs-approval' });
      continue;
    }
    if (!(await d.store.transition(p.id, 'approved', 'sending', { attempts: p.attempts + 1 }))) continue; // another tick has it
    try {
      const r = await send(d, p);
      await d.store.transition(p.id, 'sending', r.status, { external_id: r.id, external_url: r.url, published_at: r.status === 'published' ? now.toISOString() : null, last_error: null });
      await d.store.log('info', r.status === 'manual' ? 'manual-x' : 'published', { platform: p.platform, target: p.target, id: r.id }, p.id);
      out.push({ id: p.id, result: r.status });
    } catch (e) {
      const msg = String((e as Error).message ?? e).slice(0, 300);
      if (p.attempts + 1 >= 5) {
        await d.store.transition(p.id, 'sending', 'failed', { last_error: msg });
        await d.store.log('error', 'failed', { error: msg }, p.id);
        await notify(d, `Post #${p.id} (${p.platform}) failed 5 times: ${msg}`);
        out.push({ id: p.id, result: 'failed' });
      } else {
        const retryAt = new Date(now.getTime() + 2 ** (p.attempts + 1) * 60_000).toISOString();
        await d.store.transition(p.id, 'sending', 'approved', { last_error: msg, scheduled_at: retryAt });
        await d.store.log('warn', 'retry', { error: msg, retryAt }, p.id);
        out.push({ id: p.id, result: `retry at ${retryAt}` });
      }
    }
  }
  return out;
}

async function capDrafts(d: Deps, drafts: Draft[]) {
  const now = d.now ?? new Date();
  const dayStart = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const today = await d.store.listPosts({ since: dayStart, sourcePrefix: 'event:', limit: 500 });
  const used = { x: today.filter((p) => p.platform === 'x').length, discord: today.filter((p) => p.platform === 'discord').length };
  const keep: Draft[] = [];
  for (const dr of [...drafts].sort((a, b) => (b.rank ?? Infinity) - (a.rank ?? Infinity))) {
    // milestones always go out; highlights respect the daily cap, biggest pots first
    if (dr.source !== 'event:milestone' && used[dr.platform] >= d.env.events.dailyCap[dr.platform]) {
      await d.store.log('info', 'capped', { dedupe_key: dr.dedupe_key });
      continue;
    }
    used[dr.platform]++;
    keep.push(dr);
  }
  return keep;
}

export async function tick(d: Deps) {
  const now = d.now ?? new Date();
  if (d.env.mode === 'off') return { mode: 'off' };
  // one tick at a time
  const lock = await d.store.getState<{ until: number }>('lock');
  if (lock && lock.until > now.getTime()) return { skipped: 'locked' };
  await d.store.setState('lock', { until: now.getTime() + 50_000 });
  const report: Record<string, unknown> = { mode: d.env.mode };
  try {
    const ctx = await policyContext(d.store, d.env);
    report.token = { verified: !!ctx.verifiedMint, reason: ctx.mintReason };

    const nameOf = d.nameOf ?? (async (a: string) => shortAddr(a));
    const drafts = await capDrafts(d, await scanEvents(d.store, d.env.events, nameOf, 2));
    const queued = [];
    for (const dr of drafts) queued.push(await enqueue(d, dr, ctx));
    report.events = queued;

    report.published = await publishDue(d, ctx);

    // Buffer key health, read-only, at most once an hour (free plan: 600 requests/day)
    if (d.env.buffer && !d.sent) {
      const last = await d.store.getState<{ at: number }>('buffer-check');
      if (!last || now.getTime() - last.at > 3_600_000) {
        const r = await bufferCheck(d.env.buffer).catch((e) => ({ ok: false, error: String(e).slice(0, 200) }));
        await d.store.setState('buffer-check', { at: now.getTime(), ...r });
      }
    }

    // slash commands: (re)register once whenever the command list changes and the bot token is set
    if (d.env.discord?.appId && !d.sent) {
      const want = JSON.stringify(COMMANDS);
      if ((await d.store.getState<string>('discord-commands')) !== want) {
        await registerCommands(d.env.discord)
          .then(() => d.store.setState('discord-commands', want))
          .then(() => d.store.log('info', 'discord-commands-registered', { count: COMMANDS.length }))
          .catch((e) => d.store.log('error', 'discord-commands-failed', { error: String(e) }));
      }
    }

    if (d.env.discord?.watch.length && d.env.mode === 'live') {
      const cursors = (await d.store.getState<Record<string, string>>('discord-cursors')) ?? {};
      const flags = await scanForScams(d.env.discord, cursors, ctx.verifiedMint, d.env.staffRoles).catch(async (e) => {
        await d.store.log('error', 'scam-scan-failed', { error: String(e) });
        return [];
      });
      await d.store.setState('discord-cursors', cursors);
      for (const f of flags) {
        await d.store.log('warn', 'scam-flag', f);
        await notify(d, `Possible scam in <#${f.channel}> by ${f.author} (<@${f.authorId}>): ${f.reasons.join('; ')}\n> ${f.excerpt.replace(/\n/g, ' ')}\nhttps://discord.com/channels/@me/${f.channel}/${f.messageId}`);
      }
      report.flags = flags.length;
    }

    // reports only once the scanner has caught up (keeps the first ticks short)
    const sc = await d.store.getState<{ ready: boolean }>('events');
    if (sc?.ready) report.reports = await maybeReports(d, now);
  } catch (e) {
    await d.store.log('error', 'tick-failed', { error: String((e as Error).message ?? e) });
    report.error = String(e);
  } finally {
    await d.store.setState('lock', { until: 0 });
  }
  await d.store.setState('last-tick', { at: now.toISOString(), ...report });
  return report;
}

async function maybeReports(d: Deps, now: Date) {
  const made: string[] = [];
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  if (now.getTime() - today.getTime() < 5 * 60_000) return made; // give history-sync 5 minutes to catch up
  const extras = async () => ({
    discord: d.env.discord?.invite ? await memberCount(d.env.discord.invite) : null,
    x: d.env.buffer && d.env.mode === 'live' ? await xTotals(d) : null,
  });
  const yesterday = new Date(today.getTime() - 86_400_000);
  const last = await d.store.getState<string>('report-day');
  if (last !== yesterday.toISOString()) {
    const r = await buildReport(d.store, 'day', yesterday, d.env.cluster, await extras());
    if (await d.store.saveReport('day', yesterday, r)) {
      await notify(d, reportText(r));
      made.push('day');
    }
    await d.store.setState('report-day', yesterday.toISOString());
  }
  if (now.getUTCDay() === 1) {
    const weekStart = new Date(today.getTime() - 7 * 86_400_000);
    const lastW = await d.store.getState<string>('report-week');
    if (lastW !== weekStart.toISOString()) {
      const r = await buildReport(d.store, 'week', weekStart, d.env.cluster, await extras());
      if (await d.store.saveReport('week', weekStart, r)) {
        await notify(d, reportText(r));
        made.push('week');
      }
      await d.store.setState('report-week', weekStart.toISOString());
    }
  }
  return made;
}

/** Sum of Buffer metrics over X posts published in the last 7 days (Buffer refreshes them daily). */
async function xTotals(d: Deps) {
  const since = new Date((d.now ?? new Date()).getTime() - 7 * 86_400_000);
  const posts = (await d.store.listPosts({ status: ['published'], platform: 'x', since, limit: 50 })).filter((p) => p.external_id && p.external_id !== 'dry-run');
  const total: Record<string, number> = {};
  for (const p of posts) {
    const m = await bufferMetrics(d.env.buffer!, p.external_id!).catch(() => ({}) as Record<string, number>);
    for (const [k, v] of Object.entries(m)) total[k] = (total[k] ?? 0) + Number(v || 0);
  }
  return total;
}

// ---------- admin actions (signed by the admin wallet in #admin) ----------

export type AdminAction =
  | { action: 'approve' | 'reject' | 'cancel' | 'retry'; id: number }
  | { action: 'mark_posted'; id: number; url?: string }
  | { action: 'edit'; id: number; parts: Part[]; scheduled_at?: string }
  | { action: 'create'; post: EnqueueInput }
  | { action: 'launch'; mint: string; creator: string };

export async function adminAction(d: Deps, a: AdminAction): Promise<{ ok: boolean; error?: string; result?: unknown }> {
  const now = (d.now ?? new Date()).toISOString();
  if (a.action === 'create') {
    const r = await enqueue(d, { ...a.post, source: 'admin' });
    return r.ok ? { ok: true, result: r } : { ok: false, error: r.reason === 'duplicate' ? 'Same post is already queued.' : (r.errors ?? []).join('; ') };
  }
  if (a.action === 'launch') return launch(d, a.mint, a.creator);
  const p = await d.store.getPost(a.id);
  if (!p) return { ok: false, error: 'No such post.' };
  const ctx = await policyContext(d.store, d.env, a.action === 'approve');
  switch (a.action) {
    case 'approve': {
      const v = check(p.parts, p.platform, ctx);
      if (v.errors.length) return { ok: false, error: `Can't approve: ${v.errors.join('; ')}` };
      const ok = await d.store.transition(p.id, 'needs_approval', 'approved', { approved_at: now, sensitive: v.sensitive });
      await d.store.log('info', 'approved', { sensitive: v.sensitive }, p.id);
      return { ok, error: ok ? undefined : 'Post is not waiting for approval.' };
    }
    case 'reject':
    case 'cancel': {
      if (!['needs_approval', 'approved', 'failed', 'manual', 'draft'].includes(p.status)) return { ok: false, error: `Can't cancel a ${p.status} post.` };
      const ok = await d.store.transition(p.id, p.status, 'cancelled');
      await d.store.log('info', a.action, {}, p.id);
      return { ok };
    }
    case 'retry': {
      if (p.status !== 'failed') return { ok: false, error: 'Only failed posts can be retried.' };
      const ok = await d.store.transition(p.id, 'failed', 'approved', { attempts: 0, scheduled_at: now, last_error: null });
      await d.store.log('info', 'retry-by-admin', {}, p.id);
      return { ok };
    }
    case 'mark_posted': {
      if (p.status !== 'manual') return { ok: false, error: 'Only manual X posts can be marked as posted.' };
      const url = a.url && /^https:\/\/(x|twitter)\.com\//.test(a.url) ? a.url : null;
      const ok = await d.store.transition(p.id, 'manual', 'published', { published_at: now, external_url: url });
      await d.store.log('info', 'posted-by-hand', { url }, p.id);
      return { ok };
    }
    case 'edit': {
      if (!['needs_approval', 'approved', 'failed', 'manual'].includes(p.status)) return { ok: false, error: `Can't edit a ${p.status} post.` };
      const v = check(a.parts, p.platform, ctx);
      if (v.errors.length) return { ok: false, error: v.errors.join('; ') };
      // an edit always needs a fresh approval
      const ok = await d.store.transition(p.id, p.status, 'needs_approval', { parts: a.parts, sensitive: v.sensitive, approved_at: null, scheduled_at: a.scheduled_at ?? p.scheduled_at });
      await d.store.log('info', 'edited', {}, p.id);
      return { ok };
    }
  }
}

const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** The one-click launch: verify the coin on mainnet, save it in site settings (banner, Buy button, holders, fund bar
 * all switch over), then queue the launch pack already approved (the owner's signature is the approval). */
async function launch(d: Deps, mint: string, creator: string): Promise<{ ok: boolean; error?: string; result?: unknown }> {
  mint = String(mint ?? '').trim();
  creator = String(creator ?? '').trim();
  if (!B58.test(mint) || !B58.test(creator)) return { ok: false, error: 'Contract address or creator wallet is not a valid address.' };
  const v = await verifyToken(mint, d.env.mainnetRpc);
  if (!v.verified) return { ok: false, error: `Not launched yet or not a pump.fun coin: ${v.reason}. Nothing was changed.` };
  // newer pump.fun coins store their creator on the bonding curve: it must be the creator wallet you entered
  if (v.creator && v.creator !== '11111111111111111111111111111111' && v.creator !== creator)
    return { ok: false, error: `This coin was created by ${v.creator.slice(0, 4)}…${v.creator.slice(-4)}, not by the creator wallet you entered. Nothing was changed.` };
  const before = await d.store.siteSettings();
  if (before.wild_mint && before.wild_mint !== mint) return { ok: false, error: `A different coin (${before.wild_mint.slice(0, 6)}…) is already saved. Change it on Launch & $WILD first.` };
  await d.store.setCoin(mint, creator);
  const ctx = await policyContext(d.store, d.env, true);
  if (ctx.verifiedMint !== mint) return { ok: false, error: `Saved, but the coin did not verify (${ctx.mintReason}). No posts queued.` };
  await d.store.log('info', 'launch', { mint, creator });

  const now = (d.now ?? new Date()).getTime();
  const queued: { where: string; ok: boolean; error?: string }[] = [];
  for (const { delayMin, ...post } of launchPack(mint, { xHandle: d.env.xHandle, channels: d.env.discord?.channels })) {
    const where = post.platform === 'x' ? 'X' : `#${post.target}`;
    const r = await enqueue(d, { ...post, scheduled_at: new Date(now + delayMin * 60_000).toISOString() }, ctx, true);
    if (!r.ok) {
      queued.push({ where, ok: r.reason === 'duplicate', error: r.reason === 'duplicate' ? 'already queued' : (r.errors ?? []).join('; ') });
      continue;
    }
    queued.push({ where, ok: true });
  }
  return { ok: queued.every((q) => q.ok), result: { mint, queued }, error: queued.filter((q) => !q.ok).map((q) => `${q.where}: ${q.error}`).join(' · ') || undefined };
}
