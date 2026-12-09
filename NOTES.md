# DegenWild: handoff notes

Last updated 2026-12-01. Read this first in a new session.

## Open items (2026-12-01 evening, pick up here)
**Jackpot page:** the ape mascot (SVG rig, painted scene, art-sheet layers, 3D attempt) was REMOVED on 2 Dec at the owner's request. The jackpot page is back to its pre-ape state (as of commit 4de6f84): plain wheel, its own pointer, the panels. Don't bring the ape back unless asked.
Domain degenwild.app LIVE. $WILD launch on pump.fun LAUNCHED **Wed 9 Dec ~20:28 CET (19:28 UTC)**, CA `3n3TL9qLnZgjTGwppzUjFLF4AT3jDBm57gngyoihpump`, creator 72JL…yYNs, GO run by Claude (planned 20:45 CET, owner moved it to 20:30; first create tx failed: dev buy too big for 0.331 SOL; Mon 7 Dec 20:00 CET did not happen; on 6 Dec it moved from Sun 6 Dec 21:00 CET after the pump.fun/Axiom weekday volume check; before that 20:00 CET, before that 18:00 CET, before that Fri 4 Dec ~20:00 UTC, Thu 3 Dec). Mainnet switch may follow within the first hour (as soon as the 4 SOL fund is in). Legal is settled (owner, 4 Dec); mainnet goes live once the Mainnet fund goal is hit. Posts: brand/launch/launch-posts.md.
Full launch steps: #admin → Launch & $WILD → Checklist (app/src/content/launch-checklist.md).
0. History sync: CAUGHT UP 21:49 UTC 1 Dec (2,888 tx, gap closed) via history-sync v8 + private RPC proxy, pg_cron every
   30 s. If it ever lags: net._http_response ("busy" = another run holds the lock; LOCK_S 140).
1. Demo players are OFF (owner, 1 Dec). Owner turns them ON midday 2 Dec before launch. Fee treasury now = HOUSE wallet
   (owner signed update_treasury 1 Dec), so demo fees no longer drain the house. Float ~9.15 SOL stays in the 30 demo wallets.
