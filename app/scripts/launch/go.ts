// The $WILD launch "GO" tool. Runs the SAME server code the #admin "Launch $WILD" button runs (verifyToken, launchPack,
// policy, enqueue), so a rehearsal here proves the button path too.
//
//   node app/scripts/launch/run.mjs rehearse [mint]   dry run against a real mainnet pump.fun coin (nothing is written)
//   node app/scripts/launch/run.mjs check <CA>        read-only: is this the real $WILD? (mainnet, pump.fun, our creator)
//   node app/scripts/launch/run.mjs sql <CA>          prints the SQL that saves the coin + queues the launch pack
//                                                     (approved), for Claude to run on GO. Refuses unless verified.
//
// Nothing here signs a transaction or posts anything. Publishing happens when marketing-tick (every minute, live mode)
// picks up the approved rows.
import { adminAction, type Env } from '../../server/marketing/core.ts';
import { DEFAULT_EVENTS } from '../../server/marketing/events.ts';
import { MemoryStore, type Post } from '../../server/marketing/store.ts';
import { verifyToken } from '../../server/marketing/token.ts';

const MAINNET = process.env.MAINNET_RPC_URL ?? 'https://api.mainnet-beta.solana.com';
const DEVNET = 'https://api.devnet.solana.com';
/** Creator wallet that launches $WILD (pre-creator-wallet, LaunchControl.tsx CREATOR_WALLET). */
const CREATOR = '72JLDY8iPkSpHCxqMEFTRAC26JRTujqJ2DVnz9p3yYNs';
const SUPABASE = 'https://qotqwwthqdkarnvymxfy.supabase.co';
const ANON = 'sb_publishable_h_Lw-h0OKGHDLhu9LvpVSA_VOX4jurl';
/** Same channel ids as production (marketing_state.config DISCORD_CHANNELS), so the #official-links mention renders. */
const CHANNELS = {
  announcements: '1571593999888810086',
  'official-links': '1571594046562893835',
  'wild-info': '1571594091756519574',
  wins: '1578427897721524416',
  mods: '1571593686163394575',
};
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const [cmd, arg, arg2] = process.argv.slice(2);
const ok = (b: boolean) => (b ? 'PASS' : 'FAIL');
let failures = 0;
const line = (pass: boolean, what: string, detail = '') => {
  if (!pass) failures++;
  console.log(`${ok(pass)}  ${what}${detail ? `  (${detail})` : ''}`);
};

const env = (): Env => ({
  mode: 'dry',
  autopublish: false,
  cluster: 'devnet',
  mainnetRpc: MAINNET,
  discord: { token: 'dry', channels: CHANNELS, watch: [], invite: 'https://discord.gg/Pc73Scwzv4' },
  staffRoles: [],
  buffer: { apiKey: 'dry', channelId: 'dry', organizationId: 'dry', draftOnly: false },
  events: { ...DEFAULT_EVENTS, cluster: 'devnet' },
  xHandle: 'DegenWild',
});

async function rpc(url: string, method: string, params: unknown[]) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = (await r.json()) as { result?: any; error?: { message: string } };
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

/** Runs the real launch action on an in-memory store. Returns the queued posts (dry: nothing leaves this machine). */
async function simulate(mint: string, creator: string) {
  const store = new MemoryStore();
  const r = await adminAction({ store, env: env(), sent: [] }, { action: 'launch', mint, creator });
  return { r, posts: store.posts, settings: await store.siteSettings() };
}

/** Length as X counts it (twitter-text v3): links = 23, most Latin text 1, other characters (arrows, emoji, …) 2. */
export function xLength(t: string): number {
  const URL = /https?:\/\/\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:app|com|gg|fun|io|xyz|so)(?:\/\S*)?/gi;
  let n = 0;
  const rest = t.replace(URL, () => ((n += 23), ''));
  for (const ch of rest) {
    const c = ch.codePointAt(0)!;
    n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
  }
  return n;
}

/** Newest pump.fun coin (from the pump.fun program's recent transactions), so the creator check runs on a new-style coin. */
async function recentPumpCoin(): Promise<string | null> {
  const sigs = (await rpc(MAINNET, 'getSignaturesForAddress', ['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', { limit: 15 }])) as { signature: string; err: unknown }[];
  for (const s of sigs.filter((x) => !x.err)) {
    const tx = await rpc(MAINNET, 'getTransaction', [s.signature, { maxSupportedTransactionVersion: 0, encoding: 'json' }]).catch(() => null);
    const m = (tx?.meta?.postTokenBalances ?? []).map((b: { mint: string }) => b.mint).find((x: string) => x.endsWith('pump'));
    if (m) return m;
  }
  return null;
}

