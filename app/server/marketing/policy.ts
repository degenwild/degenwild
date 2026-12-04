// The publishing policy, enforced in code (marketing/POLICY.md is the human version; keep both in sync).
// Every post passes check() when it is queued AND again right before it is sent (facts may have changed).
//   errors     -> the post is refused outright (never publishable, not even with approval)
//   sensitive  -> the post waits for the owner's approval in #admin → Marketing
// Pure function: no network. Token facts are verified separately (verifyToken in token.ts) and passed in.

export type PolicyContext = {
  /** 'devnet' until the switch. Mainnet claims are refused while this is devnet. */
  cluster: 'devnet' | 'mainnet';
  /** The $WILD mint, only if site_settings has it AND it was verified on mainnet (pump.fun bonding curve exists). */
  verifiedMint: string | null;
  /** Discord invite code (discord.gg/<code>) allowed in posts. */
  discordInvite?: string;
};
export type Part = { text: string; media?: { url: string; kind: 'image' | 'video'; alt?: string }[] };
export type Verdict = { errors: string[]; sensitive: string[] };

const B58_ADDR = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const URL_RE = /\bhttps?:\/\/[^\s<>()]+/gi;
const BARE_DOMAIN = /\b(?:[a-z0-9-]+\.)+(?:app|fun|gg|com|io|xyz|net|org|so|sh|co)(?:\/[^\s]*)?/gi;

/** Hard refusals: financial promises and misleading token claims. */
const PROMISES: [RegExp, string][] = [
  [/\bguarantee(d|s)?\b/i, 'promise: "guaranteed"'],
  [/\brisk[- ]?free\b/i, 'promise: "risk-free"'],
  [/\b\d{2,5}x\b/i, 'price target like "100x"'],
  [/\b(to the )?moon(ing)?\b/i, 'price hype: "moon"'],
  [/\bpassive income\b/i, 'promise: "passive income"'],
  [/\b(can'?t|cannot|won'?t) lose\b/i, 'promise: "can\'t lose"'],
  [/\beasy (money|profit)/i, 'promise: "easy money"'],
  [/\b(profit|returns?|roi|yield)\b/i, 'investment language (profit/returns/ROI/yield)'],
  [/\bprice (will|is going to|gonna)\b/i, 'price prediction'],
  [/\b(going to|gonna|about to) (pump|explode|rip)\b/i, 'price prediction'],
  [/\bfinancial advice\b/i, 'mentions financial advice'],
  [/\b(seed phrase|private key|connect your wallet to claim)\b/i, 'asks for wallet secrets / scam wording'],
];

/** Needs the owner's approval (rule id, pattern). */
const SENSITIVE: [string, RegExp][] = [
  ['token-launch', /\$?WILD\b[^.\n]{0,40}\b(live|launch(ed|ing)?|out now|is here)\b|\b(launch(ed)?|live)\b[^.\n]{0,40}\$WILD\b/i],
  ['buy-link', /\bbuy\b|pump\.fun/i],
  ['tokenomics', /\btokenomics|supply|burn(ed|ing)?|allocation|vesting|liquidity\b/i],
  ['revenue', /\brevenue|fees? (go|goes|paid|shared)|holders? (earn|get|receive)|revenue share|buyback\b/i],
  ['rewards-prizes', /\bprize|reward|giveaway|airdrop|raffle|wager race\b/i],
  ['mainnet', /\bmainnet\b/i],
  ['legal', /\blegal|licen[cs]e|regulat|jurisdiction|terms of (use|service)|gambling law\b/i],
  ['security', /\bhack|exploit|vulnerab|incident|breach|outage|compromised|stolen|refund(ed|s)? (all|everyone)\b/i],
];

/** Claims that are false while we're on devnet: refused, not just flagged. */
const MAINNET_CLAIM = /\b(now|live|launched|available|playing|is)\s+(on\s+)?mainnet\b|\bmainnet\s+(is\s+)?(live|launched|open)\b/i;

