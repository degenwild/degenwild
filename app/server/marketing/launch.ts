// The $WILD launch pack: every post that goes out the moment the coin exists, filled with the real contract address.
// Queued in one go by the #admin "Launch $WILD" button (admin action 'launch'), already approved by that signed click.
// Order matters: the contract address lands in #official-links FIRST, everything else points there.
// Copy follows brand/launch/launch-posts.md and marketing/POLICY.md: no price talk, devnet stated, CA only where it belongs.
import type { EnqueueInput } from './core.ts';

const SITE = 'https://www.degenwild.app';

export function launchPack(mint: string, opts: { xHandle?: string; channels?: Record<string, string> } = {}): (EnqueueInput & { delayMin: number })[] {
  const links = opts.channels?.['official-links'] ? `<#${opts.channels['official-links']}>` : '#official-links';
  const pump = `https://pump.fun/coin/${mint}`;
  const x = opts.xHandle ? `https://x.com/${opts.xHandle}` : 'https://x.com/DegenWild';
  const src = 'launch-pack';
  const key = (k: string) => `launch:${mint}:${k}`;
  return [
    {
      delayMin: 0,
      platform: 'discord',
      target: 'official-links',
      category: 'token',
      source: src,
      dedupe_key: key('official-links'),
      parts: [
        {
          text: `**Official DegenWild links**

Site: ${SITE}
X: ${x}
$WILD on pump.fun: ${pump}

**$WILD contract address**
\`${mint}\`

This is the only contract address. We never DM first, never run a presale, and never ask for your wallet's recovery words.`,
        },
      ],
    },
    {
      delayMin: 1,
      platform: 'discord',
      target: 'announcements',
      category: 'token',
      source: src,
      dedupe_key: key('announcements'),
      parts: [
        {
          text: `@everyone **$WILD IS LIVE**

Buy: ${pump}
Contract address: ${links} is the only place we post it.
Holder leaderboard, live: ${SITE}/#leaderboard

**What holders get:** hold 1M $WILD and pay 2.5% instead of 3.5% when you win, plus the weekly SOL wager race. Both start on mainnet.

**Devnet first:** the arena runs on devnet with free play money while we fund the move to mainnet. Jump in now and learn the arena before it counts.

Flip, spin, climb. See you in the arena.`,
        },
      ],
    },
    {
      delayMin: 2,
      platform: 'discord',
      target: 'wild-info',
      category: 'token',
      source: src,
      dedupe_key: key('wild-info'),
      parts: [
        {
          text: `**What is $WILD?**
The DegenWild community token, live on pump.fun: ${pump}
Contract address: ${links} only. Anything else is fake.

**Do I need $WILD to play?** No. Anyone can play. $WILD gives holders perks on top: 2.5% fee instead of 3.5% on wins with 1M $WILD, and the weekly SOL wager race. Both start on mainnet.
**Holder leaderboard:** ${SITE}/#leaderboard`,
        },
      ],
    },
    {
      delayMin: 1,
      platform: 'x',
      target: null,
      category: 'token',
      source: src,
      dedupe_key: key('x-thread'),
      parts: [
        {
          text: `$WILD is live.

CA: ${mint}

→ live holder leaderboard on degenwild.app
→ 1M $WILD: 2.5% fee instead of 3.5% (mainnet)
→ weekly SOL wager race for holders (mainnet)
→ arena on devnet (free play) for now

${pump}`,
        },
        {
          text: `what is DegenWild?
PvP coinflip + jackpot on Solana. player vs player, 50/50, winner takes the pot. live now on devnet with free play money.`,
        },
        {
          text: `provably fair: every result comes from ORAO VRF. hit "Verify" on any game and your browser re-checks it on-chain. nobody, including us, can pick a winner.`,
        },
        { text: `jump in: degenwild.app` },
      ],
    },
    {
      delayMin: 12,
      platform: 'discord',
      target: 'arena',
      category: 'hype',
      source: src,
      dedupe_key: key('arena'),
      parts: [
        {
          text: `$WILD is out. The arena is open: devnet, free play money, real opponents.
Call your flip or throw into the jackpot: ${SITE}
Contract address in ${links}.`,
        },
      ],
    },
    // ---- follow-ups: day 1-3 after launch (same click, spread out so nobody gets spammed) ----
    {
      delayMin: 60 * 24,
      platform: 'x',
      target: null,
      category: 'token',
      source: src,
      dedupe_key: key('x-day1'),
      parts: [
        {
          text: `day 1 of $WILD.

holders are already showing up on the live leaderboard: ${SITE.replace('https://www.', '')}/#leaderboard

hold 1M $WILD for 2.5% fees instead of 3.5% + the weekly SOL wager race (both on mainnet).

CA: ${mint}`,
        },
      ],
    },
    {
      delayMin: 60 * 24 + 30,
      platform: 'discord',
      target: 'arena',
      category: 'community',
      source: src,
      dedupe_key: key('arena-day1'),
      parts: [
        {
          text: `Day 1 of $WILD. Check where you stand on the holder leaderboard: ${SITE}/#leaderboard
New here? The arena is on devnet with free play money. Flip a few, spin the wheel, learn it before it counts: ${SITE}`,
        },
      ],
    },
    {
      delayMin: 60 * 48,
      platform: 'x',
      target: null,
      category: 'token',
      source: src,
      dedupe_key: key('x-safety'),
      parts: [
        {
          text: `PSA: the only $WILD contract address is

${mint}

we never DM first. no presale, no airdrop claim sites, no "support" accounts. anyone offering free $WILD for a wallet signature is a scammer.

official links: ${SITE.replace('https://www.', '')}`,
        },
      ],
    },
    {
      delayMin: 60 * 48 + 30,
      platform: 'discord',
      target: 'announcements',
      category: 'token',
      source: src,
      dedupe_key: key('announcements-safety'),
      parts: [
        {
          text: `**Stay safe out there**
Fake $WILD tokens and fake support accounts show up after every launch. The rules don't change:
- The contract address is only in ${links}. Type \`/ca\` anywhere to get it from the bot.
- We never DM first. Staff will never ask for your recovery words or a wallet signature.
- No presale, no airdrop claim site.
See something sketchy? Report it to a mod.`,
        },
      ],
    },
    {
      delayMin: 60 * 72,
      platform: 'x',
      target: null,
      category: 'gameplay',
      source: src,
      dedupe_key: key('x-day3'),
      parts: [
        {
          text: `$WILD has a home: the DegenWild arena.

1v1 coinflip. jackpot wheel. ORAO VRF on every result, verify it yourself.

on devnet with free play money while we build toward mainnet. get your reps in now: ${SITE.replace('https://www.', '')}`,
        },
      ],
    },
  ];
}
