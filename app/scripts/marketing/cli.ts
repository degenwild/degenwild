// Local tool for the marketing agents (bundled and run by queue.mjs). Same policy/report code as production.
//   check <file>            policy check of a queue file (nothing is sent)
//   push <file>             queue the posts on the live system (needs MARKETING_SECRET in app/.env.marketing)
//   report [day|week] [YYYY-MM-DD]   usage report from the public on-chain history
//   demo                    full dry-run test campaign: create -> check -> queue -> approve -> publish (simulated)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createSolanaRpc } from '@solana/kit';
import { fetchAllUsernames } from '../../src/chain.ts';
import { adminAction, enqueue, type Env, type EnqueueInput, type Sent, tick } from '../../server/marketing/core.ts';
import { answer, faqEntries, scamReasons } from '../../server/marketing/discord.ts';
import { DEFAULT_EVENTS } from '../../server/marketing/events.ts';
import { check } from '../../server/marketing/policy.ts';
import { buildReport, reportText } from '../../server/marketing/reports.ts';
import { type ChainRow, MemoryStore, SUPABASE_URL } from '../../server/marketing/store.ts';
import { verifyToken } from '../../server/marketing/token.ts';

const PUBLIC_KEY = 'sb_publishable_h_Lw-h0OKGHDLhu9LvpVSA_VOX4jurl'; // public read-only key (same as the site's)
const MAINNET = 'https://api.mainnet-beta.solana.com';
const DEVNET = 'https://api.devnet.solana.com';
const SITE = 'https://www.degenwild.app';

async function pub<T>(path: string): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: PUBLIC_KEY } });
  if (!r.ok) throw new Error(`supabase ${r.status}`);
  return (await r.json()) as T;
}
async function chainBetween(from: number, to: number) {
  const out: ChainRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await pub<ChainRow[]>(`chain_tx?select=signature,slot,block_time,logs,ixs&block_time=gte.${from}&block_time=lt.${to}&order=slot.asc,signature.asc&limit=1000&offset=${offset}`);
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
async function liveContext() {
  const [s] = await pub<{ wild_mint: string | null; creator_wallet: string | null; domain: string | null }[]>('site_settings?id=eq.1&select=wild_mint,creator_wallet,domain');
  const t = await verifyToken(s?.wild_mint ?? null, MAINNET);
  return { settings: s, token: t, ctx: { cluster: 'devnet' as const, verifiedMint: t.verified ? t.mint : null, discordInvite: process.env.DISCORD_INVITE } };
}
const readQueue = (f: string) => (JSON.parse(readFileSync(f, 'utf8')) as { posts: EnqueueInput[] }).posts;

async function cmdCheck(file: string) {
  const { ctx, token } = await liveContext();
  console.log(`$WILD: ${token.verified ? `verified ${token.mint}` : `not verified (${token.reason})`}\n`);
  let bad = 0;
  for (const [i, p] of readQueue(file).entries()) {
    const v = check(p.parts, p.platform, ctx);
    const status = v.errors.length ? 'REFUSED' : v.sensitive.length ? `NEEDS APPROVAL (${v.sensitive.join(', ')})` : 'ROUTINE';
    if (v.errors.length) bad++;
    console.log(`#${i + 1} ${p.platform}${p.target ? `/${p.target}` : ''} ${p.category} @ ${p.scheduled_at ?? 'now'}: ${status}`);
    for (const e of v.errors) console.log(`   - ${e}`);
  }
  process.exitCode = bad ? 1 : 0;
}

async function cmdPush(file: string) {
  const env = Object.fromEntries(
    readFileSync(new URL('../../.env.marketing', import.meta.url), 'utf8')
      .split('\n')
      .map((l) => l.match(/^([A-Z_]+)=(.*)$/))
      .filter(Boolean)
      .map((m) => [m![1], m![2].trim()]),
  );
  if (!env.MARKETING_SECRET) throw new Error('MARKETING_SECRET missing in app/.env.marketing');
  const r = await fetch(`${SITE}/api/marketing?task=enqueue`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-marketing-secret': env.MARKETING_SECRET },
    body: JSON.stringify({ posts: readQueue(file) }),
  });
  console.log(r.status, JSON.stringify(await r.json(), null, 2));
}

async function cmdReport(period: 'day' | 'week' = 'day', date?: string) {
  const start = date ? new Date(`${date}T00:00:00Z`) : new Date(Date.now() - (period === 'day' ? 86_400_000 : 7 * 86_400_000));
  if (!date) start.setUTCHours(0, 0, 0, 0);
  const end = start.getTime() + (period === 'day' ? 1 : 7) * 86_400_000;
  const rows = await chainBetween(start.getTime() / 1000, end / 1000);
  const store = new MemoryStore(rows);
  const r = await buildReport(store, period, start, 'devnet', { discord: null, x: null });
  r.notes.unshift('Local run: excludes Degen Bot but NOT the devnet demo players (their list is server-only). The production report excludes both.');
  console.log(reportText(r));
  return r;
}

// ---------------- the test campaign ----------------

