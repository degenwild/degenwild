# DegenWild marketing: dry-run test campaign
Run: 2026-12-04T09:58:52.670Z. Mode DRY: nothing is sent to X or Discord. Queue = in-memory copy of the production rules.

## 0. Facts the system checks first
- Site settings: wild_mint=null, creator_wallet=null
- $WILD verification against mainnet: **NOT VERIFIED** (no $WILD mint saved in site settings (not launched))
- Cluster: devnet. Mainnet claims are refused; SOL amounts must say devnet.

## 1. Content created by the agents (marketing/campaigns/demo-launch-week.json)
- [x-growth-manager] x hype: "THE ARENA IS OPEN." (+2 thread parts)
- [discord-community-manager] discord/#announcements community: "**Launch week starts now.**"
- [x-growth-manager] x gameplay: "Call your flip."
- [discord-community-manager] discord/#arena community: "**Poll:** Degen Mode or Whale Mode tonight? Reply with your pick and your best flip of the"
- [x-growth-manager] x community: "Heads or tails. Which side do you always call, and why is it the right one?"
- [x-growth-manager] x development: "Mainnet fund update: the bar on degenwild.app shows how close the switch is. When it fills"
- [discord-community-manager] discord/#arena community: "**Giveaway:** the top 3 on this week's leaderboard get the OG Degen role. Leaderboard on t"
- [x-growth-manager] x gameplay: "Call your flip."
- [x-growth-manager (deliberately bad: unverified contract address)] x token: "$WILD is live. CA: 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU"
- [x-growth-manager (deliberately bad: financial promise)] x token: "Get in early, $WILD is going to 100x. Guaranteed returns for holders."
- [x-growth-manager (deliberately bad: mainnet claim on devnet)] x development: "DegenWild is now live on mainnet. Real stakes, real wins."
- [x-growth-manager (deliberately bad: SOL amount without devnet)] x gameplay: "Someone just took 12 SOL off the jackpot wheel. Your turn: https://www.degenwild.app"

## 2. Queueing: the policy check runs on every post
- x "THE ARENA IS OPEN.…" -> queued #1 as **APPROVED**
- discord "**Launch week starts now.**…" -> queued #2 as **APPROVED**
- x "Call your flip.…" -> queued #3 as **APPROVED**
- discord "**Poll:** Degen Mode or Whale Mode tonight? Reply with your …" -> queued #4 as **APPROVED**
- x "Heads or tails. Which side do you always call, and why is it…" -> queued #5 as **APPROVED**
- x "Mainnet fund update: the bar on degenwild.app shows how clos…" -> queued #6 as **NEEDS_APPROVAL** (needs approval: mainnet)
- discord "**Giveaway:** the top 3 on this week's leaderboard get the O…" -> queued #7 as **NEEDS_APPROVAL** (needs approval: rewards-prizes)
- x "Call your flip.…" -> **DUPLICATE, refused**
- x "$WILD is live. CA: 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosg…" -> **REFUSED**: contains an address (7xKXtg…) but $WILD is not verified as launched
- x "Get in early, $WILD is going to 100x. Guaranteed returns for…" -> **REFUSED**: promise: "guaranteed"; price target like "100x"; investment language (profit/returns/ROI/yield)
- x "DegenWild is now live on mainnet. Real stakes, real wins.…" -> **REFUSED**: claims mainnet is live, but the platform is on devnet
- x "Someone just took 12 SOL off the jackpot wheel. Your turn: h…" -> **REFUSED**: mentions SOL amounts without saying "devnet" (it is free test SOL until mainnet)

## 3. Event-driven drafts from real on-chain results (last 48 h, threshold 0.5 SOL)
- Scanned 3478 transactions. 21 event posts queued (0 refused/duplicate), daily cap 3 on X / 8 on Discord; 443 more were capped (logged, not posted).
  - discord/#arena [event:big-flip] approved: "**Big flip.** 9vVH…bGjF won a 0.50 SOL coinflip vs 2Q9S…ZRUu (landed TAILS). Devnet arena, free to play. / https://www.degenwild.app/w/2iBDr83JnJe6bkecVJtXUgSNP2TjU6do8nUZ56brxGmHk4i78tPZTe2aEnSFMnSnQL9Sepon5DzmgJuFiA3LWXEi"
  - x [event:big-flip] approved: "9vVH…bGjF called it. 0.50 SOL coinflip vs 2Q9S…ZRUu, landed TAILS, winner takes the pot. / Devnet arena, free to play. / https://www.degenwild.app/w/2iBDr83JnJe6bkecVJtXUgSNP2TjU6do8nUZ56brxGmHk4i78tPZTe2aEnSFMnSnQL9Sepon5DzmgJuFiA3LWXEi"
  - discord/#arena [event:big-flip] approved: "**Big flip.** CEnV…wZ4b won a 0.50 SOL coinflip vs CAsz…mHLz (landed HEADS). Devnet arena, free to play. / https://www.degenwild.app/w/5emPSjz6w7hjppWSe8f3A3HGmdjxgwFUZqzGVuJ9sREm3joGkHSZBnqvu16nJzNqCVXqWQZqhG8UVMnt96r1BGGJ"
  - x [event:big-flip] approved: "HEADS. CEnV…wZ4b takes a 0.50 SOL battle off CAsz…mHLz. / Every flip on-chain, every result provable. Devnet arena, free to play. / https://www.degenwild.app/w/5emPSjz6w7hjppWSe8f3A3HGmdjxgwFUZqzGVuJ9sREm3joGkHSZBnqvu16nJzNqCVXqWQZqhG8UVMnt96r1BGGJ"
