# Launch & operations roadmap

Statuses: [ ] TODO · [~] IN PROGRESS · [?] NEEDS VERIFICATION · [!] BLOCKED · [x] DONE.
Claude only sets [x] in this file with evidence (audited Fri 4 Dec 09:30 UTC). Everything else you tick yourself.

## Done (history)
> Verified or confirmed before Fri 4 Dec. Kept for the record.
- [x] {done-service-key} Vercel env SUPABASE_SERVICE_ROLE_KEY set (powers the Apply buttons on this page).
  mode: verify
  check: Call GET https://www.degenwild.app/api/marketing?task=overview or POST /api/site-settings without a body: a 400 (not 503 'Not set up') proves SUPABASE_SERVICE_ROLE_KEY is set. Never print the key.
  was: 1. Done|Vercel env SUPABASE_SERVICE_ROLE_KEY set (powers the Apply buttons on this page).
- [x] {done-supa-fns} Supabase functions `chat` + `history-sync` deployed for the new domain.
  mode: verify
  check: curl -i -X OPTIONS the Supabase functions chat and history-sync (https://qotqwwthqdkarnvymxfy.supabase.co/functions/v1/<name>) with Origin https://www.degenwild.app; PASS if CORS allows that origin. Also check public.chain_sync.synced_at is recent.
  was: 1. Done|Supabase functions `chat` + `history-sync` deployed for the new domain.
- [x] {done-domain} Domain degenwild.app live (www + apex redirect, degenwild.vercel.app redirects too).
  mode: verify
  check: curl -sI https://degenwild.app, https://www.degenwild.app and https://degenwild.vercel.app: apex and vercel.app must redirect to www, www must answer 200 with the DegenWild HTML.
  note: Re-checked 4 Dec: degenwild.app → www.degenwild.app answers 200.
- [x] {done-discord-links} Discord links switched to degenwild.app (#welcome, #announcements, #official-links, #wild-info).
  mode: user
  check: Needs Discord access: if DISCORD_BOT_TOKEN is not configured, return NEEDS_YOUR_ATTENTION with what to look at.
  was: 1. Done|Discord links switched to degenwild.app (#welcome, #announcements, #official-links, #wild-info).
- [x] {done-repo-private} GitHub repo private (2 Dec).
  mode: verify
  check: gh repo view degenwild/degenwild --json visibility (PASS only if PRIVATE). Also confirm git remote points there.
  note: Re-checked 4 Dec: github.com/degenwild/degenwild is private.
- [x] {done-sweep} House wallet sweep removed (2 Dec): nothing moves SOL out of the house automatically any more.
  mode: verify
  check: grep app/vercel.json for crons and app/api + app/server for sweep code; PASS if no automatic transfer out of the house wallet exists.
- [x] {done-launch-time} Launch time decided: Wed 9 Dec 20:45 CET (19:45 UTC). Moved by the owner on 9 Dec (Mon 7 Dec 20:00 CET did not happen; was Sun 6 Dec 21:00, before that 20:00 CET; on 5 Dec it was 18:00 CET, before that Fri 4 Dec ~20:00 UTC).
  mode: user
  check: Owner decision.
- [x] {done-race-pool} Wager race decided: 20 SOL every week, first race starts at the mainnet switch (site + FAQ updated).
  mode: verify
  check: Check app/src/config.ts racePoolSol=20 and firstRace=null, and that the FAQ says the race starts at mainnet.
- [x] {done-teaser} Launch teaser made: promo/launch-teaser (16:9 + 9:16 + Discord copies).
  mode: verify
  check: Check promo/launch-teaser/ has the four DEGENWILD-teaser MP4s (ffprobe duration/size if available).
  note: Replaces the old "showcase video re-record" task.
- [x] {done-discord-bot} Discord bot "DegenWild Bot" live in the server: private, slash commands /ca /links /faq /devnet, scam watch flags to #moderator-only.
  mode: verify
  check: GET https://www.degenwild.app/api/marketing?task=overview shows discordBot, discordCommands and discordScamWatch true and 5 channels.
  note: Verified 4 Dec 10:51 UTC: commands registered (marketing_log), overview all green. Marketing still in dry mode.
- [x] {done-x-buffer} X connected through Buffer (free plan): the marketing queue sends X posts as Buffer drafts first.
  mode: verify
  check: GET https://www.degenwild.app/api/marketing?task=overview shows xVia buffer-drafts and buffer.ok true with channel twitter:DegenWild.
  note: Verified 4 Dec: key valid, channel twitter:DegenWild found (read-only check, nothing posted).
- [x] {done-legal} Legal settled (owner confirmed Fri 4 Dec): no legal phase. Mainnet goes live when the Mainnet fund goal is hit.
  mode: user
  check: Owner decision, recorded 4 Dec. Nothing to verify technically.
  was: 7. Mainnet: blocked until legal is clear|Legal: real-money games of chance need a licence where you and your players are (Switzerland: BGS Art. 130). Get written advice from a lawyer, or run through a licensed operator, BEFORE anything below.
- [x] {done-fund-bar} Site says devnet clearly: ARENA: DEVNET · Free to play + public 4 SOL "Mainnet fund" bar.
  mode: verify
  check: Fetch https://www.degenwild.app and the built JS: banner contains 'ARENA: DEVNET' and 'Free to play'; LaunchBanner.tsx has MAINNET_FUND_GOAL_SOL.

## Launch day: before the coin (Sun 6 Dec)
- [ ] {pre-x-profile} X: Edit profile → Website = degenwild.app; bio + banner set.
  mode: user
  check: X profile can't be read for free (X API is paid). Return NEEDS_YOUR_ATTENTION asking the owner to confirm, unless Buffer metadata shows the profile.
  was: 2. Today (Wed 2 Dec)|X: Edit profile → Website = degenwild.app; bio + banner set.
  due: 2026-12-06T17:00Z
  why: People who find DegenWild on X need one click to the real site, or they land on fakes.
  done: Your X profile links to degenwild.app and shows the bio and banner.
- [x] {pre-creator-wallet} Creator wallet funded: dev buy (~0.13 SOL) + pump.fun creation fee + a little for fees.
  note: Verified 4 Dec 10:30 UTC: F2jA8w3eXc3RCafwip94XnfKYY4jfFFAxWEmQq4wgRwV holds 0.339 SOL on mainnet.
  mode: external
  check: Wallet funding is the owner's action. If the owner gives the creator wallet address, read its MAINNET balance (public RPC, read-only) and PASS if >= 0.2 SOL; never ask for keys.
  was: 2. Today (Wed 2 Dec)|Creator wallet funded: dev buy (~0.13 SOL) + pump.fun creation fee + a little for fees.
  due: 2026-12-06T17:00Z
- [x] {pre-demo} Switch the demo players back ON (#admin → Demo players), so the lobby is busy for launch.
  mode: verify
  check: Read public site_settings (Supabase REST, public key): PASS if demo_players=true, or if it is before Sun 6 Dec 18:00 UTC and the pg_cron job demo-on-launch is scheduled (it switches demo_players on then).
  was: 3. Launch day, before the coin (Thu 3 Dec)|Midday: switch the demo players back ON (#admin → Demo players).
  note: Automated (5 Dec): pg_cron job `demo-on-launch` switches demo players ON at Sun 6 Dec 18:00 UTC (1 h before the coin), then removes itself.
  due: 2026-12-06T17:00Z
  why: A busy lobby at launch makes new visitors stay and play instead of leaving an empty room.
  done: Demo players are ON in #admin and the lobby shows open coinflips.
- [ ] {pre-teaser-post} Post the launch teaser (Discord #announcements + X) a few hours before the coin.
  mode: user
  check: Posting from the owner's accounts. PASS only with evidence (a marketing_posts row published to Discord, or a post URL the owner gives).
  was: 3. Launch day, before the coin (Thu 3 Dec)|Afternoon: post the showcase video (Discord #announcements + X).
  due: 2026-12-06T18:00Z
  why: The teaser builds hype so people are watching when the coin goes live.
  done: The teaser is posted in Discord #announcements and on X.
- [ ] {pre-site-test} Open the site once more: lobby, a coinflip vs Degen Bot, a jackpot round, chat sign-in.
  mode: joint
  check: Run a headless Playwright smoke test of https://www.degenwild.app (lobby renders, jackpot page renders, no console errors). Read-only: never connect a wallet or send a transaction. Chat sign-in and an actual flip need the owner: report those as NEEDS_YOUR_ATTENTION.
  was: 3. Launch day, before the coin (Thu 3 Dec)|Open the site once more: lobby, a coinflip vs Degen Bot, a jackpot round, chat sign-in.
  who: both
  due: 2026-12-06T18:30Z
  why: A last check catches anything broken before the launch traffic arrives.
  done: Lobby, a coinflip vs Degen Bot, a jackpot round and chat sign-in all work.
- [?] {pre-phantom} Phantom "domain is new" warning: if still shown, send brand/launch/phantom-review-request.md as a GitHub issue on phantom/blocklist.
  mode: user
  check: Only visible in the owner's Phantom app. NEEDS_YOUR_ATTENTION with the steps.
  was: 3. Launch day, before the coin (Thu 3 Dec)|Phantom "domain is new" warning: if still shown, send brand/launch/phantom-review-request.md as a GitHub issue on phantom/blocklist.
  note: Only you can see it: open degenwild.app in Phantom's browser on your phone.
  why: A Phantom warning scares players away from connecting their wallet.
  done: Phantom opens degenwild.app with no warning, or the review request is sent.
- [ ] {pre-env-cleanup} Optional: Vercel → delete the unused env vars CRON_SECRET, SWEEP_TO, SWEEP_RESERVE_SOL.
  mode: user
  check: Vercel dashboard access is the owner's. Check the code no longer reads CRON_SECRET/SWEEP_TO/SWEEP_RESERVE_SOL (grep) and report that removing them is safe.
  was: 2. Today (Wed 2 Dec)|Optional: Vercel → delete the unused env vars CRON_SECRET, SWEEP_TO, SWEEP_RESERVE_SOL.
  why: Unused secrets are clutter and a small risk; removing them keeps the setup clean.
  done: CRON_SECRET, SWEEP_TO and SWEEP_RESERVE_SOL are gone from Vercel.

## Launch minute (Wed 9 Dec 20:45 CET = 19:45 UTC)
- [x] {launch-create} Create $WILD on pump.fun from the creator wallet, with your dev buy. ✓ Done 9 Dec 20:27 CET, CA 3n3TL9…pump, creator 72JL…yYNs (run.mjs check VERIFIED).
  mode: external
  check: Token creation is the owner's action. Verify: site_settings.wild_mint is set, the mint exists on Solana MAINNET (getAccountInfo, owner = SPL Token program) and pump.fun's bonding curve PDA ['bonding-curve', mint] (program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P) exists.
  was: 4. Launch minute|Create $WILD on pump.fun from the creator wallet, with your dev buy.
  after: pre-creator-wallet
  due: 2026-12-09T19:45Z
  milestone
  why: $WILD is what funds the mainnet switch: creator rewards from trading pay for it.
  done: $WILD exists on pump.fun with your dev buy.
- [x] {launch-apply} Copy the contract address → paste it on this page under "Coin" with the creator wallet → Apply. ✓ Done by Claude GO (site_settings.wild_mint + creator_wallet saved 19:28 UTC).
  mode: verify
  check: Public site_settings: wild_mint and creator_wallet both set and valid base58; /api/creator-rewards returns that creator.
  was: 4. Launch minute|Copy the contract address → paste it here under "Coin" with the creator wallet → Apply. Banner turns LIVE + Buy, $WILD leaderboard + rewards tracker switch on.
  after: launch-create
  note: Done by Claude on "GO — THAT'S OUR CA: <address>" (app/scripts/launch, brand/launch/GO.md), or the #admin Launch $WILD button as backup. Banner turns LIVE + Buy + CA; $WILD leaderboard and the Mainnet fund bar switch on.
  why: The site only shows the Buy button, holder leaderboard and fund bar once it knows the coin.
  done: The banner shows LIVE + Buy, and the leaderboard and fund bar are on.
- [x] {launch-tell-claude} Send Claude the contract address: Claude verifies the mint, Buy link, leaderboard and fund tracker (Phase A). ✓ Done: owner sent the pump.fun link 9 Dec; GO run end to end.
  note: The one command: GO — THAT'S OUR CA: <address>. Claude runs brand/launch/GO.md end to end.
  mode: user
  check: Owner sends the contract address in the Claude session.
  after: launch-apply
  why: Claude can only verify the launch once it has the real contract address.
  done: Claude has the contract address and starts the Phase A checks.
- [x] {launch-discord} Discord: contract address in #official-links FIRST, then the launch post in #announcements. ✓ Done: #official-links + #wild-info edited with CA/link; @everyone in #announcements posted 20:36 CET (by hand, bot was RPC-blocked; fixed in 0309f24).
  note: Queued by GO (launch pack, approved by your GO): #official-links first, then #announcements (@everyone) and #wild-info. Pinning stays manual.
  mode: external
  check: Publishing the official contract address is the owner's call. PASS only with evidence: a published marketing_posts row (discord) containing the verified mint, or a message link the owner provides.
  was: 4. Launch minute|Discord: contract address in #official-links FIRST, then the launch post in #announcements.
  after: launch-apply
  why: Posting the CA in #official-links first gives people one trusted source and beats fake CAs.
  done: The CA is in #official-links and the launch post is in #announcements.
- [x] {launch-x} X: launch post + thread, pin it. ✓ Done: owner tweeted the launch with the CA (x.com/DegenWild/status/2130746541665030604).
  note: Queued by GO via Buffer: CA tweet + 3-part thread (fits 280 by X counting). Pinning stays manual.
  mode: external
  check: PASS only with evidence: a published marketing_posts row (x) or a post URL the owner provides. Never claim it from memory.
  was: 4. Launch minute|X: launch post + thread, pin it.
  after: launch-apply
  why: X is where most buyers will find $WILD in the first hours.
  done: The launch post and thread are live and pinned on X.

## Phase A · Launch verification (first hour)
> Nothing here is assumed: on 4 Dec 09:30 UTC $WILD was NOT launched yet (no mint saved, rewards tracker empty).
- [x] {a-token} $WILD exists on pump.fun; the mint address saved on this page matches the one you created. ✓ Verified: mint on mainnet, pump.fun bonding curve, creator 72JL…yYNs, saved mint matches.
  mode: verify
  check: Same as launch-create's check: saved mint == mainnet mint that has a pump.fun bonding curve.
  who: claude
  after: launch-tell-claude
  why: Everything else builds on the right coin; a wrong mint would send people to a fake.
  done: The saved mint matches the real $WILD on pump.fun.
- [x] {a-buy} Banner Buy button and pump.fun link open the right coin page. ✓ Verified in browser: banner LIVE, Buy → pump.fun/coin/3n3TL9…pump, full CA shown.
  mode: verify
  check: Fetch the live site bundle / LaunchBanner: the Buy link must be https://pump.fun/coin/<saved mint> (pumpUrlOf in siteSettings.ts) and the saved mint must be the verified one; curl -sI that pump.fun URL.
  was: 5. First hour after launch|Check the site: banner Buy link opens the right coin; #leaderboard shows holders within a minute.
  who: both
  after: launch-apply
  why: A broken or wrong Buy link loses buyers or sends them to a scam.
  done: The banner Buy button and the pump.fun link open the real $WILD page.
- [ ] {a-admin} This page recognises the token: Coin shows LIVE, "Ready for mainnet" box shows unclaimed rewards.
  mode: verify
  check: GET https://www.degenwild.app/api/creator-rewards: creator equals site_settings.creator_wallet and returns numbers (no error).
  who: claude
  after: launch-apply
  why: This page drives the fund tracker; it has to read the coin correctly.
  done: Coin shows LIVE and the Ready for mainnet box shows unclaimed rewards.
- [x] {a-board} #leaderboard $WILD holders tab shows holders within a minute. ✓ Verified: /api/holders returns holders, bonding curve not listed.
  mode: verify
  check: GET https://www.degenwild.app/api/holders?mint=<saved mint>: returns a non-empty holder list.
  who: claude
  after: launch-apply
  why: Holders want to see themselves on the board; it shows the coin is real and live.
  done: The $WILD holders tab lists holders within a minute.
- [ ] {a-fund} Mainnet fund bar on the site moves as creator rewards come in.
  mode: verify
  check: Call /api/creator-rewards twice a few minutes apart, or compare with the last known value: unclaimed rewards > 0 after trading started.
  who: claude
  after: launch-apply
  why: The public fund bar is the promise to the community; it must move honestly.
  done: The Mainnet fund bar rises as creator rewards come in.
- [ ] {a-discord-ca} Contract address pinned in Discord (#official-links, #wild-info) and matches the real mint; warn about fake CAs and DMs.
  mode: external
  check: Needs Discord access (bot token) or the owner's confirmation; compare any found address with the verified mint.
  was: 5. First hour after launch|Pin the official contract address everywhere; warn about fake addresses and DMs.
  after: launch-discord
  why: A pinned, correct CA is the best protection against fake-coin scams.
  done: The CA is pinned in #official-links and #wild-info and matches the real mint.
- [ ] {a-discord-info} Discord: edit #wild-info, add the FAQ entries, hype message in #arena.
  mode: user
  check: Discord channel edits are manual. NEEDS_YOUR_ATTENTION unless the bot can read the channel.
  was: 5. First hour after launch|Discord: edit #wild-info, add the FAQ entries, hype message in #arena.
  after: launch-discord
  why: New members need the basics in one place without asking.
  done: #wild-info is updated, FAQ entries added and a hype message is in #arena.
- [ ] {a-x} X launch post + thread live and pinned; profile Website link works.
  mode: user
  check: X can't be read for free. Needs a post URL from the owner.
  after: launch-x, pre-x-profile
  why: The pinned post is the first thing visitors see on X.
  done: The launch post and thread are pinned and the profile link works.
- [?] {a-teaser} Teaser video is published (Discord + X) and plays on mobile.
  mode: user
  check: Needs post links from the owner.
  after: pre-teaser-post
  why: The teaser only helps if people can actually watch it, mostly on phones.
  done: The teaser is live on Discord and X and plays on mobile.
- [x] {a-links} All public links checked: site, pump.fun, X, Discord invite, links in posts and #official-links. ✓ Verified 200: site, pump.fun page, transparency (shows CA), X, discord.gg/Pc73Scwzv4.
  mode: joint
  check: curl every public link the project controls (site pages, /w/ share page, pump.fun page for the verified mint, Discord invite via the public invite API). Report each status. X links: owner confirms.
  who: both
  after: launch-discord, launch-x
  why: One dead or wrong link on launch day costs players and trust.
  done: Site, pump.fun, X, Discord invite and all posted links open the right place.

## Phase B · First 24-48 hours
> Watch what already exists. No new features this week.
- [ ] {b-house} Degen Bot (house) keeps joining coinflips; house wallet stays above 4 SOL (card on this page).
  mode: verify
  check: Read the house wallet devnet balance (CMSsRH5GeVceA6Ck3nhi63C8o6ZgJQR3mujypXHF7sqo, public RPC) and the last chain_tx rows: Degen Bot joined battles in the last hour. FAIL if balance < 4 SOL or no recent activity.
  who: claude
  after: launch-create
  why: Degen Bot keeps the lobby playable when there are few players.
  done: Degen Bot keeps joining and the house wallet stays above 4 SOL.
- [ ] {b-jackpot} Degen + Whale jackpot rounds keep drawing (ORAO VRF) and paying winners; no round stuck.
  mode: verify
  check: From public.chain_tx (last 24 h): jackpot settle events exist for Degen and Whale; check no open round older than its timer (read round accounts via the app's chain.ts helpers or the site's /api/jackpot status).
  who: claude
  after: launch-create
  why: A stuck jackpot round is the fastest way to lose players' trust.
  done: Jackpot rounds keep drawing and paying winners; no round is stuck.
- [ ] {b-settle} Coinflips settle and refunds work (no battle stuck open past its timeout).
  mode: verify
  check: From chain_tx (last 24 h): settled battles exist; list any open battle older than the refund timeout using the generated client in app/src/generated.
  who: claude
  after: launch-create
  why: Players need to get paid or refunded every time.
  done: Coinflips settle, refunds work and no battle is stuck past its timeout.
- [ ] {b-faucet} Faucet and "Try it free" demo wallet still hand out devnet SOL (new players can't play without it).
  mode: verify
  check: POST nothing. Check GET https://www.degenwild.app/api/faucet (or its status endpoint) answers and the faucet wallet balance on devnet is above the refill threshold.
  who: claude
  after: launch-create
  why: New players can't play devnet without free SOL.
  done: The faucet and Try it free wallet still hand out devnet SOL.
- [ ] {b-chat} Chat sign-in and messages work; remove spam/scam links quickly.
  mode: joint
  check: Check the Supabase chat function answers CORS for the site and that public.chat_messages has recent rows. Spam removal is manual.
  after: launch-create
  why: Chat is where scammers strike first; it has to work and stay clean.
  done: Chat sign-in and messages work and spam links are removed.
- [ ] {b-errors} Collect any errors players report (failed tx, wallet won't connect, RPC timeouts); send them to Claude.
  mode: user
  check: Owner collects player reports; Claude can look at Vercel logs only if the owner pastes them.
  after: launch-create
  why: Real player errors show what to fix next.
  done: Player-reported errors are collected and sent to Claude.
- [ ] {b-rewards} Do NOT claim creator rewards before 4 SOL: the public fund bar counts only unclaimed rewards, claiming resets it.
  mode: user
  check: Owner's rule. Verify only that /api/creator-rewards shows the rewards still unclaimed (not reset to ~0).
  was: 6. First week|Do NOT claim creator rewards until they reach 4 SOL: the public "Mainnet fund" bar on the site counts only unclaimed rewards, so claiming would reset it.
  after: launch-apply
  why: Claiming early resets the public fund bar and breaks the promise to the community.
  done: Creator rewards stay unclaimed until the fund reaches 4 SOL.
- [ ] {b-replies} Reply to early posts and buyers on X for the first hours.
  mode: user
  check: Owner's X account.
  was: 5. First hour after launch|Reply to every early post and buyer on X for the first hours.
  after: launch-x
  why: Early replies turn buyers into an active community.
  done: Early posts and buyers on X got replies in the first hours.

## Phase C · First week growth
- [ ] {c-daily} Daily: one clip or win of the day on X, leaderboard shout-out in Discord.
  mode: joint
  check: Check marketing_posts: at least one published gameplay/community post per day this week (when the marketing system is live).
  was: 6. First week|Daily: one clip or win of the day on X, leaderboard shout-out in Discord.
  after: launch-create
  why: Daily content keeps $WILD visible and gives people a reason to come back.
  done: One clip or win of the day on X and a leaderboard shout-out in Discord, daily.
- [ ] {c-feedback} Ask the community for feedback (what's confusing, what's missing); keep a short list for the next update.
  mode: user
  check: Owner collects feedback; Claude can summarise a pasted list.
  after: launch-create
  why: Player feedback shows what to fix before mainnet.
  done: A short feedback list is collected for the next update.
- [ ] {c-fund-update} Post Mainnet fund progress once or twice a week (honest number from the bar).
  mode: joint
  check: Check marketing_posts for a published fund update this week.
  after: launch-apply
  why: Honest progress updates keep the community behind the mainnet goal.
  done: Fund progress is posted once or twice a week.
- [ ] {c-baseline} Claude pulls a day-7 snapshot: players, battles, jackpot rounds, SOL wagered, fees (devnet numbers).
  mode: claude
  check: Run node app/scripts/marketing/queue.mjs report week and save it to marketing/reports/. PASS when the report exists with real numbers.
  who: claude
  after: launch-create
  due: 2026-12-13T19:00Z
  why: A day-7 snapshot shows whether launch week worked and sets the baseline for mainnet.
  done: A report with players, battles, jackpot rounds, SOL wagered and fees.

## Phase D · Mainnet GO / NO-GO (at 4 SOL)
> Order: launch the coin first (devnet platform). Once creator rewards reach 4 SOL (the Mainnet fund goal), switch to mainnet. Legal is settled. One decision at that moment: security (Phase E) clear + fund goal hit + the platform running smoothly since launch.
- [ ] {d-review} GO / NO-GO for the mainnet switch, as soon as 4 SOL of creator rewards are in: security (Phase E) is clear, the Mainnet fund goal is hit (Phase F) and the site has run without manual fixes since launch.
  mode: external
  check: The GO/NO-GO decision is the owner's. Claude prepares the evidence pack (Phase E results, fund status from the creator wallet / fund bar, today's chain_tx: settled battles and jackpot rounds, no stuck rounds) and returns NEEDS_YOUR_ATTENTION.
  who: both
  after: f-review, f-vrf, f-fees, f-admin, f-tests, f-recovery, g-funded
  milestone
  why: Real money goes live on mainnet; this is the one decision gate before it.
  done: A clear GO (or NO-GO with reasons) from security, funding and stability.

## Phase E · Security & technical readiness
> Finish before the coin launches: the mainnet switch can come within the first hour after launch (as soon as the 4 SOL fund is in).
- [x] {f-review} Review every money instruction: escrow create / join / settle / refund for coinflips, jackpot enter / draw / pay.
  mode: claude
  check: Read programs/degenwild/src: escrow create/join/settle/refund, jackpot enter/draw/pay. Report each check performed and each finding with file:line; PARTIAL if anything is unreviewed. Do not modify the program.
  was: 7. Mainnet: blocked until legal is clear|Security review of every money path + all program tests passing.
  who: claude
  why: Every SOL moves through these instructions; one bug here can lose player funds.
  done: Every money instruction is reviewed and findings are written down.
  note: Reviewed 5 Dec. 3 findings fixed + live on devnet (Squads #4, commit f05bd33): jackpot draw could be frozen by a pre-created ORAO request (now a draw nonce), a reassigned player wallet could block coinflip settle/refund (fixed), jackpot capped at 24 players so the refund fits one tx. 79 program tests pass; devnet coinflip + jackpot round settled after the upgrade.
- [x] {f-vrf} ORAO VRF: randomness can't be predicted or re-rolled; draws can't be settled before the result is fulfilled.
  mode: claude
  check: Review the ORAO VRF usage in programs/degenwild/src: request seed handling, fulfilment check before settle, no re-roll path. Report evidence with file:line.
  who: claude
  why: If randomness can be predicted or re-rolled, the games are not fair.
  done: Confirmed that draws can't be predicted, re-rolled or settled early.
  note: 5 Dec: both ORAO seeds now include a nonce picked at draw/join time (Squads #4 jackpot, #5 coinflip), so nobody can pre-create the request and block a draw or a joiner. Settle requires a fulfilled request from our own client + seed (jackpot.rs settle, settle_battle.rs); no re-roll path (draw only from Open, refund only after timeout). Tests: 83 pass. Devnet: jackpot round 602 + a coinflip vs Degen Bot joined with nonces, settled, and Verify fairness passes; pre-upgrade games still verify.
- [x] {f-fees} Fee maths: house fee, holder fee (2.5%, 100K $WILD min; usernames need the same) and jackpot cuts add up, no rounding loss or overflow.
  mode: claude
  check: Review fee maths in the program (checked arithmetic, rounding, basis points) and confirm with the existing tests in programs/degenwild/tests.
  who: claude
  why: Fee bugs either cheat players or leak treasury funds.
  done: House, holder and jackpot fees add up with no rounding loss or overflow.
  note: 5 Dec: no bug. Fee = pot x bps / 10,000 rounded down (u128, checked), fee + payout = pot always; coinflip + both jackpots 3.5%, 2.5% for a 100K $WILD holder winner; refunds return exact stakes. New test fee.rs no_lamport_is_lost_and_nothing_overflows_at_either_rate (dust to u64::MAX, both rates, >100% refused); 84 program tests pass. Known limit: settling is open to anyone and the 2.5% needs the winner's $WILD accounts in the settle tx. Our keeper, Degen Bot and the site always pass them (chain.ts holderExtras); a third party settling first without them makes a holder pay 3.5% (extra 1% to the treasury, settler gains nothing).
- [x] {f-admin} Treasury + admin controls: who can change fees, the treasury and pause; PDA seeds and account checks.
  mode: claude
  check: Review admin/treasury instructions: signer checks, has_one constraints, PDA seeds and bumps. Report with file:line.
  who: claude
  why: Admin powers decide who can move fees and the treasury; they must be locked down.
  done: Who can change fees, treasury and pause is confirmed, with seeds and account checks.
  note: 5 Dec: only PLATFORM_ADMIN 4VUJ… (hard-coded) can init the platform, update_treasury and admin_remove_username; update/init_holder_config need platform_config.admin (has_one); set_holder_min = holder keeper or admin. Fees are a constant (3.5%), holder fee capped at 3.5%. All PDAs use fixed seeds + stored bumps. Emergency pause added (Squads #6): admin-only set_paused stops create/join/jackpot entry, payouts/refunds/cancels keep working, players see a maintenance page (#admin → Launch → Emergency pause). Remaining by-design limits (runbook): admin key can't be rotated without an upgrade, a leaked keeper key can only set the holder minimum (worst case: more winners get 2.5%).
- [x] {f-tests} All program tests pass (create, settle, jackpot, whale jackpot, holder fee, username). 5 Dec: 79 pass on the full build; jackpot/battle tests also pass on the lean build.
  mode: claude
  check: Run the program test suite (cargo test in programs/degenwild, or the project's documented command in NOTES.md) and report pass/fail counts. Never deploy.
  who: claude
  note: 6 test files in programs/degenwild/tests, not run since the last changes.
  why: Passing tests are the baseline proof the program still works after changes.
  done: All program tests pass on the current code.
  note: 5 Dec 17:00 UTC: cargo test = 79 passed, 0 failed (after the security fixes). Devnet after the Squads #4 upgrade: 4-player jackpot round 602 drawn by the live keeper (with nonce), paid 0.965 of 1 SOL, Verify fairness passes; coinflip vs Degen Bot settled.
- [x] {f-recovery} Failure + recovery: what happens if a keeper is down, VRF is slow or an RPC fails mid-round (refund paths).
  mode: claude
  check: Read app/server/house.ts, jackpot.ts, settle.ts and the program refund paths: describe what happens when a keeper, VRF or RPC fails. PARTIAL if a path has no recovery.
  who: claude
  why: Things go wrong on mainnet; players must still get their money back.
  done: Refund paths work when a keeper is down, VRF is slow or an RPC fails.
  note: 5 Dec: settle, refund and draw are permissionless and checked on-chain; keepers (api/settle, api/jackpot) are idempotent and poked by any open page, and players can settle themselves. Keeper down = payouts wait, nothing lost. VRF never answers: coinflip refund after 750 slots (~5 min), jackpot refund after timeout (24-player cap keeps it one tx). Front-run of ORAO requests fixed with nonces. RPC errors: reads retry on 429; sends show a clear message and can be retried.
- [x] {f-rpc} Frontend: RPC errors shown clearly, no private RPC key in the public build.
  mode: verify
  check: Build with npm run build in app (no deploy) and grep dist/ for helius, api-key, apikey= or any private RPC URL; check the site falls back to /api/rpc.
  who: claude
  why: Clear errors keep players calm, and a leaked RPC key can be abused.
  done: RPC errors are shown clearly and no private key is in the public build.
  note: 5 Dec: VITE_RPC_URL= npm run build, grep of dist/ and of the live bundles for helius / api-key / apikey= / private RPC: none (only public explorer/mainnet URLs and help text). Live /api/rpc answers getSlot and refuses requestAirdrop; rate limits show 'The network is busy right now'.
- [ ] {f-keys} Upgrade key in a safe wallet or a Squads multisig; deploy wallet separate from the house wallet.
  mode: external
  check: Moving the upgrade key is the owner's action. Verify read-only: solana program show <program id> --url devnet shows the upgrade authority; report whether it is a multisig.
  was: 7. Mainnet: blocked until legal is clear|Upgrade key in a safe wallet or a Squads multisig.
  why: Whoever holds the upgrade key controls the program and the money in it.
  done: The upgrade key is in a multisig and the deploy wallet is separate from the house.
  note: 5 Dec: devnet done (upgrade authority = Squads 2-of-2 vault Ht9m…, deploy wallet 6CsG… is not the house CMSs…). Mainnet still open: Squads accounts are per network, so create a mainnet multisig and hand the program to it right after the mainnet deploy (runbook step 1.6).
- [x] {f-plan} Written deploy + rollback plan (same program ID, config checklist, how to pause).
  mode: claude
  check: Write a mainnet deploy + rollback runbook to brand/launch/mainnet-runbook.md for owner review (deploy, init, config, pause, rollback). PASS when the file exists and covers all five.
  who: claude
  after: f-review, f-tests
  why: A written plan makes the switch calm and makes a rollback possible.
  done: A deploy + rollback plan exists: program ID, config steps and how to pause.
  note: 5 Dec: brand/launch/mainnet-runbook.md covers deploy, init, config, pause and rollback (lean v3 303,208 B = 1.54 SOL rent on mainnet; mainnet accepts SBPF v3, mainnet ORAO is v3).

## Phase F · Mainnet money & switch
> Measured 5 Dec: lean launch build (`cargo build-sbf --features lean`, opt-level z, Whale merged into the jackpot instructions) = 331,736 bytes; mainnet rent 5 Dec. Re-measure right before deploying; nothing here is guaranteed.
- [ ] {g-deploy-sol} ~3.4 SOL in the deploy wallet at deploy time: 1.69 SOL stays in the program account (lean build, no spare room: grow later with `solana program extend`), the 1.69 SOL upload buffer comes back right after.
  mode: external
  check: Funding is the owner's. If given the deploy wallet address, read its MAINNET balance (read-only).
  was: 8. Mainnet: money needed (when unblocked)|~6.2 SOL in the deploy wallet at deploy time: ~3.1 SOL stays in the program account, ~3 SOL upload buffer comes back right after.
  note: 4 SOL goal: needed at once ~3.54 (program 1.69 + buffer 1.69 + setup/fees ~0.07 + keeper 0.1); ~1.86 is spent/locked. Rent 5 Dec: 331,781 B = 1.686 SOL; full build 415,877 B = 2.113 SOL.
  why: Deploying needs the SOL on hand at that moment, or the deploy fails halfway.
  done: ~3.4 SOL is in the deploy wallet at deploy time.
- [ ] {g-setup-sol} ~0.05 SOL to set up the platform and the Degen + Whale jackpot accounts (holder-fee account comes with the 48 h upgrade).
  mode: external
  check: Funding is the owner's.
  was: 8. Mainnet: money needed (when unblocked)|~0.05 SOL to set up the platform, Degen + Whale jackpot and holder-fee accounts.
  why: The platform and jackpots can't open without their on-chain accounts.
  done: ~0.05 SOL is set aside for the setup transactions.
- [ ] {g-house-sol} House wallet: 0.1 SOL keeper money at launch (settles, refunds, jackpot draws). Degen Bot sits out the first 48 h; before HOUSE_PAUSED_UNTIL ends, add ~5 SOL bankroll (biggest join 0.25 SOL: HOUSE_MAX_SOL in Vercel + HOUSE_MAX_LAMPORTS in config.ts). Raise both as fees come in.
  mode: external
  check: Funding is the owner's. Read-only mainnet balance check of the house wallet once it exists.
  was: 8. Mainnet: money needed (when unblocked)|House wallet (Degen Bot) bankroll: 10-20 SOL (it joins battles up to 1 SOL and pays jackpot draws).
  why: The keeper pays for settles and draws; without SOL, games stop.
  done: 0.1 SOL is in the house wallet at launch, bankroll added before Degen Bot returns.
- [ ] {g-ops-sol} Operational reserve: the 0.1 SOL keeper money covers hundreds of settles + ORAO fees (0.0005 SOL per jackpot draw); top up from fees.
  mode: external
  check: Funding is the owner's.
  why: A small reserve keeps settles and draws running from day one.
  done: The keeper reserve is funded and topped up from fees.
- [ ] {g-race-sol} Wager race pool (20 SOL per week) is NOT in the 4 SOL: the first race starts once the fee treasury can cover a week's pool. Site/FAQ wording updated with the mainnet text (g-text).
  mode: external
  check: Funding is the owner's.
  why: The race must only start when its prize pool is really there.
  done: The first race waits until the treasury can cover a week's pool.
- [ ] {g-contingency} Contingency: whatever comes in above 4 SOL goes to the 48 h upgrade (~2.6 SOL on hand, ~2.1 comes back) and the Degen Bot bankroll (~5 SOL).
  mode: external
  check: Funding is the owner's.
  why: Extra SOL has a plan, so the 48 h upgrade and bankroll don't stall.
  done: Anything above 4 SOL is earmarked for the upgrade and the bankroll.
- [ ] {g-rpc} Mainnet RPC: a free-tier key (e.g. Helius free) at launch, server-side only; paid plan (~$50/month) only once fees pay for it.
  mode: external
  check: Paid service: only after revenue and the owner's explicit approval ($0 budget until then).
  was: 8. Mainnet: money needed (when unblocked)|Paid mainnet RPC (Helius, ~$50/month).
  why: Mainnet needs a reliable RPC, kept server-side so the key can't leak.
  done: A mainnet RPC key is set up server-side only.
- [ ] {g-funded} Mainnet fund reached (4 SOL): claim creator rewards, post that the goal is hit.
  mode: verify
  check: GET /api/creator-rewards: unclaimed + wallet >= 4 SOL (the Mainnet fund goal).
  was: 6. First week|At 4 SOL: claim, then start the mainnet switch (sections 7-9). Post that the goal is hit.
  after: b-rewards
  milestone
  why: Reaching 4 SOL is what pays for the mainnet switch.
  done: 4 SOL of creator rewards is in, claimed, and the goal is announced.
- [ ] {g-deploy} Deploy the LEAN program to mainnet (same program ID, `--features lean`, no headroom).
  mode: external
  check: Mainnet deploy is never done by Claude without the owner's explicit approval in the session. Verify read-only: solana program show <program id> --url mainnet-beta.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Deploy the program to mainnet (same program ID) with ~100 KB headroom.
  who: both
  after: d-review, f-plan, f-keys, g-funded, g-deploy-sol
  why: This is the moment the real-money program goes live.
  done: The lean program is deployed on mainnet under the same program ID.
- [ ] {g-init} Initialize platform (real fee treasury), Degen + Whale jackpots (`init_jackpot` mode 0 and 1). Holder fee comes with the 48 h upgrade.
  mode: external
  check: Owner approves each init transaction. Verify read-only: the platform, jackpot and holder-fee PDAs exist on mainnet.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Initialize platform (real fee treasury), Degen + Whale jackpots, holder fee (REAL $WILD mint, 100K min, 2.5%). Usernames need it too: nobody can claim a name until it is enabled..
  who: both
  after: g-deploy, g-setup-sol
  why: Players can't play until the platform and jackpots exist on mainnet.
  done: Platform and both jackpots are initialized on mainnet with the real treasury.
- [ ] {g-vercel} Vercel: mainnet RPC + VITE_CLUSTER=mainnet; keeper devnet guards lifted; HOUSE_PAUSED_UNTIL = switch time + 48 h (Degen Bot sits out the first 48 hours on mainnet).
  mode: external
  check: Owner sets Vercel env. Verify: the live bundle uses the mainnet cluster.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Vercel: mainnet RPC + VITE_CLUSTER=mainnet; keeper devnet guards lifted.
  who: both
  after: g-init, g-rpc
  why: The site has to point at mainnet, with Degen Bot paused for 48 h.
  done: Vercel runs on mainnet RPC with the 48 h house pause set.
- [ ] {g-mainnet-at} #admin → Launch control, box 4: press "Mainnet is live now" right after the switch (the banner starts the 48 h countdown for usernames + holder fee).
  mode: external
  check: Verify: site_settings.mainnet_at is set.
  who: you
  after: g-vercel
  why: Pressing it starts the public 48 h countdown for usernames and the holder fee.
  done: The banner shows the 48 h countdown.
- [ ] {h-upgrade} 48 h after the switch: upgrade the mainnet program to the full build (usernames + holder admin) through Squads, both keys sign. ~2.6 SOL on hand (buffer ~2.1 comes back, ~0.43 more rent via `solana program extend`).
  mode: external
  check: Claude prepares the buffer + Squads proposal; the owner approves. Verify read-only: the program size on mainnet grew to the full build.
  who: both
  after: g-mainnet-at
  why: Usernames and holder admin arrive with the full build after 48 h.
  done: The mainnet program runs the full build, signed by both multisig keys.
- [ ] {h-holder-init} Initialize the holder fee config on mainnet (REAL $WILD mint, 100K min, 2.5%). Usernames need it too: nobody can claim a name until it is enabled..
  mode: external
  check: Owner approves the init transaction. Verify read-only: the holder-fee PDA exists on mainnet.
  who: both
  after: h-upgrade
  why: Holder perks and usernames don't work until this config exists.
  done: The holder config is live on mainnet with the real $WILD mint, 100K min and 2.5%.
- [ ] {h-launch} #admin → Launch control, box 4: "Launch usernames" and "Launch holder fee". The banner's NEXT line disappears when both are live.
  mode: external
  check: Verify: site_settings.usernames_live and holder_live are true.
  who: you
  after: h-upgrade, h-holder-init
  why: These switches turn the holder perks on for everyone.
  done: Usernames and the holder fee are both live on the site.
- [ ] {g-off} Off on mainnet: faucet, "Try it free" demo wallet, demo players (+ `select cron.unschedule('demo-players');`).
  mode: joint
  check: Claude prepares the code changes on a branch; the owner approves. Verify: faucet and demo endpoints refuse on mainnet, cron demo-players unscheduled.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Off on mainnet: faucet, "Try it free" demo wallet, demo players (+ `select cron.unschedule('demo-players');`).
  who: claude
  after: g-init
  why: Devnet-only toys (faucet, demo wallet, demo players) must not run on mainnet.
  done: Faucet, demo wallet and demo players are off on mainnet.
- [ ] {g-text} Site text: FAQ, Roadmap, banner, holder strip, welcome slides, How it works (all devnet wording).
  mode: claude
  check: Update devnet wording in FAQ, Roadmap, banner, holder strip, welcome slides and How it works, only when the switch is approved; until then FAIL with the list of places to change.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Site text: FAQ, Roadmap, banner, holder strip, welcome slides, How it works (all devnet wording).
  who: claude
  after: g-init
  why: Devnet wording on a mainnet site confuses players about real money.
  done: All site text describes mainnet, not devnet.
- [ ] {g-test} Small real test: 0.05 SOL coinflip vs Degen Bot, one Degen + one Whale round, fee lands in the treasury.
  mode: external
  check: Real-money test is the owner's. Verify from mainnet chain data: one settled coinflip, one Degen and one Whale round, fee in the treasury.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Small real test: 0.05 SOL coinflip vs Degen Bot, one Degen + one Whale round, fee lands in the treasury.
  who: both
  after: g-vercel, g-off, g-house-sol
  why: A small real-money test catches problems before players hit them.
  done: A 0.05 SOL coinflip and one Degen + Whale round pay out and the fee reaches the treasury.
- [ ] {g-race} Start the wager race: set firstRace in app/src/config.ts (Claude does it), 20 SOL weekly pool.
  mode: claude
  check: Set firstRace in app/src/config.ts only after g-test passes and the owner approves. Verify the race card shows dates.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Start the wager race: set firstRace in app/src/config.ts (Claude does it), 20 SOL weekly pool.
  who: claude
  after: g-test, g-race-sol
  why: The weekly race is a big holder perk, but only with a funded pool.
  done: firstRace is set and the 20 SOL weekly pool is running.
- [ ] {g-announce} Announce mainnet on Discord + X.
  mode: external
  check: Sensitive announcement: owner approves. PASS only with a published post as evidence.
  was: 9. Mainnet: switch (Claude prepares, you approve each step)|Announce on Discord + X.
  after: g-test
  milestone
  why: Mainnet is the big moment; it's when the community starts playing for real.
  done: Mainnet is announced on Discord and X.
