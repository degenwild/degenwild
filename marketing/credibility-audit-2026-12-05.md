# DegenWild: LarpCheck credibility audit (5 Dec 2026)

Everything below was checked against the live site, the repository and the Solana chain on 5 Dec 2026, not taken from older notes.
Nothing has been changed yet: this is the findings and priorities step.

## 1. What LarpCheck actually checked

| | |
|---|---|
| Report | https://larpcheck.app/c/6e5BjA1HHh |
| Check type | **Post check**, not a project or coin check: it judged one X post, `x.com/DegenWild/status/2128867700944359521` (a video post) |
| Verdict | Narrative **PARTLY REAL, 45/100** (band 35–60: "something real, but the big claim is overstated") |
| How it ran | An agent in a fresh Chrome sandbox, 83 seconds, about 6 hours before this audit |
| Evidence it cites | Our own `/api/rpc` responses (`pages/2/api/100_www.degenwild.app_api_rpc.json`), the program account `6Gv48…dYV` on mainnet, the house wallet `CMSsRH5…` on mainnet, and the site's visible "ARENA: DEVNET / Free to play" |

**Its three findings, checked against reality:**

| Finding | Accurate? |
|---|---|
| WORKS: the devnet program runs CreateBattle, JoinBattle, ORAO VRF RequestV2 and SettleBattle and pays winners | Correct |
| MISSING: nothing on mainnet (program, house wallet, float accounts) | Correct. `solana program show` on mainnet: "Unable to find the account" |
| INFO: $WILD and the holder perks aren't live | Correct. No mint is saved in site settings, and the creator wallet `F2jA…gRwV` has no pump.fun activity |

**Why it scored 45:** its summary says the post "pitches DegenWild as a live Solana PvP arena where winners take the pot with on-chain payouts". The product exists and works, but only on devnet with play money. The post read as a live, real-money arena. That gap between the claim and the evidence is the whole verdict. "What would change this" names one thing: **mainnet deployment of the program and house escrow.**

**How LarpCheck scores (from its "How it works" page, larpcheck.app/how):**
- **Narrative score (0–100):** "how real the evidence makes it".
  - REAL 75–100 means "seen working, or strong independent evidence".
  - PARTLY REAL 35–60 means "the big claim is overstated".
- **Holders score:** only for coin checks. It weighs holder spread, how the coin launched and what the dev can still do. A coin check's total is narrative and holders weighed equally.
- **What the agent looks at:**
  - It uses the product like a visitor would.
  - It reads the post and its replies, and checks claims against the web.
  - It looks at **who is behind it, including their GitHub**.
  - On-chain, for coins, it checks the token, holders and where the creator fees go.
- **Post checks are scored against the post's own claim.** Its fine print says "A true post about a sketchy coin is still REAL". The reverse holds too: an overstated post about a real product lands at PARTLY REAL.

**Team response:**
- Each report has an "Are you the team? Respond to this check" link.
- At larpcheck.app/team you sign in with the **coin's creator wallet** or **an account with the project's X linked**. Teams can answer checks, see full reports and re-run a check at any time.
- A refresh re-checks pages, posts and on-chain state in about 30 seconds.

## 2. Technical facts (verified today)

**Program `6Gv48CrXyPgqNtJsPgAW95ynm6CvbvjkB5x2p3ru2dYV`:**
- **Devnet:**
  - Upgradeable (BPFLoaderUpgradeable).
  - ProgramData `6KQgA6GhP3d5SMoEmeRjZPCWyYTikFanxbHGHswZHgNQ`.
  - **Upgrade authority: a single wallet** `6CsGWY2TppwQM6SavjfuWRqedVCHspEnWT6NgsjF6GmU`. *Update 5 Dec: moved to Squads v4 2-of-2 multisig vault `Ht9m7DSjPYhJ7DaMaYpiVyNbtWDYxUYRUF3pV2Tdr8xi` (multisig `4qWagAapqX3SPzrvRxtQkpFXQyaQcKeEkSUfZiu1Ga7e`); both keys held by the founder.*
  - Last deployed in slot 526,728,767, size 514,792 bytes.
- **Mainnet:** not deployed.
- **Instructions:**
  - Battles: create, join, cancel, settle, refund_expired.
  - Platform config: init, update_treasury.
  - Profiles: create, change, delete, admin_remove_username.
  - Jackpot and Whale jackpot: init, enter, leave, draw, settle, refund.
  - Holder config: init, update, set_min.
- **Escrow and payout (from the code):**
  - Settle requires the ORAO randomness PDA derived from the battle's own seed, owned by ORAO's program and fulfilled.
  - The winner is `randomness[0] & 1` against the creator's side.
  - The payout goes only to the battle's creator or opponent account.
  - The fee goes only to `platform_config.treasury`.
  - Expired battles refund after 750 slots.