const show = (posts: Post[]) => {
  for (const p of posts) {
    const where = p.platform === 'x' ? 'X' : `Discord #${p.target}`;
    const len = Math.max(...p.parts.map((x) => (p.platform === 'x' ? xLength(x.text) : x.text.length)));
    console.log(`  - ${where.padEnd(24)} +${String(Math.round((Date.parse(p.scheduled_at) - Date.now()) / 60_000)).padStart(4)} min  ${p.status}  parts=${p.parts.length}  longest=${len}${p.platform === 'x' ? ' X-chars' : ' chars'}${p.sensitive.length ? `  [${p.sensitive.join(', ')}]` : ''}`);
  }
};

async function rehearse(given?: string) {
  console.log(`# Launch rehearsal (dry, nothing written or posted). Mainnet RPC: ${MAINNET.replace(/api[-_]?key=[^&]+/i, 'api-key=***')}\n`);
  // a real pump.fun coin: given, or the newest one with a known creator
  const mint = given ?? (await recentPumpCoin()) ?? '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump';
  const v = await verifyToken(mint, MAINNET);
  line(v.verified, 'real pump.fun coin verifies', `${mint} ${v.reason}`);
  const creator = v.creator && v.creator !== '11111111111111111111111111111111' ? v.creator : CREATOR;
  console.log(`      on-chain creator: ${v.creator ?? '(old coin, none stored)'}`);

  const good = await simulate(mint, creator);
  line(good.r.ok, 'launch action succeeds with the right creator', good.r.error ?? '');
  line(good.settings.wild_mint === mint && good.settings.creator_wallet === creator, 'coin saved to site settings (simulated)');
  line(good.posts.length === 5, `launch pack queued: ${good.posts.length}/5 posts, all approved`, good.posts.filter((p) => p.status !== 'approved').map((p) => p.status).join(','));
  show(good.posts);
  line(!good.posts.some((p) => p.target === 'official-links' || p.target === 'wild-info') && good.posts.every((p) => Date.parse(p.scheduled_at) - Date.now() >= 4 * 60_000), 'no bot post in #official-links / #wild-info (Claude edits those), first post waits >= 4 min');
  const xParts = good.posts.filter((p) => p.platform === 'x').flatMap((p) => p.parts.map((x) => xLength(x.text)));
  line(xParts.every((n) => n <= 280), 'every X post part fits 280 (X counting)', xParts.join(', '));
  line(good.posts.filter((p) => p.platform === 'discord').every((p) => p.parts[0].text.length <= 2000), 'every Discord post fits 2000 chars');
  line(good.posts.every((p) => p.parts.every((x) => x.text.includes(mint) || !/[1-9A-HJ-NP-Za-km-z]{32,44}/.test(x.text.replace(/<#\d+>/g, '')))), 'no address other than the CA in any post');

  if (v.creator && v.creator !== '11111111111111111111111111111111') {
    const wrong = await simulate(mint, CREATOR === v.creator ? '4VUJ1pCqT1TWQhKFSyDC7EP9HkEAUSGrcaBpYhCEfx7b' : CREATOR);
    line(!wrong.r.ok && wrong.posts.length === 0, 'refused when the creator wallet is wrong', wrong.r.error?.slice(0, 70));
  }
  const fake = await simulate('So11111111111111111111111111111111111111112', CREATOR);
  line(!fake.r.ok && fake.posts.length === 0, 'refused for a non-pump.fun token (wSOL)', fake.r.error?.slice(0, 70));
  const none = await simulate('4qWagAapqX3SPzrvRxtQkpFXQyaQcKeEkSUfZiu1Ga7e', CREATOR);
  line(!none.r.ok && none.posts.length === 0, 'refused for an address with no mainnet mint', none.r.error?.slice(0, 70));
  const twice = new MemoryStore();
  const d = { store: twice, env: env(), sent: [] };
  const pause = () => new Promise((r) => setTimeout(r, 4000)); // public RPC rate limit
  await pause();
  const once = await adminAction(d, { action: 'launch', mint, creator });
  await pause();
  const again = await adminAction(d, { action: 'launch', mint, creator });
  line(twice.posts.length === 5 && again.ok, 'pressing launch twice queues nothing new', `${twice.posts.length} posts ${once.error ?? ''} ${again.error ?? ''}`.trim());
  console.log(`\n${failures ? `${failures} FAILED` : 'ALL PASS'}`);
  process.exitCode = failures ? 1 : 0;
}

async function check(mint: string) {
  console.log(`# $WILD check for ${mint} (read-only)\n`);
  line(B58.test(mint), 'valid Solana address format');
  if (!B58.test(mint)) return void (process.exitCode = 1);
  const v = await verifyToken(mint, MAINNET);
  line(v.verified, 'mainnet mint + pump.fun bonding curve', v.reason);
  line(!v.creator || v.creator === CREATOR, 'created by our creator wallet 72JL…yYNs', v.creator ?? 'not stored on curve');
  const dev = await rpc(DEVNET, 'getAccountInfo', [mint, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }]).catch(() => null);
  console.log(`      devnet account with this address: ${dev?.value ? 'exists (irrelevant, $WILD is mainnet)' : 'none'}`);
  const supply = await rpc(MAINNET, 'getTokenSupply', [mint]).catch(() => null);
  if (supply) console.log(`      supply ${supply.value.uiAmountString}, decimals ${supply.value.decimals}`);
  const pump = await fetch(`https://pump.fun/coin/${mint}`, { redirect: 'follow' }).then((r) => r.status, () => 0);
  line(pump === 200, 'pump.fun page opens', `HTTP ${pump}`);
  const s = await fetch(`${SUPABASE}/rest/v1/site_settings?id=eq.1&select=wild_mint,creator_wallet`, { headers: { apikey: ANON } }).then((r) => r.json() as Promise<{ wild_mint: string | null; creator_wallet: string | null }[]>);
  const saved = s[0];
  console.log(`      site settings now: wild_mint=${saved?.wild_mint ?? 'null'} creator=${saved?.creator_wallet ?? 'null'}`);
  line(!saved?.wild_mint || saved.wild_mint === mint, 'no different coin already saved');
  console.log(`\n${failures ? `${failures} FAILED: do not launch with this address` : 'VERIFIED: this is the real $WILD'}`);
  process.exitCode = failures ? 1 : 0;
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
async function sql(mint: string, creator = CREATOR) {
  const made = Date.now();
  const { r, posts } = await simulate(mint, creator);
  if (!r.ok) {
    console.error(`REFUSED: ${r.error}`);
    process.exitCode = 1;
    return;
  }
  const rows = posts.map(
    (p) =>
      `(${q(p.platform)}, ${p.target ? q(p.target) : 'null'}, ${q(p.category)}, ${q(JSON.stringify(p.parts))}::jsonb, now() + interval '${Math.max(0, Math.round((Date.parse(p.scheduled_at) - made) / 60_000))} minutes', 'approved', ${q(`{${p.sensitive.join(',')}}`)}::text[], ${q(p.dedupe_key)}, ${q(p.source)}, now())`,
  );
  console.log(`-- $WILD launch: save the verified coin, then queue the launch pack (approved by the owner's GO in chat).
begin;
update public.site_settings set wild_mint = ${q(mint)}, creator_wallet = ${q(creator)}, updated_at = now(), updated_by = 'claude-go' where id = 1 and (wild_mint is null or wild_mint = ${q(mint)});
delete from public.marketing_state where key = 'token';
insert into public.marketing_posts (platform, target, category, parts, scheduled_at, status, sensitive, dedupe_key, source, approved_at) values
${rows.join(',\n')}
on conflict (dedupe_key) do nothing;
commit;
select wild_mint, creator_wallet from public.site_settings where id = 1;
select id, platform, target, status, scheduled_at from public.marketing_posts where dedupe_key like ${q(`launch:${mint}:%`)} order by scheduled_at, id;`);
}

const run = { rehearse: () => rehearse(arg), check: () => check(arg), sql: () => sql(arg, arg2) }[cmd ?? ''];
if (!run || (cmd !== 'rehearse' && !arg)) console.log('usage: node app/scripts/launch/run.mjs rehearse [mint] | check <CA> | sql <CA> [creator]');
else await run();
