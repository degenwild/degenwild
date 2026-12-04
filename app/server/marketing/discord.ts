// The DegenWild Discord bot, without a server that has to stay online:
//   - posting:      REST calls with the bot token (from the tick or an admin action)
//   - slash commands (/ca /links /faq /devnet): Discord calls our Interactions Endpoint URL (HTTP), we answer
//   - scam watch:   every tick reads new messages in the watched channels (REST) and FLAGS suspicious ones to the
//                   moderators' channel. It never deletes, times out or bans: a human decides. Discord's own AutoMod
//                   (free, built in) does the blocking (rules in marketing/README.md).
// Permissions the bot needs: View Channel + Send Messages + Embed Links in the post channels, View Channel + Read
// Message History in watched channels. Nothing else (no Manage Messages, no Ban, no Administrator).
import faqSource from '../../src/content/faq.md';

const API = 'https://discord.com/api/v10';

export type DiscordEnv = {
  token: string;
  /** channel key -> id, e.g. { announcements, arena, 'wild-info', mods } */
  channels: Record<string, string>;
  /** channel ids to scan for scams */
  watch: string[];
  publicKey?: string;
  invite?: string;
  /** application id, needed to register the slash commands */
  appId?: string;
};

export async function discordApi<T>(env: DiscordEnv, path: string, init: RequestInit = {}): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`${API}${path}`, { ...init, headers: { authorization: `Bot ${env.token}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
    if (r.status === 429) {
      const j = (await r.json().catch(() => ({}))) as { retry_after?: number };
      await new Promise((res) => setTimeout(res, Math.min(5000, (j.retry_after ?? 1) * 1000)));
      continue;
    }
    if (!r.ok) throw new Error(`discord ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return (r.status === 204 ? undefined : await r.json()) as T;
  }
  throw new Error('discord: rate limited 3 times');
}

/** The message body we send: text + images as embeds. Mentions are switched off unless the post was approved for them. */
export function discordPayload(text: string, images: string[], allowMassPing: boolean) {
  return {
    content: text,
    embeds: images.slice(0, 4).map((url) => ({ image: { url }, color: 0xff3038 })),
    allowed_mentions: allowMassPing ? { parse: ['everyone'] } : { parse: [] },
  };
}

export async function sendDiscord(env: DiscordEnv, channelKey: string, text: string, images: string[] = [], allowMassPing = false) {
  const id = env.channels[channelKey];
  if (!id) throw new Error(`no Discord channel configured for "${channelKey}"`);
  const m = await discordApi<{ id: string; guild_id?: string; channel_id: string }>(env, `/channels/${id}/messages`, {
    method: 'POST',
    body: JSON.stringify(discordPayload(text, images, allowMassPing)),
  });
  return { id: m.id, url: m.guild_id ? `https://discord.com/channels/${m.guild_id}/${m.channel_id}/${m.id}` : null };
}

// ---------- slash commands ----------

export const COMMANDS = [
  { name: 'ca', description: 'The official $WILD contract address (verified)', type: 1 },
  { name: 'links', description: 'Official DegenWild links', type: 1 },
  { name: 'devnet', description: 'Why DegenWild runs on devnet right now, and when mainnet comes', type: 1 },
  {
    name: 'faq',
    description: 'Answers from the official DegenWild FAQ',
    type: 1,
    options: [{ name: 'question', description: 'Pick a question', type: 3, required: true, autocomplete: true }],
  },
];