- **Fee:** 3.5% (350 bps) of the whole pot, integer maths, unit-tested. An optional lower holder fee (≤ 3.5%) is configured on-chain but switched off.
- **What the admin can and can't do:**
  - Can: change the treasury address, change the holder-fee config, remove a username.
  - Can't: move escrowed stakes or pick a winner. No such instruction exists.
  - Real power still sits with the **upgrade authority**: one wallet can replace the program.
- **Limits:** stake 0.05–10 SOL; jackpot 0.05–10 SOL (Whale 2.5–50 SOL), 2–30 players.
- **Tests:** 70 Rust tests (LiteSVM) across create, settle, jackpot, whale jackpot, holder fee and usernames.
  - Today's first run **failed to load the program**: the compiled `target/deploy/degenwild.so` was a stale build from 27 Nov.
  - Re-run after a fresh build: see section 6.
  - There is also a browser fairness verifier (`src/verify.ts`, `scripts/verify-check.mts`). It re-derives the seed, checks the ORAO signature quorum and recomputes winners.
- **Security review:** internal tests and review only. **No independent audit.** The FAQ already says so honestly.
- **Source code:** `github.com/degenwild/degenwild` is **private**. Nobody outside can read the program or reproduce the build. A pattern scan of all 313 commits found no committed keys or secrets. That isn't a full secret audit.