async function cmdDemo() {
  const lines: string[] = [];
  const say = (s = '') => {
    console.log(s);
    lines.push(s);
  };
  const json = (o: unknown) => say('```json\n' + JSON.stringify(o, null, 2) + '\n```');

  say('# DegenWild marketing: dry-run test campaign');
  say(`Run: ${new Date().toISOString()}. Mode DRY: nothing is sent to X or Discord. Queue = in-memory copy of the production rules.\n`);

  // 0. facts
  const { token, settings } = await liveContext();
  say('## 0. Facts the system checks first');
  say(`- Site settings: wild_mint=${settings?.wild_mint ?? 'null'}, creator_wallet=${settings?.creator_wallet ? 'set' : 'null'}`);
  say(`- $WILD verification against mainnet: **${token.verified ? 'VERIFIED' : 'NOT VERIFIED'}** (${token.reason})`);
  say('- Cluster: devnet. Mainnet claims are refused; SOL amounts must say devnet.\n');

  // chain data: the last 48 h of real on-chain history (public copy)
  const now = new Date();
  const from = Math.floor(now.getTime() / 1000) - 48 * 3600;
  const recent = await chainBetween(from, Math.floor(now.getTime() / 1000) + 60);
  const older = recent.length ? recent[0].slot - 1 : 0;
  const store = new MemoryStore(recent);
  // start the event scanner just before this window (production starts from "now" and never drafts old events)
  await store.setState('events', { slot: older, battles: 0, rounds: 0, players: [], ready: true });
  const sent: Sent[] = [];
  const env: Env = {
    mode: 'dry',
    autopublish: true, // simulates the owner having approved routine autopublishing
    cluster: 'devnet',
    mainnetRpc: MAINNET,
    discord: { token: 'dry', channels: { announcements: '1', arena: '2', 'wild-info': '3', 'official-links': '4', mods: '5' }, watch: [] },
    staffRoles: [],
    buffer: { apiKey: 'dry', channelId: '<buffer X channel id>', organizationId: '<org>', draftOnly: false },
    events: { ...DEFAULT_EVENTS, bigJackpotSol: 0.5, bigFlipSol: 0.5 },
  };
  const rpc = createSolanaRpc(DEVNET);
  const names = await fetchAllUsernames(rpc as never).catch(() => new Map<string, string>());
  const nameOf = async (a: string) => names.get(a as never) ?? `${a.slice(0, 4)}…${a.slice(-4)}`;
  let clock = new Date(now);
  const deps = () => ({ store, env, now: clock, nameOf, sent });

  // 1. content created by the agents
  say('## 1. Content created by the agents (marketing/campaigns/demo-launch-week.json)');
  const campaign = readQueue(new URL('../../../marketing/campaigns/demo-launch-week.json', import.meta.url).pathname);
  for (const p of campaign) say(`- [${p.source}] ${p.platform}${p.target ? `/#${p.target}` : ''} ${p.category}: "${p.parts[0].text.split('\n')[0].slice(0, 90)}"${p.parts.length > 1 ? ` (+${p.parts.length - 1} thread parts)` : ''}`);
  say();

  // 2. queue: policy check + duplicate prevention
  say('## 2. Queueing: the policy check runs on every post');
  for (const p of campaign) {
    const r = await enqueue(deps(), p);
    const what = r.ok ? `queued #${r.id} as **${r.status.toUpperCase()}**${r.sensitive.length ? ` (needs approval: ${r.sensitive.join(', ')})` : ''}` : r.reason === 'duplicate' ? '**DUPLICATE, refused**' : `**REFUSED**: ${r.errors?.join('; ')}`;
    say(`- ${p.platform} "${p.parts[0].text.split('\n')[0].slice(0, 60)}…" -> ${what}`);
  }
  say();

  // 3. events from the real chain
  say('## 3. Event-driven drafts from real on-chain results (last 48 h, threshold 0.5 SOL)');
  const t1 = await tick(deps());
  const evs = (t1.events as { ok: boolean; id?: number; reason?: string }[]) ?? [];
  const evPosts = store.posts.filter((p) => p.source.startsWith('event:'));
  say(`- Scanned ${recent.length} transactions. ${evPosts.length} event posts queued (${evs.filter((e) => !e.ok).length} refused/duplicate), daily cap ${env.events.dailyCap.x} on X / ${env.events.dailyCap.discord} on Discord; ${store.logs.filter((l) => l.kind === 'capped').length} more were capped (logged, not posted).`);
  for (const p of evPosts.slice(0, 4)) say(`  - ${p.platform}${p.target ? `/#${p.target}` : ''} [${p.source}] ${p.status}: "${p.parts[0].text.replace(/\n+/g, ' / ')}"`);
  say('- Note: this local run cannot see the demo-player list (server-only), so a demo player may appear here as a winner. Production excludes them.\n');

  // 4. owner approval
  say('## 4. Owner approval (#admin → Marketing, signed by the admin wallet)');
  for (const p of store.posts.filter((x) => x.status === 'needs_approval')) {
    const approve = p.category !== 'token';
    const r = approve ? await adminAction(deps(), { action: 'approve', id: p.id }) : await adminAction(deps(), { action: 'reject', id: p.id });
    say(`- #${p.id} (${p.sensitive.join(', ')}): ${approve ? 'approved' : 'rejected'} -> ${r.ok ? 'ok' : r.error}`);
  }
  say();

  // 5. publishing: advance the clock through the week
  say('## 5. Publishing (simulated): the tick sends what is due, once');
  let failOnce = true;
  const flaky = store.posts.find((p) => p.platform === 'discord' && p.status === 'approved' && p.source !== 'event:milestone');
  const t0 = sent.length;
  for (let h = 0; h <= 7 * 24; h += 1) {
    clock = new Date(now.getTime() + h * 3600_000);
    const d = { ...deps(), failSend: (p: { id: number }) => (flaky && p.id === flaky.id && failOnce ? ((failOnce = false), 'discord 503: simulated outage') : null) };
    await tick(d);
  }
  const published = store.posts.filter((p) => p.status === 'published');
  say(`- ${published.length} posts published (dry), ${store.posts.filter((p) => p.status === 'failed').length} failed, ${store.posts.filter((p) => p.status === 'cancelled').length} cancelled, ${store.posts.filter((p) => p.status === 'approved').length} still scheduled.`);
  say(`- Retry: post #${flaky?.id} failed once (simulated Discord outage), was retried 2 min later and published: ${store.logs.some((l) => l.kind === 'retry' && l.postId === flaky?.id) && store.posts.find((p) => p.id === flaky?.id)?.status === 'published' ? 'yes' : 'no'}.`);
  const again = await tick({ ...deps() });
  say(`- Second tick right after: ${(again.published as unknown[] | undefined)?.length ?? 0} posts sent again (duplicate-send protection).`);
  say('\nExample requests that WOULD have been sent:');
  const xReq = sent.slice(t0).find((s) => s.platform === 'x');
  const dReq = sent.slice(t0).find((s) => s.platform === 'discord' && s.target !== 'mods');
  if (dReq) json({ discord: `POST /channels/<${dReq.target} id>/messages`, body: dReq.request });
  if (xReq) say('```graphql\n# Buffer API (X)\n' + String(xReq.request) + '\n```');
  const notes = sent.filter((s) => s.target === 'mods');
  say(`\nNotifications to #moderator-only: ${notes.length} (approval requests, failures, reports). Example: "${String((notes[0]?.request as { content?: string })?.content ?? '').slice(0, 140)}"\n`);

  // 6. Discord bot
  say('## 6. Discord bot answers (slash commands)');
  const facts = { site: SITE, verifiedMint: token.verified ? token.mint : null, mintReason: token.reason };
  say('`/ca` ->\n> ' + answer('ca', undefined, facts).replace(/\n/g, '\n> '));
  say('\n`/faq question:"Is this real money?"` ->\n> ' + answer('faq', 'Is this real money?', facts).replace(/\n/g, '\n> '));
  say(`\n(${faqEntries().length} approved FAQ answers available.)\n`);
  say('Scam watch (flags only, never deletes):');
  const samples = [
    { content: 'gm degens, who is flipping tonight?', author: { id: '1', username: 'flipper' } },
    { content: 'Official $WILD airdrop live! claim now https://degenwild-claim.xyz connect wallet', author: { id: '2', username: 'DegenWild Support' } },
    { content: 'real CA: 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU buy fast', author: { id: '3', username: 'moonboi' } },
  ];
  for (const m of samples) say(`- "${m.content.slice(0, 60)}" by ${m.author.username} -> ${scamReasons({ id: '0', channel_id: '0', ...m }, facts.verifiedMint)?.join('; ') ?? 'ok'}`);
  say();

  // 7. report
  say('## 7. Daily report (yesterday, real devnet data)');
  const r = await cmdReportQuiet();
  say(reportText(r));
  say();
  say('## 8. Log (last 15 of ' + store.logs.length + ')');
  for (const l of store.logs.slice(-15)) say(`- ${l.level} ${l.kind}${l.postId ? ` #${l.postId}` : ''} ${JSON.stringify(l.detail).slice(0, 110)}`);

  const out = new URL('../../../marketing/test-campaign-result.md', import.meta.url).pathname;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, lines.join('\n') + '\n');
  console.log(`\nWritten: ${out}`);
}
async function cmdReportQuiet() {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setTime(start.getTime() - 86_400_000);
  const rows = await chainBetween(start.getTime() / 1000, start.getTime() / 1000 + 86_400);
  const r = await buildReport(new MemoryStore(rows), 'day', start, 'devnet', { discord: null, x: null });
  r.notes.unshift('Local run: excludes Degen Bot but NOT the devnet demo players (server-only list).');
  return r;
}

const [cmd, a, b] = process.argv.slice(2);
const run = { check: () => cmdCheck(a), push: () => cmdPush(a), report: () => cmdReport((a as 'day' | 'week') ?? 'day', b), demo: cmdDemo }[cmd ?? ''];
if (!run) {
  console.log('usage: node app/scripts/marketing/queue.mjs check <file> | push <file> | report [day|week] [YYYY-MM-DD] | demo');
  process.exit(1);
}
await run();
