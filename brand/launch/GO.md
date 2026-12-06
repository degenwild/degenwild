# $WILD launch: the GO playbook

Trigger: the owner says **"GO — THAT'S OUR CA: <address>"** in the Claude session. That message is the approval to
publish everything listed under step 3 and to deploy step 4. No new audit, no questions unless a check fails.
Prepared and rehearsed 5 Dec 2026 (see "Rehearsed" below).

## Fixed facts

| What | Value |
|---|---|
| Creator wallet (must have created the coin) | `72JLDY8iPkSpHCxqMEFTRAC26JRTujqJ2DVnz9p3yYNs` |
| Network | Solana **mainnet**, pump.fun program `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P` |
| Site | https://www.degenwild.app (arena stays devnet until the mainnet switch) |
| X | https://x.com/DegenWild (posts go through Buffer) |
| Discord | #announcements (bot, via marketing-tick); #official-links + #wild-info = owner's messages, edited by Claude |

## Steps Claude runs

1. **Verify** (read-only, mainnet): `node app/scripts/launch/run.mjs check <CA>`.
   Must print `VERIFIED`: valid address, mint exists on mainnet, owned by SPL Token / Token-2022, a real pump.fun
   BondingCurve account, creator = 72JL…yYNs, pump.fun page 200, no other coin saved.
   Any FAIL: stop everything, tell the owner exactly which check failed. Never publish an unverified address.
2. **Already launched from #admin?** If `site_settings.wild_mint` = CA and `marketing_posts` has `launch:<CA>:%` rows,
   skip step 3 (the button did it).
3. **Site switch + launch pack** (approved by GO): `node app/scripts/launch/run.mjs sql <CA>` → run the SQL on Supabase
   (project `qotqwwthqdkarnvymxfy`). It saves wild_mint + creator_wallet (banner LIVE + Buy + full CA, $WILD
   leaderboard, Mainnet fund bar, Discord `/ca`), and queues 5 approved bot posts:
   - +5 min Discord #announcements (@everyone). The X launch tweet is posted live BY THE OWNER (draft in chat, 6 Dec).
   - +24 h X day 1 · +48 h X safety PSA · +48.5 h Discord safety · +72 h X day 3
3b. **Edit the owner's Discord messages, IMMEDIATELY (before the +5 min posts)**: #official-links (pump.fun link + CA)
   and #wild-info ("live on pump.fun" + link). The bot can't: they were posted by the owner's account "DegenWild".
   Claude does it in the owner's logged-in Discord tab (Chrome): exact text + method in `brand/launch/discord-edits.md`
   (dry-run tested 6 Dec: editor content matched, Escape discarded it). Check both saved messages on screen.
4. **Static pages** (deploy approved by GO): `node app/scripts/launch/stamp.mjs <CA>` (transparency page, llms.txt,
   FAQ "Where is the official contract address?" which also feeds Discord `/faq`, roadmap "$WILD token" → LIVE).
   Then `cd app && VITE_RPC_URL= npm run build`, review `git diff`, commit, push (Vercel deploys).
5. **Verify live** (each one checked, not assumed):
   - `marketing_posts` launch rows: `published` with external ids/urls within ~3 min (else read `last_error`)
   - site_settings: wild_mint = CA; live site banner shows LIVE + Buy + CA chip
   - `GET /api/holders?mint=<CA>`: 200, holders listed, no pool/curve account at #1
   - `GET /api/creator-rewards`: creator = 72JL…yYNs, numbers returned
   - `https://pump.fun/coin/<CA>` 200; `https://www.degenwild.app/transparency/` shows the CA after deploy
   - curl all links in the posts (site, pump.fun, X, Discord invite)
6. **Records**: NOTES.md (CA, time, creator), tick checklist tasks with evidence (launch-create, launch-apply,
   launch-tell-claude, launch-discord, launch-x when published, a-token, a-buy, a-admin, a-board, a-links), push.
7. **Report**: one short list: done + verified / waiting / needs the owner.

## Owner only (Claude can't)

- Create the coin on pump.fun from the creator wallet (dev buy).
- Post + pin the X launch tweet (owner's own draft; the bot no longer tweets the launch).
- Optional: put the CA in the X bio.

## Watch-outs

- Claude Code's auto-mode safety check refused a production `site_settings` write on 5 Dec. If step 3's SQL is refused
  on launch night, do NOT work around it: the owner presses **#admin → Launch $WILD** (one Phantom signature does
  the same: verify, save, queue the same 5 posts), and Claude continues from step 3b.
- If the browser edit in 3b fails, the owner pastes the texts from `discord-edits.md` by hand (Edit → select all → paste).
- Never exercised in production before launch: an @everyone ping (needs the bot's "Mention Everyone" permission). Step 5 checks each one; a failed X
  thread is re-sent as single tweets, a failed Discord post means fixing the bot's channel permissions, then retry in #admin.
- Posts still say "arena on devnet". If the mainnet switch happens soon after launch, cancel or rewrite queued posts
  that would then be wrong: #13 (X, jackpot, 20:00 UTC) and `launch:<CA>:x-day3` (+72 h).
- Public mainnet RPC rate-limits; the GO scripts read `MAINNET_RPC_URL` if set (production uses the Helius key server-side).
- Do NOT post a CA anywhere manually before step 1 passes. Fake CAs appear within minutes of every launch.

## Rehearsed (5 Dec 2026, live mainnet data, nothing written)

`run.mjs rehearse` on a real pump.fun coin: 12/12 PASS: verify, save, 8 posts queued approved, CA first in
#official-links, X parts ≤ 280 by X counting, no foreign address, wrong creator refused, non-pump token refused,
missing mint refused, double press queues nothing new. `run.mjs sql` output inserted cleanly into a temp copy of
`marketing_posts`. `stamp.mjs` dry run + real run on a copy: all anchors found, second run changes nothing.
6 Dec: launch pack changed to edits (6 bot posts, first at +5 min), rehearse 12/12 PASS; race threshold 100K.
Holder API on a real coin: bonding curve excluded. Creator-rewards API on a real creator: rewards read correctly.