**Website (https://www.degenwild.app):**
- **Shows the network honestly:** "ARENA: DEVNET · Free to play", the slot counter and "MAINNET FUND ◎ 0.00 / 6".
- **The FAQ is honest and detailed:** ORAO VRF, the 3.5% fee, "not audited by an outside firm (yet)", devnet, demo players.
- **Missing for crawlers and bots:**
  - no `<meta name="description">`
  - no Open Graph or X card tags
  - no canonical URL
  - no JSON-LD
  - no `robots.txt` (404), no `sitemap.xml` (404), no `security.txt` (404)

  Non-JavaScript crawlers see only the title "DegenWild — Coinflip". LarpCheck uses a real browser, so it saw the app, but link previews, search engines and lighter bots see nothing.
- **Not published anywhere a visitor can find it:**
  - the program ID
  - Explorer or Solscan links to the program
  - the upgrade authority
  - the treasury address
  - the ORAO VRF docs link
  - a Discord invite
  - a GitHub link

  The program ID appears only inside the code.
- **The site's outbound links:** X (200), CoinGecko and Jupiter. CoinGecko and Jupiter block scripted requests, so only manual checking would confirm them.

**$WILD token:** not launched.
- Site settings `wild_mint = null`.
- The creator wallet `F2jA8w3eXc3RCafwip94XnfKYY4jfFFAxWEmQq4wgRwV` holds 0.339 SOL on mainnet. Its last transaction is 2 Dec, with no pump.fun create.

## 3. What hurts credibility (ranked)

1. **Posts that read as live and real-money.** The checked post (likely the trailer copy "Coinflip battles. A jackpot wheel. Provably fair. Every payout on-chain…") never says devnet. This alone produced PARTLY REAL.
   - Our marketing posts since 4 Dec all say "devnet, free to play", and the policy enforces it. The older posts don't.
   - **Watch:** #announcements on Discord had a "$WILD IS LIVE" message from 4 Dec, before any launch. If it's still up, it's a false claim anyone can screenshot.
2. **Nothing on mainnet yet.** This is the only item LarpCheck names, and only the planned 6 SOL switch fixes it.
3. **The source is private.** LarpCheck looks at GitHub, and so do serious users. Without public source, "provably fair" rests on the browser verifier alone, and nobody can match the deployed bytecode to code.
4. **Upgrade authority is one hot wallet.** For mainnet, this is the first thing any reviewer asks about.
5. **The 20 SOL weekly wager race pool is promised** (FAQ and config) with no visible funding source. With a 6 SOL mainnet budget, a checker could call that unbacked. Either show where it comes from or present it as a target.
6. **No machine-readable facts:** no meta, OG, JSON-LD, robots, sitemap or a single page with the program ID and links.
7. **The test suite isn't reproducible from a clean checkout** without a fresh `cargo build-sbf --arch v2` first. That's minor, but a reviewer running `cargo test` would see 9 failures.

## 4. What's already strong

- A working program with real on-chain history and VRF settlement that LarpCheck itself confirmed.
- The network is clearly labelled on the site.
- An honest FAQ, including "not audited".
- A browser-side fairness verifier on every game.
- 70 program tests.
- An open RPC proxy that let LarpCheck inspect real transactions.

## 5. Recommended improvements

| # | Change | Credibility impact | Effort | Needs |
|---|---|---|---|---|
| 1 | **Correct the record on X:** reply to or quote the checked post with "Live on Solana devnet (free play money). Mainnet after the $WILD fund hits 6 SOL. Program: 6Gv48…dYV", then refresh the LarpCheck check | High: the verdict is about that post | Low | You (the X account) |
| 2 | **Respond on LarpCheck as the team** (larpcheck.app/team, sign in with X) using the draft in section 7 | High | Low | You |
| 3 | **Remove any "$WILD IS LIVE" message** posted before the launch | High (it's a false claim) | Trivial | You |
| 4 | **/transparency page** (public, also readable without JS): program ID with Explorer and Solscan links, network, upgrade authority, treasury, fee maths, escrow and refund rules, ORAO VRF and how to verify, what isn't done yet (mainnet, audit, token), contact and socials | High: one place a bot or person can check everything | Low–medium | Nothing |
| 5 | **Crawler basics:** meta description, OG and X card, canonical URL, JSON-LD (`WebApplication`, using only facts that are true), `robots.txt`, `sitemap.xml`, `/.well-known/security.txt`, `/llms.txt` with the same facts | Medium | Low | Nothing |
| 6 | **Program info in the footer** (program ID, Explorer link, "devnet") and a Discord link | Medium | Low | Nothing |
| 7 | **Back the wager race numbers** or mark them "target, funded from fees" | Medium | Low | Your decision |
| 8 | **Publish the program source** (at least `programs/` plus build instructions) after a full secret scan with gitleaks | High | Medium | Your decision |
| 9 | **Verifiable build** (`solana-verify`, plus a published hash of the devnet program) | High once public | Medium | Needs #8 |
| 10 | **Fix the test workflow:** document `anchor test` or add the build step so `cargo test` works from a clean checkout | Low–medium | Low | Nothing |
| 11 | **Mainnet upgrade authority:** a Squads multisig, or a public timelock plan; publish it | High at mainnet | Medium | Mainnet |
| 12 | **Mainnet deploy** | Highest (LarpCheck's one named fix) | High, 6 SOL | Mainnet fund |
| 13 | **Independent review:** an audit firm, or a free community or bounty review (e.g. a public review request, a small bug bounty from fees). Call it what it is | High | Budget or time | Later |
| 14 | **At token launch:** run a LarpCheck coin check. Publish the mint, its authorities (pump.fun revokes mint and freeze), where creator fees go (the mainnet fund) and the bonding-curve status | High at launch | Low | Token launch |

## 6. Implementation plan

- **Now, safe:** items 4, 5, 6 and 10 (website and docs only, facts above). I'll draft item 1's X reply and item 2's LarpCheck response for you to post.
- **Needs your decision:** items 3, 7 and 8 (public source).
- **At token launch:** item 14.
- **At mainnet:** items 11 and 12, then re-run LarpCheck on the site and the coin.
- **Needs an independent reviewer:** item 13.

**Test re-run after a fresh build (`cargo build-sbf --arch v2 && cargo test`):** 65 passed, 0 failed, 5 ignored.

**The build doesn't match what's deployed.** The fresh local build is 552,064 bytes (sha256 `3218f6dd…`). The devnet program dumps to 504,633 bytes after the trailing padding is stripped (sha256 `724d1dee…`). Today nobody, including us, can show that the deployed bytecode equals the repository. The standard build (`cargo build-sbf`, the way devnet deploys are built) doesn't match either: 549,968 bytes, sha256 `e7182cdf…`. So the deployed program came from older code or a different toolchain, not just different build flags. A reproducible build (`solana-verify build`, Docker) and a redeploy from it would fix that before mainnet. That's item 9.

## 7. Draft response to the LarpCheck report

> DegenWild team here. The check is accurate, and the post overstated where we are. Thanks for flagging it.
>
> **What DegenWild is:** a player-vs-player coinflip and jackpot on Solana. Stakes sit in program escrow, every result comes from ORAO VRF, and the program pays the winner automatically (3.5% fee on the pot).
>
> **What's live:** everything runs today on **Solana devnet with free play money**. Program `6Gv48CrXyPgqNtJsPgAW95ynm6CvbvjkB5x2p3ru2dYV` (devnet), with real create, join, VRF and settle transactions. The site says "ARENA: DEVNET · Free to play".
>
> **What's not live:** there's no mainnet deployment and no real-money play yet. The $WILD token hasn't launched. The holder fee discount and the wager race start at mainnet. No independent security audit yet: the program has internal tests and review only.
>
> **How to verify:** each game has a Verify button that re-checks, in your browser, the ORAO randomness signatures and the winner from on-chain data. Program and transactions: explorer.solana.com/address/6Gv48CrXyPgqNtJsPgAW95ynm6CvbvjkB5x2p3ru2dYV?cluster=devnet. Full details: degenwild.app/transparency (once published).
>
> **Next:** mainnet once the $WILD creator rewards reach 6 SOL, with the upgrade authority plan published before real SOL is at stake.