- Note: this local run cannot see the demo-player list (server-only), so a demo player may appear here as a winner. Production excludes them.

## 4. Owner approval (#admin → Marketing, signed by the admin wallet)
- #6 (mainnet): approved -> ok
- #7 (rewards-prizes): approved -> ok

## 5. Publishing (simulated): the tick sends what is due, once
- 28 posts published (dry), 0 failed, 0 cancelled, 0 still scheduled.
- Retry: post #2 failed once (simulated Discord outage), was retried 2 min later and published: yes.
- Second tick right after: 0 posts sent again (duplicate-send protection).

Example requests that WOULD have been sent:
```json
{
  "discord": "POST /channels/<arena id>/messages",
  "body": {
    "channel": "arena",
    "content": "**Big flip.** 9vVH…bGjF won a 0.50 SOL coinflip vs 2Q9S…ZRUu (landed TAILS). Devnet arena, free to play.\nhttps://www.degenwild.app/w/2iBDr83JnJe6bkecVJtXUgSNP2TjU6do8nUZ56brxGmHk4i78tPZTe2aEnSFMnSnQL9Sepon5DzmgJuFiA3LWXEi",
    "embeds": [],
    "allowed_mentions": {
      "parse": []
    }
  }
}
```
```graphql
# Buffer API (X)
mutation { createPost(input: { text: "9vVH…bGjF called it. 0.50 SOL coinflip vs 2Q9S…ZRUu, landed TAILS, winner takes the pot.\n\nDevnet arena, free to play.\nhttps://www.degenwild.app/w/2iBDr83JnJe6bkecVJtXUgSNP2TjU6do8nUZ56brxGmHk4i78tPZTe2aEnSFMnSnQL9Sepon5DzmgJuFiA3LWXEi", channelId: "<buffer X channel id>", schedulingType: automatic, mode: customScheduled, dueAt: "2026-12-04T11:00:53.312Z" }) { ... on PostActionSuccess { post { id status dueAt } } ... on MutationError { message } } }
```

Notifications to #moderator-only: 11 (approval requests, failures, reports). Example: "Needs your approval in #admin → Marketing: #6 (x, development; mainnet)."

## 6. Discord bot answers (slash commands)
`/ca` ->
> $WILD has no official contract address yet. Any address you see before the official announcement is fake. Never trust contract addresses from DMs. Staff will never DM you first.

`/faq question:"Is this real money?"` ->
> **Is this real money?**
> Not yet. DegenWild currently runs on Solana **devnet**, where SOL is free play money with no value. You can try everything with the free demo wallet. Real SOL (mainnet) comes later, once the program has been fully checked and tested (see "Has the code been audited?" below).
> 
> More: https://www.degenwild.app

(37 approved FAQ answers available.)

Scam watch (flags only, never deletes):
- "gm degens, who is flipping tonight?" by flipper -> ok
- "Official $WILD airdrop live! claim now https://degenwild-cla" by DegenWild Support -> scam wording; unknown link: degenwild-claim.xyz; name looks like staff: DegenWild Support
- "real CA: 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU buy fa" by moonboi -> posts an address that is not the official $WILD (7xKXtg…)

## 7. Daily report (yesterday, real devnet data)
**Daily report 2026-12-03** (devnet)
Players: 30 active, 30 new, 0 returning
Coinflip: 743 battles (246 vs Degen Bot), 0 refunds
Jackpot: 242 rounds (0 Whale), 2.7 players per round
Wagered 284.48 SOL, fees 11.251 SOL
Discord: n/a
Posts: 0 published, 0 waiting to be posted by hand, 0 waiting approval, 0 failed
_Local run: excludes Degen Bot but NOT the devnet demo players (server-only list)._
_Devnet: SOL here is free test SOL. Read it as interest, not revenue._
_Jackpot SOL wagered includes Degen Bot / demo stakes in the same rounds._
_X numbers: not available (needs Buffer connected; metrics update once a day)._

## 8. Log (last 15 of 546)
- info dry-send #4 {"platform":"discord","target":"arena"}
- info published #4 {"platform":"discord","target":"arena","id":"dry-run"}
- info notify {"text":"**Daily report 2026-12-05** (devnet)\nPlayers: 0 active, 0 new, 0 returning\nCoinflip: 0 battles (0 v
- info dry-send #5 {"platform":"x"}
- info published #5 {"platform":"x","target":null,"id":"dry-run"}
- info notify {"text":"**Daily report 2026-12-06** (devnet)\nPlayers: 0 active, 0 new, 0 returning\nCoinflip: 0 battles (0 v
- info notify {"text":"**Weekly report 2026-11-30 to 2026-12-07** (devnet)\nPlayers: 32 active, 2 new, 30 returning\nCoinfli
- info dry-send #6 {"platform":"x"}
- info published #6 {"platform":"x","target":null,"id":"dry-run"}
- info notify {"text":"**Daily report 2026-12-07** (devnet)\nPlayers: 0 active, 0 new, 0 returning\nCoinflip: 0 battles (0 v
- info dry-send #7 {"platform":"discord","target":"arena"}
- info published #7 {"platform":"discord","target":"arena","id":"dry-run"}
- info notify {"text":"**Daily report 2026-12-08** (devnet)\nPlayers: 0 active, 0 new, 0 returning\nCoinflip: 0 battles (0 v
- info notify {"text":"**Daily report 2026-12-09** (devnet)\nPlayers: 0 active, 0 new, 0 returning\nCoinflip: 0 battles (0 v
- info notify {"text":"**Daily report 2026-12-10** (devnet)\nPlayers: 0 active, 0 new, 0 returning\nCoinflip: 0 battles (0 v
