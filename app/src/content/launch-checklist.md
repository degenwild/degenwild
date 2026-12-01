# Launch checklist

## 1. Now (before domain day)
- [x] Vercel → Settings → Environment Variables: add **SUPABASE_SERVICE_ROLE_KEY** (Supabase → Project Settings → API → service_role) and redeploy. This powers the Apply buttons on this page.
- [x] Vercel: add **CRON_SECRET** (any long random text) and redeploy. This switches on the 72 h treasury sweep (all above 20 SOL → treasury 6ADg…EtZ15).
- [x] Deploy the two updated Supabase functions (`chat`, `history-sync`): done by Claude on 28 Nov. Chat + history accept the new domain, and history records Whale entries.
- [ ] Phantom "domain is new" warning (devnet mode): should clear by itself by ~7 Dec. If not, send the request (brand/launch/phantom-review-request.md) as a GitHub issue on phantom/blocklist.
- [ ] First race starts when the coin goes live (placeholder: Wed 2 Dec 20:00 UTC). Send Claude the contract address and Claude sets the exact start time.

## 2. Domain day (domain: degenwild.app)
- [x] Buy the domain.
- [x] Vercel → Project → Settings → Domains → add the domain and www; set the DNS records Vercel shows at your registrar; wait for "Valid configuration".
- [ ] Open the site on the new domain: page loads, chat sign-in works, Previous strip + Recent games load. (Claude checked: HTTPS + redirect to www work, chat + history accept the domain; sign-in still to try.)
- [x] On this page: type the domain under "Domain" → Apply (FAQ and the copy-ready posts use it; chat + history allow it).
- [x] Optional: Vercel → Domains → set degenwild.vercel.app to redirect to the new domain (old links keep working). Claude checked 1 Dec: it redirects to www.degenwild.app.
- [ ] X: Edit profile → Website = the new domain.
- [x] Discord: edit #official-links (site link) and any pinned post with the old link: done by Claude on 28 Nov (#welcome, #announcements, #official-links, #wild-info now link degenwild.app).
- [ ] Phantom: new domains show "not reviewed yet" for a few days; add the new domain to the Phantom request if it's still open.
- [x] Tell Claude the domain (degenwild.app: Discord, X drafts, Phantom request, NOTES all switched), so the links in the repo docs, launch drafts and NOTES get updated.

## 3. Launch day (Wed 2 Dec ~20:00 UTC)
- [ ] Midday: switch the demo players back ON (they are off since 1 Dec).
- [ ] Decide the race prize pool (fixed SOL amount) before the race starts; tell Claude so the race card shows it.
- [ ] Right before launch: make the GitHub repo private (Claude can do it with `gh repo edit`).
- [ ] Earlier that day: post the teaser (Discord #announcements + X).
- [ ] Create $WILD on pump.fun from the creator wallet; your dev buy (~0.13 SOL ≈ 4.6M $WILD at the start of the curve).
- [ ] Copy the contract address → paste it here under "Coin" with the creator wallet → Apply. The banner turns LIVE + Buy, the $WILD leaderboard and the rewards tracker switch on.
- [ ] Check the site: banner Buy link opens the right coin; #leaderboard shows holders within a minute.
- [ ] Discord: contract address in #official-links FIRST, then the launch post in #announcements (copy below), edit #wild-info, add the FAQ entries, hype message in #arena.
- [ ] X: launch post + thread, pin it, post the teaser video.
- [ ] Pin the official contract address everywhere; warn about fake addresses.
- [ ] Claim creator rewards on pump.fun now and then (they land in the creator wallet; the tracker shows what's unclaimed).

## 4. Mainnet: money needed
- [ ] ~6 SOL in the deploy wallet at deploy time: ~3.05 SOL stays in the program account for good, ~3 SOL temporary upload buffer comes back right after.
- [ ] ~0.05 SOL for setting up the platform, Degen + Whale jackpot and holder-fee accounts.
- [ ] Degen Bot bankroll in the house wallet (the sweep keeps 20 SOL there) + a little for jackpot draws and payouts.
- [ ] A paid mainnet RPC plan (Helius or similar).

## 5. Mainnet: program and security (with Claude)
- [ ] Final review of every money path + all program tests passing.
- [ ] Decide who holds the upgrade key (a safe offline wallet, or a multisig such as Squads).
- [ ] Deploy the program to mainnet (same program ID) with ~100 KB headroom for updates.
- [ ] Initialize the platform (fee treasury wallet), the Degen jackpot and the Whale jackpot.
- [ ] Holder fee: set it up with the REAL $WILD mint, minimum 1,000,000 $WILD, fee 2.5%, enabled.

## 6. Mainnet: servers (Claude)
- [ ] Vercel env: mainnet RPC URLs; build with VITE_CLUSTER=mainnet.
- [ ] Remove the devnet-only guards in the keepers (jackpot, settle, house, RPC proxy).
- [ ] Switch off the free-SOL faucet, the demo wallet and the demo players (`/api/demo`, FAQ entry, and remove the Supabase `demo-players` cron job) on mainnet.
- [ ] Fee treasury: on devnet it is the house wallet (since 1 Dec); on mainnet set it to the real treasury wallet.
- [ ] Start a fresh mainnet history copy in Supabase.

## 7. Mainnet: site text (Claude)
- [ ] FAQ: "Is this real money?", every devnet mention, demo wallet, holder fee + wager race now active.
- [ ] Roadmap: Mainnet launch → LIVE; "Coinflip / Jackpot on devnet" → mainnet.
- [ ] Banner: remove "ARENA: DEVNET · Free play money".
- [ ] Holder strip: remove "Starts on mainnet"; race card: payouts active + the prize pool amount.
- [ ] Welcome slides and How it works: devnet wording.

## 8. Mainnet: go live
- [ ] Small real test: 0.05 SOL coinflip vs Degen Bot, one Degen + one Whale jackpot round, fee arrives in the treasury, sweep dry run (`/api/sweep?dry=1`).
- [ ] Announce on Discord + X.
- [ ] Real-money games of chance can need a licence where your players live: check with a lawyer before mainnet.
