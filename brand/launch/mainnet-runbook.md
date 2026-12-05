# DegenWild mainnet deploy + rollback runbook

For owner review. Claude prepares commands and proposals; every mainnet transaction, deploy and Vercel change is
approved and run by the owner. Written 5 Dec 2026 from the devnet setup (program, Squads, keepers as live today).

## 0. Facts

| What | Value |
|---|---|
| Program ID (same on mainnet) | `6Gv48CrXyPgqNtJsPgAW95ynm6CvbvjkB5x2p3ru2dYV` (keypair: `target/deploy/degenwild-keypair.json`, back it up offline before deploy) |
| Platform admin (hard-coded `PLATFORM_ADMIN`) | `4VUJ1pCqT1TWQhKFSyDC7EP9HkEAUSGrcaBpYhCEfx7b` (Phantom). Only this wallet can init the platform, change the treasury, holder settings and remove usernames. It can't be rotated without a program upgrade. |
| Deploy wallet (CLI) | `6CsGWY2TppwQM6SavjfuWRqedVCHspEnWT6NgsjF6GmU` (separate from the house wallet `CMSsRH5G…`) |
| Randomness | ORAO VRF `VRFzZoJdhFWL8rkvu87LpKM3RbcVezpMEc6X5GVDr7y` (same ID on mainnet; mainnet ORAO is SBPF v3, so mainnet accepts v3) |
| Fees | 3.5% coinflip + both jackpots, fixed in code (`COINFLIP_FEE_BPS`); holder fee 2.5% via holder config (never above 3.5%) |
| Lean build (mainnet day 1) | `cargo build-sbf --arch v3 --features lean`, 319,560 B (with pause), program rent ~1.62 SOL (+~1.62 buffer, returned) |
| Full build (48 h later) | `cargo build-sbf --arch v3`, 399,088 B, rent ~2.03 SOL (needs `solana program extend` +~80 KB, ~0.41 SOL) |

## 1. Deploy (owner runs, Claude assists)

1. GO from `d-review` in #admin (security clear, 4 SOL fund in, site stable).
2. `solana config set -u <mainnet RPC>`; deploy wallet holds ~3.3 SOL (1.62 program + 1.62 buffer + fees).
3. Build lean v3 from the tagged commit: `git tag mainnet-v1 && cargo build-sbf --arch v3 --features lean`.
   Record `sha256sum target/deploy/degenwild.so` in NOTES.
4. Deploy with no headroom: `solana program deploy target/deploy/degenwild.so --program-id target/deploy/degenwild-keypair.json --max-len 319560`.
5. Check: `solana program show 6Gv4… -u mainnet-beta` (data length, authority = deploy wallet for now).
6. Same hour: create a mainnet Squads v4 multisig (2-of-2: Phantom `4VUJ…` + CLI `6CsG…`) and
   `solana program set-upgrade-authority 6Gv4… --new-upgrade-authority <mainnet vault>`. Ticks `f-keys`.

## 2. Initialize (owner signs each tx)

1. `initialize_platform_config` signed by `4VUJ…` (sets treasury = admin at first).
2. `update_treasury` to the real fee treasury wallet (signed by `4VUJ…`).
3. `init_jackpot` mode 0 (Degen) and mode 1 (Whale), any payer.
4. Holder config comes with the full build after 48 h: `init_holder_config` (REAL $WILD mint, min 100K × 10^decimals, 250 bps, keeper = house wallet, enabled).
5. Check: platform config, both jackpot state PDAs (and later holder config) exist; #admin shows the real treasury.

## 3. Config (Vercel + site)

1. Vercel env: `VITE_CLUSTER=mainnet`, mainnet RPC (server-side only, `/api/rpc` proxies it), `HOUSE_PAUSED_UNTIL` = switch + 48 h.
2. Lift the keeper devnet guards (settle.ts / jackpot.ts / house.ts refuse `mainnet` RPC today) in one reviewed commit.
3. Turn off faucet, "Try it free", demo players (`select cron.unschedule('demo-players');`).
4. Redeploy; then `npm run build` locally and grep `dist/` for keys (no helius / api-key).
5. #admin → Launch control box 4: "Mainnet is live now".
6. Small real test (owner): 0.05 SOL coinflip vs a second wallet, one Degen + one Whale round; fee reaches the treasury; Verify fairness passes.

## 4. Pause

On-chain emergency pause (since Squads #6 on devnet; in the lean build too): #admin → Launch → **Emergency pause**,
signed by the admin wallet `4VUJ…`. While paused the program refuses coinflip create / join and jackpot entries; cancel,
settle, refund, leave and draws keep working, so no stake can get stuck. Players see the maintenance page within 30 s
(on devnet it mentions the move to mainnet; on mainnet it says scheduled maintenance) and can click through to cancel
their own open coinflips. Reopen with the same card. Use it for the devnet → mainnet switch and for any incident.

Also available:
1. Degen Bot only: set `HOUSE_PAUSED_UNTIL` in Vercel to a future time.
2. Site: Vercel → Deployments → promote an earlier deployment.

## 5. Rollback

- **Site / keepers:** Vercel → Deployments → promote the previous deployment (instant). Revert the commit on master after.
- **Program:** keep the previous `.so` and its sha256 for every release. Rollback = write a buffer of the previous `.so`,
  `set-buffer-authority` to the mainnet vault, Squads proposal, both keys approve, execute. Only roll back to a build
  with the same account layout and instruction interface (check `git diff` of `state.rs` and `lib.rs` between the two).
- **Never** close the program or move the upgrade authority to a single key during an incident.
- **Money:** open coinflips can always be cancelled (creator) or refunded after 750 slots (~5 min) if ORAO never answers;
  jackpot rounds refund after their timeout (max 24 players fits one transaction). No admin action can move escrow.

## 6. After the switch

- 48 h: Squads upgrade to the full build (extend first), `init_holder_config`, Launch control "Launch usernames" + "Launch holder fee".
- Keep the deploy wallet topped up only when needed; keeper money (0.1 SOL) lives in the house wallet.