2. Owner topped up the house manually from admin/vault (1 Dec). The 3-day house -> vault sweep was REMOVED on 2 Dec
   (owner's request): nothing moves SOL out of the house wallet automatically any more.
3. Coin live: #admin → Coin (contract address + creator wallet) → Apply. Owner sends Claude the CA + go-live time: set
   nothing in config.ts (the wager race starts at the mainnet switch, firstRace=null), rebuild only if copy changes. Verify the creator-rewards
   tracker against the real coin. $WILD holder fee (2.5% for 1M $WILD) needs the real mint in #admin, switch on at mainnet.
4. At mainnet: demo players OFF + `select cron.unschedule('demo-players');`, fee treasury -> real treasury (program init),
   faucet/demo wallet off, mainnet RPC (Helius paid plan, owner OK with ~$50/mo), house funded with real SOL.
5. Race prize pool still TBA (fixed SOL amount, owner decides). Race pays top 25 (20/12/10, 4% ×7, 2% ×15).
6. Repo made PRIVATE on 2 Dec (owner's request). It was public for the Solana faucet's GitHub sign-in; make it public
   again if devnet SOL from faucet.solana.com is needed. Commits must use the
   GitHub no-reply email (repo-local git config) or Vercel blocks deploys. Git remote still old URL (works via redirect).
6b. Phantom: in mainnet mode it blocks our devnet tx (expected); in devnet mode "domain is new" should clear by ~7 Dec,
   else send the review form (answers drafted in chat; brand/launch/phantom-review-request.md).
7. Owner preferences: commit + push to master when done; plain win cards; amounts BEFORE fees; sounds on by default;
   no fear wording (no upgrade-key / "memecoin, not an investment" lines); $WILD is never a betting currency
   (rewards + future $WILD-only modes); keep the Degen jackpot wheel exactly as it is (shine is Whale-only).

## What it is
PvP coinflip on Solana. Anchor program (escrow, ORAO VRF randomness, 3.5% fee) + React/Vite site.
Brand is written **DegenWild** (one word), **DEGENWILD** in all-caps spots.

## Where things live
- `programs/degenwild/`: Anchor program. Instructions: create/join/cancel/settle/refund battle,
  platform config + update treasury, usernames (create/change/delete profile, admin remove).
  Settle and refund close the battle account (rent back to creator) and emit `BattleSettled` / `BattleRefunded`.
- `app/`: website. `src/chain.ts` is the hub for all transactions and reads (used by site, bot and scripts).
  `src/generated/` is the Codama client (`npm run codegen` after `anchor build`).
  `src/content/roadmap.md`: Roadmap page text (still has TODO placeholders the owner must write).
- `app/scripts/`: `settle-bot.mts` (`npm run bot`), `cli-player.mts`, local-fork tools (`e2e-local.ts`, `seed-local.ts`, `fulfill-local.mts`, `join-local.mts`).
- `app/README.md`: how to run, build and test.

## Deployed (devnet only)
- Program `6Gv48CrXyPgqNtJsPgAW95ynm6CvbvjkB5x2p3ru2dYV` on **devnet**. Upgrade authority (since 5 Dec 2026): Squads v4 vault `Ht9m7DSjPYhJ7DaMaYpiVyNbtWDYxUYRUF3pV2Tdr8xi` of 2-of-2 multisig `4qWagAapqX3SPzrvRxtQkpFXQyaQcKeEkSUfZiu1Ga7e` (members: Phantom `4VUJ…` + CLI `6CsG…`; no time lock, no config authority). Upgrades now go through a Squads proposal (write a buffer with the CLI, set its authority to the vault, propose + approve with both keys, execute). `solana program deploy` from the CLI alone no longer works.
- Platform admin + fee treasury: Phantom `4VUJ…fx7b` (username "degen"). Platform config initialized on devnet.
- Site: **https://degenwild.app** (bought 2026-11-30; apex 308 → www.degenwild.app; also degenwild.vercel.app). Vercel, auto-deploys every push to `master`, root `app`.
  Also a copy on GitHub Pages (`gh-pages` branch, ddd00001.github.io/degenwild), built with `npm run build:pages`.
- Public builds use the **public devnet RPC, no API key**. Never bundle the Helius key into a public build.
- GitHub: `degenwild/degenwild` (account renamed from ddd00001 on 2026-11-27). `master` == `orao-vrf-integration` at the time of writing.

## Local setup
- `app/.env.local` (git-ignored) holds `VITE_RPC_URL` = Helius devnet URL with the owner's key. The bot reads it too.
- Local dev site: `npm run dev` (port 5174 was used). Bot: `npm run bot` (POLL_MS default 3000; 4000 was used).
  The bot only runs while the owner's PC is on.
- Tests: `cargo build-sbf --arch v2 && cargo test` (or `anchor test`, same script; 65 program tests on 2026-12-05). Plain `cargo test` alone loads the last compiled .so: a stale one makes every LiteSVM test fail with InvalidAccountData. Devnet deploys use the standard build (`anchor build`).
- Devnet SOL: the RPC faucet is closed; use faucet.solana.com with GitHub sign-in (worked), or Jumpbit.

## Decisions
- Vercel Hobby = max 12 serverless functions, and `app/api/` already has 12. A 13th file there makes EVERY deploy fail
  (6 Dec: the outreach endpoint did). New endpoints go behind an existing one, e.g. `api/marketing?task=...`.
- **Stay on devnet / play money.** No mainnet until there is a security audit and legal advice.
  Owner is in Switzerland: online casino games need a Swiss concession (BGS Art. 130 makes unlicensed operation an offence).
- Declined: launching a memecoin to fund a short mainnet run and then going offline (looks like a rug pull).
- Mainnet budget (5 Dec, mainnet rent): opt-level "z" in Cargo.toml. Whale merged into the Degen jackpot instructions
  (LIVE on devnet since 5 Dec via Squads proposal #2; site merged same minute): init/enter/leave/draw/settle/refund_jackpot take `mode`
  as the LAST arg (0 Degen, 1 Whale); PDA seeds per mode unchanged; Whale events kept. Old Whale enter/leave discriminators
  live in app/src/legacyIx.ts for history/replay. `--features lean` leaves out usernames + holder admin.
  Sizes: full 415,832 B (rent 2.11), lean 331,736 B (rent 1.69). Mainnet at once ~3.54 SOL (1.69 + 1.69 buffer + 0.17),
  public Mainnet fund goal 4 SOL. 48 h later: Squads upgrade to the full build (~2.1 buffer back + ~0.43 rent),
  init holder config, then #admin -> Launch control box 4 (site_settings.usernames_live / holder_live, mainnet_at; migration 0014).
  Tests: 67 pass (full); jackpot/battle tests pass on lean. z compute +30-70% (max ~41k CU).
  DEPLOY BUILDS MUST BE `cargo build-sbf --arch v3` (devnet refuses v0 deploys; the old program was v3 too).
  LiteSVM 0.10 can't load v3, so tests run on `--arch v2` of the same source. v3 full = 381,792 B (re-measure lean v3
  before mainnet; check mainnet accepts v3). Devnet smoke test after the upgrade: Degen + Whale enter/leave, full Degen
  round (draw, ORAO, settle 0.0965 of 0.1) all OK. Squads #1 = dead v0 buffer C1bu… (approved, can never execute).
  Upgrade flow: write-buffer (CLI) -> set-buffer-authority to vault -> scratchpad-style propose script (vault tx +
  proposal + CLI approve) -> owner approves in #admin -> Launch "Program upgrades" card -> CLI executes.
- Security fixes (5 Dec, LIVE on devnet via Squads #4; program extended +10,240 B first, v3 = 382,648 B):
  draw_jackpot takes a `nonce` (u64, after `mode`) that goes into the ORAO seed: a predictable seed let anyone pre-create
  the ORAO request and freeze the round. Clients pick a random nonce (chain.ts randomDrawNonce); a front-run nonce just
  fails and the keeper retries next tick. verify.ts reads the nonce from the draw tx (jackpotReplay.ts); rounds drawn
  before the upgrade (<= 600) have none and use the old seed. Coinflip settle/refund take creator/opponent as
  UncheckedAccount (address-checked) so a reassigned wallet can't block payout. JACKPOT_MAX_PLAYERS 30 -> 24 (refund
  tx: 27 players = 1222 B fits, 28 does not). Tests: 79 pass; tests/test_jackpot_draw.rs CPIs into
  tests/fixtures/orao_vrf_v2.so, a v2 build of the orao-solana-vrf 0.8.1 crate (real devnet ORAO is v3, LiteSVM can't load it).
- Coinflip join nonce (5 Dec, LIVE via Squads #5): join_battle(amount, nonce); seed = coinflip-v1 + battle + id +
  opponent + nonce (same front-run issue: a known seed let anyone lock e.g. Degen Bot out of a battle). buildJoin picks
  a random nonce; verify.ts reads it from the join tx (amount u64 + nonce u64 after the discriminator), older games use
  the old seed. Tests: 83 pass (tests/test_join_battle.rs). Verify retries RPC reads on 429 (src/rpcRetry.ts).
- Emergency pause (5 Dec, LIVE via Squads #6; program extended to 403,376 B first): `set_paused(bool)`, platform admin
  only, PDA [b"pause"] (PauseState { paused, bump }), created on first use; missing = running. create_battle,
  join_battle and enter_jackpot take a `pause_state` account (seeds-checked) and refuse with PlatformPaused (6030);
  cancel/settle/refund/leave/draw don't read it. Site: usePaused() polls every 30 s -> components/Maintenance.tsx
  (full page, #admin never covered, "Manage my open games" continues with a bottom strip); #admin -> Launch ->
  Emergency pause card (PauseAdmin.tsx). In the lean build too (lean 319,560 B, full 399,088 B). Tests: 86 pass.
- Leaderboard / points for a devnet "play-money season", stats panel, waitlist.
- $WILD holder leaderboard: built (`app/api/holders.ts`, `src/components/LeaderboardPage.tsx`). Set `WILD_MINT` in `src/config.ts` once the coin exists.
- Admin pause switch, lower max stake for any future mainnet, multisig for keys.
- Hosting the bot on a server; admin page to remove usernames; restricted Helius key per domain.
- (done) "The first 100% on-chain" claim replaced with "provably fair".

## Demo mode (live on master since 2026-11-15)
- "Try it free" in the Connect wallet dialog: in-browser demo wallet (`src/burner.ts`, key in localStorage, devnet only).
- House wallet `CMSs…7sqo` (`~/.config/solana/degenwild-faucet.json`, devnet only) is both the faucet and the house
  opponent, shown on the site as "Degen Bot" (`HOUSE_WALLET` in `src/config.ts`). Vercel env `FAUCET_SECRET_KEY`
  holds its key (set for Production + Preview). Top it up from the CLI wallet.
- Faucet `app/api/faucet.ts`: sends FAUCET_DRIP_SOL (default 0.4) to near-empty wallets, or what it can spare (min 0.2).
- Faucet drain (5 Dec 22:04-22:10 UTC): 36 fresh wallets, same-second bursts, 14.4 devnet SOL swept to `Eurisa8z…`. The
  per-instance in-memory limits don't survive a burst. Now: house reserve 20 SOL, and a shared locked claim check
  `public.faucet_claim` (migration 0016_faucet_limits.sql: IP 1/10 min + 3/day, wallet 1/day, 20/h, 120/day). The
  faucet falls back to the old limits until 0016 is applied. GO playbook for the coin: brand/launch/GO.md.
  1 per IP per 10 min, 60/h per instance.
- House `app/server/house.ts` (bundled to `app/api/house.js` by `npm run build:api`, commit both): "Play house" button on your own open battle; the house joins and settles right away (no PC needed).
- RPC: the deployed site calls `app/api/rpc.ts`, which forwards to Vercel env `FAUCET_RPC_URL` (Helius devnet URL; also used by faucet + house). Websockets use public devnet.
- Bot: `npm run bot` also auto-joins open battles <= 5 SOL after 10 s as the house (HOUSE=0 to disable).

## Security notes (2026-11-15)
- Local `npm run build` refuses to run while `.env.local` has a keyed `VITE_RPC_URL` (use `VITE_RPC_URL= npm run build`).
- `/api/rpc` allows only the site's methods and only scans the DegenWild program. `/api/holders` serves only the $WILD mint
  (set `WILD_MINT` in BOTH `app/api/holders.ts` and `app/src/config.ts`).
- Faucet keeps a 3 SOL reserve for Degen Bot; house plays battles up to 0.5 SOL (HOUSE_MAX_SOL, default 0.5; demo.ts HOUSE_JOIN_MAX). HOUSE_PAUSED_UNTIL (ISO, Vercel env) keeps Degen Bot out of every join until then: set it to mainnet switch + 48 h; unset on devnet.
- `app/vercel.json` sets anti-framing and basic security headers.

## Coinflip settle keeper (2026-11-25)
- `app/server/settle.ts` -> `app/api/settle.js` (bundled by `npm run build:api`, commit both). POST /api/settle settles every
  RandomnessPending battle whose ORAO result is in (refunds timed-out ones), max 4 tx per call, house wallet pays fees.
- The lobby pokes it (every 6 s at most) when it sees a decided-but-unpaid flip. Before this, a flip only settled when the
  winner's page was open, the winner clicked Claim, or settle-bot ran: a loser saw nothing in Previous/Recent games.

## Trailer + launch drafts (2026-11-26)
- `app/scripts/trailer/`: records the trailer from the LIVE site (Playwright, CDP screencast 1080p) and cuts it with ffmpeg
  (synth soundtrack, no licensed music). Own package.json so Vercel never installs Playwright/ffmpeg:
  `cd app/scripts/trailer && npm i && npx playwright install chromium && npm run trailer` -> out/degenwild-trailer.mp4 (+ -discord.mp4 <10 MB).
  v2 (owner: max 25 s, no slow zooms): record.mjs shoots tight timestamped takes, edit.mjs cuts them to a 150 bpm grid (EDL at the top)
  with punch/shake/flash/glitch FX, 2-4x speed-ups and a synthesized trap beat. ~23 s.
  v3 (owner: v2 too jumpy; ONLY coinflip + jackpot): record-v3.mjs + kit-v3.js + warp.js (slows page clocks 4-12x while
  recording so flip/spin get real frame rate), edit-v3.mjs + music.mjs (125 bpm synth, 3 hits). 22 s. 
  v4 teaser (current, `npm run trailer`): record-v4/edit-v4/music-v4. Website lobby -> fake Join (DOM only, no tx) -> real replay
  of a game by the same creator -> jackpot page + replay (NEW badge) -> COMING SOON, no URL. 23.4 s, 128 bpm synth.
  Own track: MUSIC=track.wav MUSIC_DROP=<s> MUSIC_BPM=<bpm> npm run edit. Output brand/launch/degenwild-teaser-v4*.mp4.
  WSL has no Chromium libs: libnss3/libnspr4/libasound2 were unpacked (no sudo) to ~/.cache/ms-playwright/libs (`apt-get download` + `dpkg-deb -x`).
  `kit.js` = in-page slam title cards, fake cursor, snap camera (CSS transform on <html> and pinned open dialogs).
- `brand/launch/` (not in git): discord-announcements.md, twitter-drafts.md, degenwild-trailer.mp4 and -discord.mp4.
  X account @DegenWild was empty on 2026-11-26 (no bio, no posts). Nothing has been posted anywhere.

## Share on X with the card (2026-11-30)
"Post on X" (components/WinCard.tsx) opens X with "won X SOL on a coinflip battle at https://<site>/w/<payout tx>".
`/w/:tx` -> `/api/win` (vercel.json rewrite, server/win.ts): HTML with og:/twitter: summary_large_image tags, then redirects
people to the home page. The image is `/api/card?tx=` (server/card.ts): satori + @resvg/resvg-js (external in build:api),
1200x630, drawn from the payout transaction on-chain (server/winData.ts parses the settle event; jackpot chance from the
round's entries; username via fetchAllUsernames), fonts fetched as TTF from Google Fonts, cached immutable. Without a known
payout tx the old flow stays (copy card to clipboard + intent). @vercel/og did not work in our ESM functions (needs require/__dirname).

## History sync + money audit (2026-12-01)
history-sync (Supabase function) used to run only when visitors' pages poked it; after a quiet night it could never catch
up (it re-read the whole backlog every run). Now: a backlog is filled backwards in 25-tx chunks (chain_sync.gap_before /
gap_until, progress saved) and pg_cron job `history-sync` calls it every 30 s (migration 0009).
Overnight 30 Nov -> 1 Dec the demo bots played ~1,000 games (~300 SOL pots); +10.56 SOL fees went to the admin Phantom
(treasury not switched to house). The 3-day sweep (days 1,4,7.. 00:00 UTC, needs CRON_SECRET) moved 18.51 SOL house ->
vault 6ADg on 1 Dec (sweep since removed, 2 Dec). The sweep could't refill the house (vault key
is not on a server). Demo players switched OFF by the owner on 1 Dec; their float (~9.15 SOL) is still in the 30 wallets.

## Demo players (devnet, 2026-11-30)
`server/demo.ts` -> `/api/demo`: 30 automated wallets (keys = sha256("degenwild-demo-v1:i:" + house key bytes), no extra env).
Real players' open battles get joined after 20-60 s (demo wallet up to 0.28 SOL, else Degen Bot up to 0.5 SOL).
Keeps 2-4 open demo coinflips (max 4; joined after 90-150 s, new ones spaced 20-100 s, sides 50/50) and a Degen
jackpot round always running; bets 0.05-0.25 SOL (70% round amounts, else any 0.01 step).
Every call: books first (each wallet holds 0.3 SOL: anything above goes back to the house right away, losers topped up,
batched; house keeps 6 SOL), runs the jackpot/settle keepers when due, then <= 1 jackpot + 1 coinflip action.
Open pages POST every 15 s (App.tsx `DEMO_POKE`, deployed site only) and get `active` back = demo wallets that played in
the last 20 min (public.demo_activity, stamped each pass via the service role key; falls back to "in a game now"),
added to the chat "online" pill (admin breakdown stays real visitors only). So: activity only while someone has the site open.
Switch: #admin "Demo players" card (site_settings.demo_players, admin-signed, live within 30 s); the card also lists all 30
wallets with balance, games, wins, wagered, won, net (GET /api/demo + full history). Refuses on a mainnet RPC.
The 3.5% fee is charged on-chain like any game (no exemption without a program change); it lands in the treasury.
Runs 24/7: Supabase pg_cron job `demo-players` POSTs https://www.degenwild.app/api/demo every 20 s (migration 0007), on
top of the visitors' pokes. Pacing follows `intensity()` (UTC time-of-day curve + slow drift, 0.2-1): 1-4 open flips,
jackpot breaks 20-90 s / level, round sizes 2-10 scaled by level; Degen Bot joins ~1/3 of demo flips.
Fees: #admin Demo players card has "Send fees to house wallet" (update_treasury, admin Phantom signs) so devnet fees flow
back to the house; switch back before/at mainnet (mainnet program init sets its own treasury anyway).
Watch the private RPC (Helius) credit use: ~4k demo passes/day, each ~10-20 RPC calls.
At launch: #admin switch OFF, then `select cron.unschedule('demo-players');` in Supabase.
One-off pg_cron job `demo-on-launch` (added 5 Dec) sets site_settings.demo_players = true at Sun 6 Dec 18:00 UTC (1 h before the coin), then unschedules itself.
Disclosed in the FAQ ("Are all players on devnet real?"). MUST stay off / be removed for mainnet. Local test: `scripts/demo-check.mts`.
Visitor "Try it free" wallets: if unused for 24 h, their SOL goes back to the house on the next visit (burner.ts demoIdle).

## Verify fairness / provably fair (2026-11-28)
Button in the coinflip result + jackpot replay (`components/VerifyFairness.tsx`, logic in `src/verify.ts`), runs in the
browser on on-chain data only (works with a private repo). Checks: seed re-derived from the game (join_battle /
jackpot_seed) → ORAO randomness PDA fulfilled for that seed → every ORAO `Response` event in the account's history is an
ed25519 signature of the seed by an authority listed in ORAO's network config, ≥ 2/3 quorum → XOR of answers == stored
randomness → winner re-computed (coinflip: byte0&1 vs creator side read from the create_battle tx; jackpot: u128 LE
of bytes 0..16 mod pot) == paid winner. `npx tsx scripts/verify-check.mts` (RPC=… N=3) runs it on recent devnet games:
coinflip, Degen and Whale all PASS; tampered winner/ticket FAIL. Same change fixed jackpotReplay.ts ignoring Whale
enter/leave instructions (Whale replays showed an empty wheel). UI not yet clicked through in a browser.

## Whale Mode jackpot (2026-11-27, LIVE on devnet)
- Second, separate jackpot: 2.5-50 SOL per player per round (Degen Mode = the original 0.05-10 SOL pot, unchanged).
  Program: WHALE_JACKPOT_STATE_SEED / WHALE_JACKPOT_ROUND_SEED, instructions init/enter/leave/draw/settle/refund_whale_jackpot,
  events WhaleJackpotSettled/Refunded. Handler bodies are shared macros in instructions/jackpot.rs (Degen code path unchanged).
  Tests: tests/test_whale_jackpot.rs (65/65 total pass).
- Devnet upgrade 2026-11-27 slot 526728767: program account extended +60,000 to 514,792 bytes (3 devnet SOL moved house ->
  CLI wallet, owner's OK). On-chain bytes == target/deploy/degenwild.so (`anchor build`). Whale state initialized; live round 1
  (2.5 + 3 SOL) settled: 5.3075 SOL payout (3.5% fee).
- Site: Degen/Whale switch on #jackpot (`dw-jp-mode`), page remounts per mode; JACKPOT_LIMITS in JackpotPage.tsx; Whale wheel
  gets the shine (WheelBezel/WheelHub/WheelShading `shine`), Degen wheel untouched. Shared Recent jackpots list (WHALE tag).
  chain.ts builders take `mode`; keeper (server/jackpot.ts) steps both pots; history parses Whale events + enter/leave ixs.
  e2e: `MODE=whale npx tsx scripts/jackpot-e2e.mts [init]`.
- TODO (owner): redeploy Supabase `history-sync` (code updated in repo to also store Whale enter/leave ixs; deploy was
  blocked here): `supabase functions deploy history-sync --no-verify-jwt --project-ref qotqwwthqdkarnvymxfy`.
  Until then the server history copy misses Whale entries (stakes/chances), results still show.

## Launch control on #admin (2026-11-27)
- `components/LaunchControl.tsx` (+ `content/launch-checklist.md`, ticks in localStorage `dw-admin-checklist`):
  1) Domain, 2) Coin (contract address + creator wallet), 3) creator-rewards tracker vs ~6 SOL on hand for the mainnet
  deploy (~2.55 SOL spent/locked with the z build, see Decisions; upload buffer comes back).
  Copy-ready Discord/X posts fill in domain + CA.
- Live settings: Supabase table `public.site_settings` (migration 0004, single row, public read, no public write).
  Written only by Vercel `api/site-settings.ts` after an ed25519 check of a message signed by PLATFORM_ADMIN (5 min window).
  Needs Vercel env SUPABASE_SERVICE_ROLE_KEY. Site reads it via `src/siteSettings.ts` (banner Buy link, leaderboard mint,
  FAQ {{DOMAIN}}); `api/holders.ts` takes the mint from it (or WILD_MINT env); `api/creator-rewards.ts` reads the pump.fun
  creator vault PDA ["creator-vault", creator] (bonding curve) + PumpSwap ["creator_vault", creator] WSOL ATA on mainnet.
- Supabase functions chat + history-sync also allow the site_settings domain (CORS); code updated, owner deploys once.
- Local dev only: `?adminpreview#admin` shows the admin page without the admin wallet (not in production builds).
- QA 2026-11-27: Playwright crawl of every page + pop-up, desktop + 390 px: 0 errors, 0 failed requests, no overflow.

## Treasury sweep (REMOVED 2026-12-02)
The Vercel cron that sent everything above 20 SOL from the house wallet to 6ADg…EtZ15 every 3 days (server/sweep.ts,
api/sweep.js, `crons` in vercel.json) was deleted at the owner's request. Platform fees still go to the on-chain treasury.

## FAQ + 18+ (2026-11-27)
- #faq page from app/src/content/faq.md (## group / ### question, collapsible), small link at the sidebar bottom + phone nav.
  Answers are checked against the code (coin = randomness[0] & 1, jackpot ticket = first 16 bytes LE mod pot, refund after
  750 slots, 3.5% fee, what we store). Keep it in sync when rules change.
- Connect pop-up requires "I confirm that I am over 18" (`dw-18plus`) before any wallet or the demo; footer removed.

## Jackpot (2026-11-15)
- Program: `programs/degenwild/src/instructions/jackpot.rs` (init/enter/leave/draw/settle/refund), tests in `tests/test_jackpot.rs`.
  Each lamport is a ticket; 0.01-10 SOL per player, max 24 players (was 30 until 5 Dec); 120 s countdown starts at the 2nd player; ORAO picks
  the ticket; winner gets pot - 3.5%; first entrant gets the round's rent back. Upgraded on devnet 2026-11-15 (414,792-byte
  program account after `solana program extend ... 100000`). Jackpot state initialized (round 1 played by `scripts/jackpot-e2e.mts`).
- Keeper: `app/server/jackpot.ts` -> `app/api/jackpot.js` (bundled by `npm run build:api`). Draws after the countdown
  (house wallet pays ORAO fee), settles, or refunds after timeout. The page pokes it while a round is due/drawing.
- UI: `src/components/JackpotPage.tsx` (wheel) + `Avatar.tsx` (100 avatars = 10 symbols x 10 colors, from the wallet hash).


## Visual polish layer (frontend only)
- `app/src/visualTiers.ts`: the only place for coinflip/jackpot visual thresholds (devnet values; add a `mainnet` entry later). Coinflip tiers use the OPEN pot (creator's stake); jackpot tiers/milestones use the whole pot. Visual only.
- `app/src/flip.ts`: `useFlipList` = smooth lobby/feed reordering + one-time entrance animation (no library).
- `app/src/sound.ts` + `components/SoundToggle.tsx`: Web Audio synthesized sounds, off by default (`localStorage dw-sound`), de-duplicated per event id.
- `components/PriceSource.tsx`: bottom-left disclosure of the SOL/USD source (CoinGecko, Jupiter fallback; says so when stale/offline).
- Jackpot colors: `SEGMENTS` in JackpotPage.tsx by join order (gold, red, blue, purple, …); avatars are tinted with the same color.
- Test a busy round: `npx tsx scripts/jackpot-e2e.mts crowd` (4 wallets join 8s apart), then POST `/api/jackpot` (or keep the live site open) to draw/settle.

## Admin dashboard (2026-11-23)
- `#admin` (components/AdminPage.tsx), rendered only when `PLATFORM_ADMIN` is the connected wallet; everyone else sees the lobby. Read-only.
- Full tx history lives in `src/fullHistory.ts` (shared with Top Wagers and the sidebar card), cached in localStorage (`dw-history-v3`); "Rescan" clears it.
- Server copy: Supabase edge function `history-sync` (supabase/functions/history-sync) copies the program's txs into `public.chain_tx`
  (only "Program" invoke/success/data log lines + jackpot enter/leave instructions; migration 0003). Browsers POST to it (it throttles to
  one run per 15s, one at a time, backfills 25 txs per page for up to 60s per run) and read new rows by slot from the REST API.
  Until `chain_sync.done` is true, or if Supabase is down, browsers fall back to reading the chain themselves.
  It uses the public devnet RPC; set the Supabase secret `HISTORY_RPC_URL` (e.g. the Helius URL) to make it faster.
- Wallet health: house warns < 4 SOL (critical < 3, the faucet reserve); CLI/upgrade authority warns < 3 SOL (a program upgrade needs ~3 SOL).
  Extra wallets are added in the UI and stored only in localStorage. Mainnet balances via PublicNode (api.mainnet-beta returns 403 to browsers).
- Online now: Supabase presence channel `online` carries only a flag `w: wallet|demo|none` (chat.ts `setPresenceWallet`).
- Wallets connected: table `wallet_seen` (supabase/migrations/0002_wallet_seen.sql). Not readable by anon; the site calls
  `record_wallet()` on connect and the dashboard reads totals from `wallet_stats()`. Counts can be inflated with fake addresses (no signature).

## Top Wagers (#wagers, public)
- `components/TopWagersPage.tsx`: players ranked by SOL staked, with SOL won (payouts incl. own stake back) and net = won - wagered; coinflip vs jackpot split; filters (game, all time / 7 days). House excluded.
- Jackpot stakes per player come from `enter_jackpot` / `leave_jackpot` instructions (round accounts are closed after payout); see `wagersOf()` in fullHistory.ts.
- Each visitor's browser scans the history once through `/api/rpc` (Helius credits grow with tx count; move to a server cache if it gets big).
- Sidebar "Luckiest win · 7 days" (`components/LuckiestWin.tsx`): settled jackpot of the last 7 days whose winner had the lowest chance (`luckiestWin()` in fullHistory.ts). Click opens that round's JackpotReplay. Hidden when there is none or the window is under 720px tall. It makes every visitor read the full history (starts 4s after load, cached in localStorage).
- Stake presets (`components/QuickAmounts.tsx`): "-0.1", 0.05 / 0.1 / 0.5 / 1 / 5 SOL, "+0.1" (clamped to min/max stake), used by coinflip and jackpot.

User preferences: commit + push to master automatically when done (no need to ask); push straight to live (no previews); no emojis; DegenWild sticker/esports look, gold accents; test changes live with real rounds.

## Discord server (2026-11-23, verify gate DONE)
Channels: #rules, START HERE (#announcements, #welcome, #official-links, #verify), $WILD TOKEN (#wild-info),
SUPPORT (#faq), COMMUNITY (#arena), private #moderator-only. Header images live in brand/discord/*.png (not in git).
Invite splash / custom banner need boosts (locked).
Verify gate:
- @everyone: server-level View Channels OFF (posting/reactions/threads also OFF). Own View allow only on #rules, #welcome, #verify.
- Role "Degen" (View Channels + Read History, below carl-bot). Carl-bot reaction role: ✅ on the #verify text message
  (msg 1574257261792985261) gives Degen. Set up with the slash command `/reactionrole add`; prefix `!rr`/`?rr` get no reply.
- #verify overrides: carl-bot role View/Send/Embed/Add Reactions/Read History. @everyone has no Add Reactions there on purpose:
  they can still click Carl's existing ✅ but can't add spam reactions.
- COMMUNITY category (synced #arena): Degen allow Send, Send in Threads, Embed, Attach, Add Reactions, Read History.
- Checked with View Server As Role: @everyone sees only #rules/#welcome/#verify; Degen sees everything but #moderator-only and can type in #arena.
- Known: the #official-links mention in #rules shows "No Access" to unverified users. Unused "Verified" role exists.

## $WILD holder fee ON-CHAIN (2026-11-24, DEPLOYED on devnet, not switched on yet)
- Devnet upgrade 2026-11-24, slot 525629130 (program account extended +40,000 to 454,792 bytes; 1 devnet SOL moved
  house -> CLI wallet to pay for it). On-chain bytes match `target/deploy/degenwild.so` (standard `anchor build --no-idl`).
  Smoke test after upgrade: CLI wallet vs Degen Bot 0.05 SOL battle settled, treasury got 0.0035 (3.5%, fee off).
- Devnet TEST mint (stand-in for $WILD): `3ztZPwMTpq5gmkR3f3XBYvcV7Vgj51C9oBftqv3pfPXN` (6 decimals, mint authority = CLI
  wallet). 10,000,000 each in Degen Bot's and the admin Phantom's ATAs. Holder config NOT initialized yet: the admin sets it
  up on the Admin page card. Swap the mint for the real $WILD at the mainnet launch.
- Program: new PDA `HolderConfig` [b"holder_config"] (wild_mint, min_amount raw units, fee_bps <= 350, keeper, enabled).
  Instructions: `init_holder_config` / `update_holder_config` (platform admin), `set_holder_min` (keeper or admin).
- settle_battle + settle_jackpot read OPTIONAL extra accounts: the holder config + token accounts. If one is a $WILD
  token account (SPL Token or Token-2022) owned by the WINNER with >= min_amount, fee = fee_bps, else 3.5%.
  No existing account layouts or instruction account lists changed: old clients still settle (normal fee).
  Code: `programs/degenwild/src/instructions/holder.rs`; tests `tests/test_holder_fee.rs` + one in test_jackpot.rs.
- Client: `buildSettle` / `buildSettleJackpot` (chain.ts) append [holder config, winner's 2 ATAs] when the config is enabled.
  Only associated token accounts are checked (a holder with $WILD in a non-ATA account won't qualify).
- Admin page card "$WILD holder fee" (`HolderFeeAdmin.tsx`): set mint/min/fee/keeper/enabled with the admin Phantom wallet.
- Keeper: `server/holderMin.ts`, run from the jackpot keeper every 10 min/instance: sets min = `minWild` x 10^6 raw units
  when the on-chain value differs. Keeper wallet = house wallet. (USD-pegged via Jupiter until 2026-11-27, now a fixed 1M $WILD.)
- Known gap: someone could buy $WILD just before a big win and sell after; round-trip fees make it pointless for small pots.

## $WILD holder perks + share cards (2026-11-24, announced, NOT active)
- `HOLDER_PERKS` in app/src/config.ts: 2.5% holder fee on wins (vs 3.5%) for holders of 1M $WILD (`minWild`, fixed token count, owner decision 2026-11-27; pump.fun supply = 1B), min $WILD for the race, race pool SOL, split. `null` shows "announced at launch". Nothing on-chain uses these yet: the lower fee needs a program change.
- Gold holder-perks strip on Coinflip + Jackpot; weekly wager race board on Top Wagers (`WagerRace` in components/HolderPerks.tsx): live standings Mon 00:00 UTC to Mon, house bot excluded, preview only, payouts not automated. Top 50 paid in tiers (`HOLDER_PERKS.raceTiers`): 1st 20%, 2nd 12%, 3rd 8%, 4-10 3% each, 11-25 1.6% each, 26-50 0.6% each (= 100%).
- Win cards (components/WinCard.tsx): canvas 1200x675 PNG, no domain on the card or in the post text (domain is changing). Clean layout for both: name, amount in SOL + ≈ USD (live SOL price), and a "X% CHANCE" (jackpot) or "LANDED HEADS/TAILS" (coinflip) pill. No wheel or coin art on purpose. "Share win" shows on your own wins (match result, jackpot result, jackpot replay). Desktop: copies image + opens X intent; phones: native share sheet.
- "What's new" popup (components/News.tsx): once per `NEWS_ID`, returning visitors only; `?news=1` forces it. Bump NEWS_ID for the next batch of news.
- Sounds (src/sound.ts) rewritten as procedural physical sounds (coin, chips, ratchet, wheel clacks). jpSpin assumes ~2.5 s of free spin before the result arrives.

## Marketing department + Claude ops bridge (2026-12-04, built, NOT live)
- Docs: marketing/README.md (architecture, $0 cost table, go-live steps), marketing/POLICY.md (needs owner approval).
- Agents: .claude/agents/{x-growth-manager,discord-community-manager,creative-director,growth-analyst}.md.
- Server: app/server/marketing.ts (+ server/marketing/*) → api/marketing.js (12th Vercel function). Inert until
  migration 0011_marketing.sql is applied and MARKETING_SECRET is set; MARKETING_MODE defaults to dry.
- X at $0 = Buffer free plan API (X API is pay-per-use since Feb 2026), else manual queue. Discord = own bot over REST +
  HTTP interactions (no always-on server). Dry-run test: node app/scripts/marketing/queue.mjs demo.
- Ops bridge: #admin roadmap DO/CHECK WITH CLAUDE → local worker app/scripts/ops-worker/worker.mjs (127.0.0.1:4777,
  pairing token, task-id allowlist from launch-checklist.md `mode:`/`check:` lines, claude -p with allowlisted tools).
  Needs `claude` logged in on the owner's machine (this WSL CLI was not logged in on 4 Dec, so only stub-tested).
- Legal phase removed from the roadmap on the owner's word (4 Dec): mainnet switch when the Mainnet fund goal is hit.