type Faq = { q: string; a: string };
export function faqEntries(md: string = faqSource): Faq[] {
  const out: Faq[] = [];
  let cur: Faq | null = null;
  for (const line of md.split('\n')) {
    const q = line.match(/^###\s+(.*)/);
    if (q) {
      cur = { q: q[1].trim(), a: '' };
      out.push(cur);
    } else if (/^##\s/.test(line)) cur = null;
    else if (cur) cur.a += `${line}\n`;
  }
  return out.map((f) => ({ q: f.q, a: f.a.trim() })).filter((f) => f.a);
}

export type BotFacts = { site: string; verifiedMint: string | null; mintReason: string; x?: string };

/** Answer to a slash command (pure, so it can be tested without Discord). */
export function answer(name: string, option: string | undefined, f: BotFacts): string {
  const warn = 'Never trust contract addresses from DMs. Staff will never DM you first.';
  if (name === 'ca')
    return f.verifiedMint
      ? `**Official $WILD contract address**\n\`${f.verifiedMint}\`\nhttps://pump.fun/coin/${f.verifiedMint}\n\nVerified on-chain. ${warn}`
      : `$WILD has no official contract address yet. Any address you see before the official announcement is fake. ${warn}`;
  if (name === 'links') return [`**Official DegenWild links**`, `Site: ${f.site}`, f.x ? `X: ${f.x}` : '', f.verifiedMint ? `$WILD: https://pump.fun/coin/${f.verifiedMint}` : '', '', warn].filter((l) => l !== '').join('\n');
  if (name === 'devnet')
    return 'DegenWild runs on Solana **devnet** right now: free test SOL, same games, every result on-chain. When the Mainnet fund reaches its goal, DegenWild switches to mainnet with real SOL. The banner on the site shows the progress.';
  if (name === 'faq') {
    const hit = faqEntries().find((e) => e.q === option) ?? faqEntries().find((e) => option && e.q.toLowerCase().includes(option.toLowerCase()));
    if (!hit) return `I don't have an approved answer for that. Ask in the server and a moderator will help. Full FAQ: ${f.site}`;
    const a = hit.a.replace(/\n{3,}/g, '\n\n');
    return `**${hit.q}**\n${a.length > 1700 ? `${a.slice(0, 1700)}…` : a}\n\nMore: ${f.site}`;
  }
  return 'Unknown command.';
}

/** Discord's signature check for the Interactions Endpoint (Ed25519 over timestamp + body). */
export async function verifyInteraction(publicKeyHex: string, sigHex: string, timestamp: string, body: string) {
  try {
    const hex = (h: string) => new Uint8Array(h.match(/../g)!.map((b) => parseInt(b, 16)));
    const key = await crypto.subtle.importKey('raw', hex(publicKeyHex), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, hex(sigHex), new TextEncoder().encode(timestamp + body));
  } catch {
    return false;
  }
}

type Interaction = { type: number; data?: { name: string; options?: { name: string; value: string; focused?: boolean }[] } };

export function handleInteraction(i: Interaction, f: BotFacts) {
  if (i.type === 1) return { type: 1 }; // PING
  const opt = i.data?.options?.[0]?.value;
  if (i.type === 4) {
    // autocomplete for /faq
    const q = (opt ?? '').toLowerCase();
    const choices = faqEntries()
      .filter((e) => !q || e.q.toLowerCase().includes(q))
      .slice(0, 25)
      .map((e) => ({ name: e.q.slice(0, 100), value: e.q.slice(0, 100) }));
    return { type: 8, data: { choices } };
  }
  if (i.type === 2 && i.data) return { type: 4, data: { content: answer(i.data.name, opt, f), allowed_mentions: { parse: [] } } };
  return { type: 4, data: { content: 'Unknown interaction.', flags: 64 } };
}

// ---------- scam watch ----------

export type Msg = { id: string; content: string; author: { id: string; username: string; global_name?: string | null; bot?: boolean }; channel_id: string; member?: { roles: string[] } };

const SCAM_WORDS = /\b(airdrop|claim (your|now)|free (sol|nft|tokens?)|seed phrase|private key|recovery phrase|wallet ?connect|validate your wallet|support ticket|open a ticket|dm me|check (your )?dms?|presale|whitelist spot|giveaway winner)\b/i;
const LINK = /\bhttps?:\/\/([^\s/<>]+)/gi;
const B58 = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const ALLOWED_HOSTS = ['degenwild.app', 'www.degenwild.app', 'x.com', 'twitter.com', 'explorer.solana.com', 'solscan.io', 'tenor.com', 'giphy.com', 'media.discordapp.net', 'cdn.discordapp.com'];
const IMPERSONATION = /degen ?wild|support|admin|moderator|\bmod\b|official/i;

/** Why a message looks like a scam, or null. Pure (testable). */
export function scamReasons(m: Msg, verifiedMint: string | null, staffRoleIds: string[] = []): string[] | null {
  if (m.author.bot) return null;
  if (m.member?.roles.some((r) => staffRoleIds.includes(r))) return null;
  const why: string[] = [];
  if (SCAM_WORDS.test(m.content)) why.push('scam wording');
  for (const [, host] of m.content.matchAll(LINK)) {
    const h = host.toLowerCase();
    if (h === 'pump.fun' || h === 'www.pump.fun') {
      if (!verifiedMint || !m.content.includes(verifiedMint)) why.push('pump.fun link that is not the official $WILD');
    } else if (!ALLOWED_HOSTS.includes(h) && !h.endsWith('.degenwild.app')) why.push(`unknown link: ${h}`);
  }
  for (const a of m.content.match(B58) ?? []) if (a !== verifiedMint) why.push(`posts an address that is not the official $WILD (${a.slice(0, 6)}…)`);
  if (IMPERSONATION.test(`${m.author.username} ${m.author.global_name ?? ''}`)) why.push(`name looks like staff: ${m.author.global_name ?? m.author.username}`);
  return why.length ? [...new Set(why)] : null;
}

/** Reads new messages in the watched channels and returns flags. Cursor per channel = last message id seen. */
export async function scanForScams(env: DiscordEnv, cursors: Record<string, string>, verifiedMint: string | null, staffRoleIds: string[]) {
  const flags: { channel: string; messageId: string; author: string; authorId: string; excerpt: string; reasons: string[] }[] = [];
  for (const ch of env.watch) {
    const after = cursors[ch];
    // first run: start from now (don't flag history)
    const msgs = await discordApi<Msg[]>(env, `/channels/${ch}/messages?limit=50${after ? `&after=${after}` : ''}`);
    if (!msgs.length) continue;
    const newest = msgs.reduce((a, b) => (BigInt(b.id) > BigInt(a.id) ? b : a)).id;
    if (after) {
      for (const m of msgs) {
        const reasons = scamReasons(m, verifiedMint, staffRoleIds);
        if (reasons) flags.push({ channel: ch, messageId: m.id, author: m.author.global_name ?? m.author.username, authorId: m.author.id, excerpt: m.content.slice(0, 160), reasons });
      }
    }
    cursors[ch] = newest;
  }
  return flags;
}

export async function memberCount(invite: string): Promise<{ members: number; online: number } | null> {
  // Public endpoint, no token needed.
  const r = await fetch(`${API}/invites/${encodeURIComponent(invite)}?with_counts=true`).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json()) as { approximate_member_count?: number; approximate_presence_count?: number };
  return j.approximate_member_count === undefined ? null : { members: j.approximate_member_count, online: j.approximate_presence_count ?? 0 };
}

/** Registers /ca /links /faq /devnet globally (bulk overwrite, idempotent). Not a post: safe in dry mode too. */
export async function registerCommands(env: DiscordEnv) {
  if (!env.appId) throw new Error('DISCORD_APP_ID missing');
  return discordApi<unknown[]>(env, `/applications/${env.appId}/commands`, { method: 'PUT', body: JSON.stringify(COMMANDS) });
}
