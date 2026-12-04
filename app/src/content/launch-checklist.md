# Launch checklist

## 1. Done
- [x] Vercel env SUPABASE_SERVICE_ROLE_KEY set (powers the Apply buttons on this page).
- [x] Supabase functions `chat` + `history-sync` deployed for the new domain.
- [x] Domain degenwild.app live (www + apex redirect, degenwild.vercel.app redirects too) and applied under "Domain".
- [x] Discord links switched to degenwild.app (#welcome, #announcements, #official-links, #wild-info).
- [x] GitHub repo private (2 Dec).
- [x] House wallet sweep removed (2 Dec): nothing moves SOL out of the house automatically any more.

## 2. Today (Wed 2 Dec)
- [ ] Showcase video: Claude re-records it once the demo players are on (busy lobby), cuts it to your Pixabay track, then post it (brand/launch/launch-posts.md, D2 + X2).
- [ ] X: Edit profile → Website = degenwild.app; bio + banner set.
- [ ] Decide the launch time (placeholder Thu 3 Dec 20:00 UTC) and tell Claude.
- [ ] Decide the first race prize pool (fixed SOL amount) and tell Claude, so the race card shows it.
- [ ] Creator wallet funded: dev buy (~0.13 SOL) + pump.fun creation fee + a little for fees.
- [ ] Optional: Vercel → delete the unused env vars CRON_SECRET, SWEEP_TO, SWEEP_RESERVE_SOL.

## 3. Launch day, before the coin (Thu 3 Dec)
- [ ] Midday: switch the demo players back ON (#admin → Demo players).
- [ ] Afternoon: post the showcase video (Discord #announcements + X).
- [ ] Open the site once more: lobby, a coinflip vs Degen Bot, a jackpot round, chat sign-in.
- [ ] Phantom "domain is new" warning: if still shown, send brand/launch/phantom-review-request.md as a GitHub issue on phantom/blocklist.

## 4. Launch minute
- [ ] Create $WILD on pump.fun from the creator wallet, with your dev buy.
- [ ] Copy the contract address → paste it here under "Coin" with the creator wallet → Apply. Banner turns LIVE + Buy, $WILD leaderboard + rewards tracker switch on.
- [ ] Send Claude the contract address + exact go-live time: Claude sets the race start and checks the tracker.
- [ ] Discord: contract address in #official-links FIRST, then the launch post in #announcements.
- [ ] X: launch post + thread, pin it.

## 5. First hour after launch
- [ ] Check the site: banner Buy link opens the right coin; #leaderboard shows holders within a minute.
- [ ] Discord: edit #wild-info, add the FAQ entries, hype message in #arena.
- [ ] Pin the official contract address everywhere; warn about fake addresses and DMs.
- [ ] Reply to every early post and buyer on X for the first hours.

## 6. First week
- [ ] Do NOT claim creator rewards until they reach 6 SOL: the public "Mainnet fund" bar on the site counts only unclaimed rewards, so claiming would reset it.
- [ ] At 6 SOL: claim, then start the mainnet switch (sections 7-9). Post that the goal is hit.
- [ ] Daily: one clip or win of the day on X, leaderboard shout-out in Discord.


## 7. Mainnet: blocked until legal is clear
- [ ] Legal: real-money games of chance need a licence where you and your players are (Switzerland: BGS Art. 130). Get written advice from a lawyer, or run through a licensed operator, BEFORE anything below.
- [ ] Security review of every money path + all program tests passing.
- [ ] Upgrade key in a safe wallet or a Squads multisig.

## 8. Mainnet: money needed (when unblocked)
- [ ] ~6.2 SOL in the deploy wallet at deploy time: ~3.1 SOL stays in the program account, ~3 SOL upload buffer comes back right after.
- [ ] ~0.05 SOL to set up the platform, Degen + Whale jackpot and holder-fee accounts.
- [ ] House wallet (Degen Bot) bankroll: 10-20 SOL (it joins battles up to 1 SOL and pays jackpot draws).
- [ ] Paid mainnet RPC (Helius, ~$50/month).

## 9. Mainnet: switch (Claude prepares, you approve each step)
- [ ] Deploy the program to mainnet (same program ID) with ~100 KB headroom.
- [ ] Initialize platform (real fee treasury), Degen + Whale jackpots, holder fee (REAL $WILD mint, 1M min, 2.5%).
- [ ] Vercel: mainnet RPC + VITE_CLUSTER=mainnet; keeper devnet guards lifted.
- [ ] Off on mainnet: faucet, "Try it free" demo wallet, demo players (+ `select cron.unschedule('demo-players');`).
- [ ] Site text: FAQ, Roadmap, banner, holder strip, welcome slides, How it works (all devnet wording).
- [ ] Small real test: 0.05 SOL coinflip vs Degen Bot, one Degen + one Whale round, fee lands in the treasury.
- [ ] Start the wager race: set firstRace in app/src/config.ts (Claude does it), 20 SOL weekly pool.
- [ ] Announce on Discord + X.
