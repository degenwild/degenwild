# DegenWild AI marketing department + Claude ops bridge

Everything here runs on a **$0 budget**. No paid APIs, subscriptions or hosting, and no payment method anywhere.

## 1. Architecture

```
 Claude Code (your plan)                        Always on, free (existing infra)
 ┌──────────────────────────┐   queue.mjs push   ┌──────────────────────────────────────────┐
 │ .claude/agents/          │ ─────────────────▶ │ Vercel  /api/marketing  (1 function)      │
 │  x-growth-manager        │                    │  enqueue → policy check → marketing_posts │
 │  discord-community-mgr   │                    │  tick (every minute, Supabase pg_cron):   │
 │  creative-director       │                    │   · $WILD verified on mainnet?            │
 │  growth-analyst          │                    │   · chain_tx → winner/milestone drafts    │
 └──────────────────────────┘                    │   · publish due posts, retry, no dupes    │
                                                 │   · Discord scam watch → #moderator-only  │
 #admin (your browser)                           │   · daily / weekly report                 │
 ┌──────────────────────────┐  signed actions    │  discord: /ca /links /faq /devnet         │
 │ Roadmap + Claude bridge  │ ─────────────────▶ └───────┬─────────────────────┬────────────┘
 │ DO / CHECK WITH CLAUDE   │                            │ bot token (REST)    │ Buffer API (free)
 └───────────┬──────────────┘                            ▼                     ▼
             │ http://127.0.0.1:4777 (your PC only)   Discord              X (via Buffer)
             ▼                                                          or manual "Post on X"
   app/scripts/ops-worker/worker.mjs → claude -p (allowlisted tools)
```

- **Writing** (Claude Code agents) happens while you have a Claude session open.
  - The agents write a week of posts at a time into the queue.