export function check(parts: Part[], platform: 'x' | 'discord', ctx: PolicyContext): Verdict {
  const errors: string[] = [];
  const sensitive = new Set<string>();
  if (!parts.length || parts.some((p) => !p.text.trim())) errors.push('empty post or empty thread part');
  if (platform === 'discord' && parts.length > 1) errors.push('Discord posts are one message (one part)');

  for (const [i, p] of parts.entries()) {
    const at = parts.length > 1 ? ` (part ${i + 1})` : '';
    const t = p.text;

    // length (X counts every link as 23 characters)
    const len = platform === 'x' ? t.replace(URL_RE, 'x'.repeat(23)).length : t.length;
    const max = platform === 'x' ? 280 : 2000;
    if (len > max) errors.push(`too long${at}: ${len}/${max}`);

    // @everyone / @here pings only with approval
    if (/@(everyone|here)\b/.test(t)) sensitive.add('mass-ping');

    // contract addresses: the only base58 address allowed is the verified mint; anything else is refused
    for (const m of t.match(B58_ADDR) ?? []) {
      if (m.length >= 64) continue; // a tx signature, not an address
      if (!ctx.verifiedMint) errors.push(`contains an address (${m.slice(0, 6)}…) but $WILD is not verified as launched${at}`);
      else if (m !== ctx.verifiedMint) errors.push(`address ${m.slice(0, 6)}… is NOT the verified $WILD mint${at}`);
      else sensitive.add('contract-address');
    }

    // links: our site, our Discord invite, X, the explorer, and pump.fun only for the verified mint
    const links = [...(t.match(URL_RE) ?? []), ...(t.replace(URL_RE, ' ').match(BARE_DOMAIN) ?? [])];
    for (const raw of links) {
      const u = raw.replace(/[.,!?)]+$/, '').toLowerCase().replace(/^https?:\/\//, '');
      const host = u.split('/')[0];
      if (host === 'degenwild.app' || host === 'www.degenwild.app' || host === 'x.com' || host === 'twitter.com') continue;
      if (host === 'explorer.solana.com' || host === 'solscan.io') continue;
      if ((host === 'discord.gg' || host === 'discord.com') && ctx.discordInvite && u.includes(ctx.discordInvite.toLowerCase())) continue;
      if (host === 'pump.fun' || host === 'www.pump.fun') {
        // the bare word "pump.fun" is a mention, not a link to some coin
        if (u === host) continue;
        if (ctx.verifiedMint && raw.includes(ctx.verifiedMint)) {
          sensitive.add('buy-link');
          continue;
        }
        errors.push(`pump.fun link that is not the verified $WILD page${at}`);
        continue;
      }
      errors.push(`link to a domain that isn't on the allowlist: ${host}${at}`);
    }

    for (const [re, why] of PROMISES) if (re.test(t)) errors.push(`${why}${at}`);
    for (const [id, re] of SENSITIVE) if (re.test(t)) sensitive.add(id);

    if (ctx.cluster === 'devnet') {
      if (MAINNET_CLAIM.test(t)) errors.push(`claims mainnet is live, but the platform is on devnet${at}`);
      // SOL amounts on devnet are free test SOL: say so, or it reads as real money
      if (/\b\d+(\.\d+)?\s*SOL\b/i.test(t) && !/devnet|free to play|test sol/i.test(parts.map((x) => x.text).join(' ')))
        errors.push('mentions SOL amounts without saying "devnet" (it is free test SOL until mainnet)');
    }

    for (const m of p.media ?? []) {
      const host = m.url.toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
      if (host !== 'degenwild.app' && host !== 'www.degenwild.app') errors.push(`media must be hosted on degenwild.app (${host})${at}`);
    }
  }
  return { errors: [...new Set(errors)], sensitive: [...sensitive] };
}
