# Launch & operations roadmap

Statuses: [ ] TODO · [~] IN PROGRESS · [?] NEEDS VERIFICATION · [!] BLOCKED · [x] DONE.
Claude only sets [x] in this file with evidence (audited Fri 4 Dec 09:30 UTC). Everything else you tick yourself.

## Done (history)
> Verified or confirmed before Fri 4 Dec. Kept for the record.
- [x] {done-service-key} Vercel env SUPABASE_SERVICE_ROLE_KEY set (powers the Apply buttons on this page).
  was: 1. Done|Vercel env SUPABASE_SERVICE_ROLE_KEY set (powers the Apply buttons on this page).
- [x] {done-supa-fns} Supabase functions `chat` + `history-sync` deployed for the new domain.
  was: 1. Done|Supabase functions `chat` + `history-sync` deployed for the new domain.
- [x] {done-domain} Domain degenwild.app live (www + apex redirect, degenwild.vercel.app redirects too).
  note: Re-checked 4 Dec: degenwild.app → www.degenwild.app answers 200.
- [x] {done-discord-links} Discord links switched to degenwild.app (#welcome, #announcements, #official-links, #wild-info).
  was: 1. Done|Discord links switched to degenwild.app (#welcome, #announcements, #official-links, #wild-info).
- [x] {done-repo-private} GitHub repo private (2 Dec).
  note: Re-checked 4 Dec: github.com/degenwild/degenwild is private.
- [x] {done-sweep} House wallet sweep removed (2 Dec): nothing moves SOL out of the house automatically any more.
- [x] {done-launch-time} Launch time decided: Fri 4 Dec ~20:00 UTC.
- [x] {done-race-pool} Wager race decided: 20 SOL every week, first race starts at the mainnet switch (site + FAQ updated).
- [x] {done-teaser} Launch teaser made: promo/launch-teaser (16:9 + 9:16 + Discord copies).
  note: Replaces the old "showcase video re-record" task.
- [x] {done-fund-bar} Site says devnet clearly: ARENA: DEVNET · Free to play + public 6 SOL "Mainnet fund" bar.

## Launch day: before the coin (Fri 4 Dec)
- [ ] {pre-x-profile} X: Edit profile → Website = degenwild.app; bio + banner set.
  was: 2. Today (Wed 2 Dec)|X: Edit profile → Website = degenwild.app; bio + banner set.
  due: 2026-12-04T18:00Z
- [ ] {pre-creator-wallet} Creator wallet funded: dev buy (~0.13 SOL) + pump.fun creation fee + a little for fees.
  was: 2. Today (Wed 2 Dec)|Creator wallet funded: dev buy (~0.13 SOL) + pump.fun creation fee + a little for fees.
  due: 2026-12-04T18:00Z
- [ ] {pre-demo} Switch the demo players back ON (#admin → Demo players), so the lobby is busy for launch.
  was: 3. Launch day, before the coin (Thu 3 Dec)|Midday: switch the demo players back ON (#admin → Demo players).
  note: Checked 4 Dec 09:30: demo_players is still OFF.
  due: 2026-12-04T18:00Z
- [ ] {pre-teaser-post} Post the launch teaser (Discord #announcements + X) a few hours before the coin.
  was: 3. Launch day, before the coin (Thu 3 Dec)|Afternoon: post the showcase video (Discord #announcements + X).
  due: 2026-12-04T19:00Z
- [ ] {pre-site-test} Open the site once more: lobby, a coinflip vs Degen Bot, a jackpot round, chat sign-in.
  was: 3. Launch day, before the coin (Thu 3 Dec)|Open the site once more: lobby, a coinflip vs Degen Bot, a jackpot round, chat sign-in.
  who: both
  due: 2026-12-04T19:30Z
- [?] {pre-phantom} Phantom "domain is new" warning: if still shown, send brand/launch/phantom-review-request.md as a GitHub issue on phantom/blocklist.
  was: 3. Launch day, before the coin (Thu 3 Dec)|Phantom "domain is new" warning: if still shown, send brand/launch/phantom-review-request.md as a GitHub issue on phantom/blocklist.
  note: Only you can see it: open degenwild.app in Phantom's browser on your phone.
- [ ] {pre-env-cleanup} Optional: Vercel → delete the unused env vars CRON_SECRET, SWEEP_TO, SWEEP_RESERVE_SOL.
  was: 2. Today (Wed 2 Dec)|Optional: Vercel → delete the unused env vars CRON_SECRET, SWEEP_TO, SWEEP_RESERVE_SOL.

## Launch minute (Fri 4 Dec ~20:00 UTC)
- [ ] {launch-create} Create $WILD on pump.fun from the creator wallet, with your dev buy.
  was: 4. Launch minute|Create $WILD on pump.fun from the creator wallet, with your dev buy.
  after: pre-creator-wallet
  due: 2026-12-04T20:00Z
  milestone
- [ ] {launch-apply} Copy the contract address → paste it on this page under "Coin" with the creator wallet → Apply.
  was: 4. Launch minute|Copy the contract address → paste it here under "Coin" with the creator wallet → Apply. Banner turns LIVE + Buy, $WILD leaderboard + rewards tracker switch on.
  after: launch-create
  note: Banner turns LIVE + Buy; $WILD leaderboard and the Mainnet fund bar switch on.
- [ ] {launch-tell-claude} Send Claude the contract address: Claude verifies the mint, Buy link, leaderboard and fund tracker (Phase A).
  after: launch-apply
- [ ] {launch-discord} Discord: contract address in #official-links FIRST, then the launch post in #announcements.
  was: 4. Launch minute|Discord: contract address in #official-links FIRST, then the launch post in #announcements.
  after: launch-apply
- [ ] {launch-x} X: launch post + thread, pin it.
  was: 4. Launch minute|X: launch post + thread, pin it.
  after: launch-apply

## Phase A · Launch verification (first hour)
> Nothing here is assumed: on 4 Dec 09:30 UTC $WILD was NOT launched yet (no mint saved, rewards tracker empty).
- [ ] {a-token} $WILD exists on pump.fun; the mint address saved on this page matches the one you created.
  who: claude
  after: launch-tell-claude
- [ ] {a-buy} Banner Buy button and pump.fun link open the right coin page.
  was: 5. First hour after launch|Check the site: banner Buy link opens the right coin; #leaderboard shows holders within a minute.
  who: both
  after: launch-apply
- [ ] {a-admin} This page recognises the token: Coin shows LIVE, "Ready for mainnet" box shows unclaimed rewards.
  who: claude
  after: launch-apply
- [ ] {a-board} #leaderboard $WILD holders tab shows holders within a minute.
  who: claude
  after: launch-apply
- [ ] {a-fund} Mainnet fund bar on the site moves as creator rewards come in.
  who: claude
  after: launch-apply
- [ ] {a-discord-ca} Contract address pinned in Discord (#official-links, #wild-info) and matches the real mint; warn about fake CAs and DMs.
  was: 5. First hour after launch|Pin the official contract address everywhere; warn about fake addresses and DMs.
  after: launch-discord
- [ ] {a-discord-info} Discord: edit #wild-info, add the FAQ entries, hype message in #arena.
  was: 5. First hour after launch|Discord: edit #wild-info, add the FAQ entries, hype message in #arena.
  after: launch-discord
- [ ] {a-x} X launch post + thread live and pinned; profile Website link works.
  after: launch-x, pre-x-profile
- [?] {a-teaser} Teaser video is published (Discord + X) and plays on mobile.
  after: pre-teaser-post
- [ ] {a-links} All public links checked: site, pump.fun, X, Discord invite, links in posts and #official-links.
  who: both
  after: launch-discord, launch-x

## Phase B · First 24-48 hours
> Watch what already exists. No new features this week.
- [ ] {b-house} Degen Bot (house) keeps joining coinflips; house wallet stays above 4 SOL (card on this page).
  who: claude
  after: launch-create
- [ ] {b-jackpot} Degen + Whale jackpot rounds keep drawing (ORAO VRF) and paying winners; no round stuck.
  who: claude
  after: launch-create
- [ ] {b-settle} Coinflips settle and refunds work (no battle stuck open past its timeout).
  who: claude
  after: launch-create
- [ ] {b-faucet} Faucet and "Try it free" demo wallet still hand out devnet SOL (new players can't play without it).
  who: claude
  after: launch-create
- [ ] {b-chat} Chat sign-in and messages work; remove spam/scam links quickly.
  after: launch-create
- [ ] {b-errors} Collect any errors players report (failed tx, wallet won't connect, RPC timeouts); send them to Claude.
  after: launch-create
- [ ] {b-rewards} Do NOT claim creator rewards before 6 SOL: the public fund bar counts only unclaimed rewards, claiming resets it.
  was: 6. First week|Do NOT claim creator rewards until they reach 6 SOL: the public "Mainnet fund" bar on the site counts only unclaimed rewards, so claiming would reset it.
  after: launch-apply
- [ ] {b-replies} Reply to early posts and buyers on X for the first hours.
  was: 5. First hour after launch|Reply to every early post and buyer on X for the first hours.
  after: launch-x

## Phase C · First week growth
- [ ] {c-daily} Daily: one clip or win of the day on X, leaderboard shout-out in Discord.
  was: 6. First week|Daily: one clip or win of the day on X, leaderboard shout-out in Discord.
  after: launch-create
- [ ] {c-feedback} Ask the community for feedback (what's confusing, what's missing); keep a short list for the two-week review.
  after: launch-create
- [ ] {c-fund-update} Post Mainnet fund progress once or twice a week (honest number from the bar).
  after: launch-apply
- [ ] {c-baseline} Claude pulls a day-7 snapshot: players, battles, jackpot rounds, SOL wagered, fees (devnet numbers).
  who: claude
  after: launch-create
  due: 2026-12-11T20:00Z

## Phase D · Two-week validation
> Decide with numbers before any real money goes into mainnet. All numbers are devnet (free SOL), so read them as interest, not revenue.
- [ ] {d-targets} Agree the GO targets for the review (Claude suggests numbers, you approve or change them).
  who: both
  due: 2026-12-11T20:00Z
  note: Suggested for approval only, not decided: ≥150 unique wallets that played; ≥30% of players back on another day; ≥1,000 coinflips; ≥150 jackpot rounds; failed-tx rate under 2%; Discord +200 members; creator rewards ≥ 6 SOL.
- [ ] {d-stats} Claude pulls the two-week numbers: unique wallets, returning wallets, coinflips, jackpot players + rounds, SOL wagered, fees, failed tx.
  who: claude
  after: d-targets
  due: 2026-12-18T20:00Z
- [ ] {d-community} Community: Discord + X follower growth, $WILD holders, feedback list summarised.
  after: c-feedback
  due: 2026-12-18T20:00Z
- [ ] {d-mechanics} Confirm every mechanic worked for two weeks without manual fixes (coinflip, jackpot, house, faucet, chat).
  who: both
  after: b-house, b-jackpot, b-settle
- [ ] {d-review} Two-week review: GO / NO-GO for mainnet. GO only if targets are met, legal (Phase E) and security (Phase F) are clear, and the money (Phase G) is there.
  who: both
  after: d-stats, d-community, d-mechanics
  due: 2026-12-18T20:00Z
  milestone

## Phase E · Legal (blocks mainnet)
- [!] {e-lawyer} Real-money games of chance need a licence where you and your players are (Switzerland: BGS Art. 130). Get written advice from a lawyer, or run through a licensed operator.
  was: 7. Mainnet: blocked until legal is clear|Legal: real-money games of chance need a licence where you and your players are (Switzerland: BGS Art. 130). Get written advice from a lawyer, or run through a licensed operator, BEFORE anything below.
  note: Blocks every real-money step below.
  milestone
- [ ] {e-geo} Geographic restrictions: which countries are blocked (from the lawyer's advice) and how (geo-block on the site + terms).
  after: e-lawyer
- [ ] {e-age} Age restriction: 18+ (or local legal age) confirmation before playing.
  after: e-lawyer
- [ ] {e-terms} Terms of use + risk notice (no guaranteed winnings, play responsibly) linked in the footer and welcome slides.
  who: both
  after: e-lawyer

## Phase F · Security & technical readiness
- [ ] {f-review} Review every money instruction: escrow create / join / settle / refund for coinflips, jackpot enter / draw / pay.
  was: 7. Mainnet: blocked until legal is clear|Security review of every money path + all program tests passing.
  who: claude
- [ ] {f-vrf} ORAO VRF: randomness can't be predicted or re-rolled; draws can't be settled before the result is fulfilled.
  who: claude
- [ ] {f-fees} Fee maths: house fee, holder fee (2.5%, 1M $WILD min) and jackpot cuts add up, no rounding loss or overflow.
  who: claude
- [ ] {f-admin} Treasury + admin controls: who can change fees, the treasury and pause; PDA seeds and account checks.
  who: claude
- [ ] {f-tests} All program tests pass (create, settle, jackpot, whale jackpot, holder fee, username).
  who: claude
  note: 6 test files in programs/degenwild/tests, not run since the last changes.
- [ ] {f-recovery} Failure + recovery: what happens if a keeper is down, VRF is slow or an RPC fails mid-round (refund paths).
  who: claude
- [ ] {f-rpc} Frontend: RPC errors shown clearly, no private RPC key in the public build.
  who: claude
- [ ] {f-keys} Upgrade key in a safe wallet or a Squads multisig; deploy wallet separate from the house wallet.
  was: 7. Mainnet: blocked until legal is clear|Upgrade key in a safe wallet or a Squads multisig.
- [ ] {f-plan} Written deploy + rollback plan (same program ID, config checklist, how to pause).
  who: claude
  after: f-review, f-tests

## Phase G · Mainnet money & switch
> Estimates from the current build (degenwild.so 504,648 bytes, mainnet rent 4 Dec). Re-measure right before deploying; nothing here is guaranteed.
- [ ] {g-deploy-sol} ~6.2 SOL in the deploy wallet at deploy time: ~3.1 SOL stays in the program account (rent, ~100 KB headroom), ~2.6-3 SOL upload buffer comes back right after.
  was: 8. Mainnet: money needed (when unblocked)|~6.2 SOL in the deploy wallet at deploy time: ~3.1 SOL stays in the program account, ~3 SOL upload buffer comes back right after.
  note: Covered by the 6 SOL Mainnet fund + a little extra for fees.
- [ ] {g-setup-sol} ~0.05 SOL to set up the platform, Degen + Whale jackpot and holder-fee accounts.
  was: 8. Mainnet: money needed (when unblocked)|~0.05 SOL to set up the platform, Degen + Whale jackpot and holder-fee accounts.
- [ ] {g-house-sol} House wallet (Degen Bot) bankroll: 10-20 SOL (it joins battles up to 1 SOL and pays jackpot draws).
  was: 8. Mainnet: money needed (when unblocked)|House wallet (Degen Bot) bankroll: 10-20 SOL (it joins battles up to 1 SOL and pays jackpot draws).
- [ ] {g-ops-sol} Operational reserve: ~0.5 SOL for keeper fees + ORAO VRF request fees (the keeper pays each jackpot draw).
- [ ] {g-race-sol} Wager race pool: 20 SOL per week, set aside before the first race starts.
- [ ] {g-contingency} Contingency: ~10% on top of the total above.
- [ ] {g-rpc} Paid mainnet RPC (Helius, ~$50/month).
  was: 8. Mainnet: money needed (when unblocked)|Paid mainnet RPC (Helius, ~$50/month).
- [ ] {g-funded} Mainnet fund reached (6 SOL): claim creator rewards, post that the goal is hit.
  was: 6. First week|At 6 SOL: claim, then start the mainnet switch (sections 7-9). Post that the goal is hit.
  after: b-rewards
  milestone
- [ ] {g-deploy} Deploy the program to mainnet (same program ID) with ~100 KB headroom.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Deploy the program to mainnet (same program ID) with ~100 KB headroom.
  who: both
  after: d-review, e-lawyer, f-plan, f-keys, g-funded, g-deploy-sol
- [ ] {g-init} Initialize platform (real fee treasury), Degen + Whale jackpots, holder fee (REAL $WILD mint, 1M min, 2.5%).
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Initialize platform (real fee treasury), Degen + Whale jackpots, holder fee (REAL $WILD mint, 1M min, 2.5%).
  who: both
  after: g-deploy, g-setup-sol
- [ ] {g-vercel} Vercel: mainnet RPC + VITE_CLUSTER=mainnet; keeper devnet guards lifted.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Vercel: mainnet RPC + VITE_CLUSTER=mainnet; keeper devnet guards lifted.
  who: both
  after: g-init, g-rpc
- [ ] {g-off} Off on mainnet: faucet, "Try it free" demo wallet, demo players (+ `select cron.unschedule('demo-players');`).
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Off on mainnet: faucet, "Try it free" demo wallet, demo players (+ `select cron.unschedule('demo-players');`).
  who: claude
  after: g-init
- [ ] {g-text} Site text: FAQ, Roadmap, banner, holder strip, welcome slides, How it works (all devnet wording).
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Site text: FAQ, Roadmap, banner, holder strip, welcome slides, How it works (all devnet wording).
  who: claude
  after: g-init
- [ ] {g-test} Small real test: 0.05 SOL coinflip vs Degen Bot, one Degen + one Whale round, fee lands in the treasury.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Small real test: 0.05 SOL coinflip vs Degen Bot, one Degen + one Whale round, fee lands in the treasury.
  who: both
  after: g-vercel, g-off, g-house-sol
- [ ] {g-race} Start the wager race: set firstRace in app/src/config.ts (Claude does it), 20 SOL weekly pool.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Start the wager race: set firstRace in app/src/config.ts (Claude does it), 20 SOL weekly pool.
  who: claude
  after: g-test, g-race-sol
- [ ] {g-announce} Announce mainnet on Discord + X.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Announce on Discord + X.
  after: g-test
  milestone