- **Publishing, events, moderation flags and reports** run 24/7 on Vercel and Supabase. Your computer can be off.
- **The ops bridge** (DO / CHECK WITH CLAUDE in #admin) needs your computer on, with the worker running.

## 2. Cost of every piece

| Piece | Cost | Free-tier limits | Payment method? | Notes |
|---|---|---|---|---|
| Claude Code agents and ops worker | $0 extra | Your plan's usage limits | No | Uses your existing login. |
| Vercel `/api/marketing` | $0 | Hobby: 12 functions (this is the 12th), 1M invocations/month (the tick is ~43k) | No | Hobby is meant for non-commercial use; revisit at mainnet. |
| Supabase tables and pg_cron | $0 | 500 MB DB; the marketing tables are tiny | No | Already in use (history-sync, demo-players). |
| Discord bot | $0 | API rate limits (handled) | No | Official Discord Developer Portal. |
| Discord AutoMod | $0 | Built in | No | Does the actual blocking. |
| **X via Buffer Free** | $0 | 3 channels, 10 scheduled posts per channel (we hand posts over only when due), 600 API calls/day, metrics for 31 days, threads limited on Free | **No** | Official X partner. |
| X manual fallback | $0 | One click per post | No | `x.com/intent/post`, X's own share link. |
| ~~X API~~ | **paid** | Pay-per-use since Feb 2026, about $0.015 per post and $0.20 per post with a link; free tier closed to new signups | Yes | **Not used.** |
| ~~Paid MCP or schedulers~~ | paid | n/a | Yes | Not used. |

Upgrade path, only after revenue and your approval:
- The paid X API, for reading mentions and follower counts.
- Buffer Essentials, for unlimited threads.
- Hosted agents.

## 3. Publishing policy

See `POLICY.md`. It is enforced in `app/server/marketing/policy.ts` when a post is queued and again right before it is sent.

**It needs your approval before anything goes live.**

## 4. Go live (in this order; each step needs you)

1. **Approve `POLICY.md`.** Tell Claude, or edit it.
2. **Database.** Apply `supabase/migrations/0011_marketing.sql` in Supabase. Run this first, with a fresh random value:
   ```sql
   select vault.create_secret('<random 32+ chars>', 'marketing_secret');
   ```
3. **Vercel env.** Set `MARKETING_SECRET`, the same value as in step 2. Then set `MARKETING_MODE=dry`.
4. **Discord bot.**
   - At discord.com/developers, create the application "DegenWild Bot" and add the bot.
   - Turn on the **Message Content Intent**.
   - Invite it with **only** these permissions: View Channels, Send Messages, Embed Links, Read Message History. Do not grant admin, manage, ban or kick.
   - Restrict it per channel. It may post in #announcements, #official-links, #wild-info, #wins and #moderator-only. It only reads #arena (scam watch) and never posts there.
   - Set these in Vercel:
     - `DISCORD_BOT_TOKEN`
     - `DISCORD_PUBLIC_KEY`
     - `DISCORD_CHANNELS={"announcements":"…","official-links":"…","wild-info":"…","wins":"…","mods":"…"}`
     - `DISCORD_WATCH=<#arena id>`
     - `DISCORD_STAFF_ROLES=<mod role ids>`
     - `DISCORD_INVITE=<invite code>`
   - Set **Interactions Endpoint URL** = `https://www.degenwild.app/api/marketing?task=discord`.
   - Register the commands once: Claude does this with your token in the session.
5. **Discord AutoMod** (Server Settings → AutoMod, free):
   - Turn on "Block suspicious links" and "Block mention spam".
   - Add a keyword rule: `airdrop*, claim now, seed phrase, private key, wallet connect, validate your wallet, support ticket, dm me`.
6. **X via Buffer.**
   - Create a free Buffer account (no card) and connect the DegenWild X account.
   - Under Settings → API, create a key.
   - Set in Vercel: `BUFFER_API_KEY`, `BUFFER_ORG_ID`, `BUFFER_X_CHANNEL_ID` (Claude can look up both ids with the key), and `BUFFER_DRAFT_ONLY=true` for the first test, which creates Buffer drafts and posts nothing.
   - Without Buffer, X posts land in the manual queue instead.
7. **Deploy** (push), then watch a few dry ticks. `/api/marketing?task=overview` shows the status.
8. When you're happy, set `MARKETING_MODE=live`. To let routine posts go without approval, also set `MARKETING_AUTOPUBLISH=true`. Sensitive posts always wait for approval.

## 5. Queue file format (what the agents write)

```json
{ "posts": [
  { "source": "x-growth-manager", "platform": "x", "category": "gameplay",
    "scheduled_at": "2026-12-05T15:00:00Z",
    "parts": [ { "text": "...", "media": [ { "url": "https://www.degenwild.app/media/x.png", "kind": "image", "alt": "..." } ] },
               { "text": "thread part 2" } ] },
  { "source": "discord-community-manager", "platform": "discord", "target": "wild-info", "category": "community",
    "parts": [ { "text": "..." } ] }
] }
```

Run these from the repo root:

```bash
node app/scripts/marketing/queue.mjs check marketing/queue/<file>.json
```

```bash
node app/scripts/marketing/queue.mjs push marketing/queue/<file>.json
```

`push` needs `MARKETING_SECRET` in `app/.env.marketing`, which is git-ignored.

```bash
node app/scripts/marketing/queue.mjs report week
```

```bash
node app/scripts/marketing/queue.mjs demo
```

`demo` runs the full dry-run test campaign and writes `test-campaign-result.md`.

## 6. Weekly content calendar (starting point; the analyst adapts it)

| Day | X (2–4 per day, including auto highlights, which are capped at 3) | Discord |
|---|---|---|
| Mon | Weekly recap (community) + a feature showcase (gameplay) | Weekly report summary in #announcements |
| Tue | Hype clip or meme (creative-director) | (no bot posts in #arena) |
| Wed | Development: what shipped, or Mainnet fund progress | Highlight of the day |
| Thu | Gameplay: biggest flip of the week | Leaderboard shout-out |
| Fri | Hype: weekend jackpot push | Event or community prompt |
| Sat | Community question | Highlights (automatic) |
| Sun | Best win of the week (win card) | Quiet day |

The rules:
- Every category appears at least weekly.
- Never post the same text twice.
- Token posts only from verified facts, with approval.

## 7. Claude ops bridge (#admin → Roadmap)

1. **One time:** run `claude` in a WSL terminal and `/login`.
2. **Each session:** run `node app/scripts/ops-worker/worker.mjs` and leave it open.
3. **First time in #admin:** Roadmap → Claude bridge → set up. Paste the pairing token the worker printed.
4. Click **DO WITH CLAUDE** or **CHECK WITH CLAUDE** on any task.
   - Only a CHECK with passing evidence marks a task DONE.
   - A DO result sets the task to NEEDS VERIFICATION.
   - Tasks marked YOU ONLY or NEEDS YOUR APPROVAL get step-by-step guidance and are never executed.
5. The history is in `app/scripts/ops-worker/history/<task>.jsonl` (git-ignored). It records commands, evidence, files changed and errors.

Limits:
- It only works while the worker runs on your computer.
- It only works from a browser on that same computer (#admin on another device can't reach it).
- Changes Claude makes are left uncommitted for you to review.
