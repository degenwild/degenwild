//! Whale Mode jackpot: its own state/rounds, 2.5-50 SOL entries, same rules as the Degen jackpot,
//! and it never touches the Degen jackpot's accounts.
use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{
            instruction::{AccountMeta, Instruction},
            system_program,
        },
        AccountDeserialize, AccountSerialize, InstructionData, Space, ToAccountMetas,
    },
    degenwild::{
        constants::{
            JACKPOT_COUNTDOWN_SECS, JACKPOT_ROUND_SEED, JACKPOT_STATE_SEED, PLATFORM_CONFIG_SEED, WHALE_JACKPOT_ROUND_SEED,
            WHALE_JACKPOT_STATE_SEED,
        },
        state::{JackpotEntry, JackpotRound, JackpotState, JackpotStatus, PlatformConfig},
    },
    litesvm::LiteSVM,
    orao_solana_vrf::state::{FulfilledRequest, PendingRequest, RandomnessV2, RequestAccount},
    solana_account::Account,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SOL: u64 = 1_000_000_000;

fn svm() -> LiteSVM {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/degenwild.so"));
    svm.add_program(degenwild::id(), bytes).unwrap();
    svm
}

fn funded(svm: &mut LiteSVM, sol: u64) -> Keypair {
    let k = Keypair::new();
    svm.airdrop(&k.pubkey(), sol * SOL).unwrap();
    k
}

fn whale_state() -> Pubkey {
    Pubkey::find_program_address(&[WHALE_JACKPOT_STATE_SEED], &degenwild::id()).0
}
fn whale_round(id: u64) -> Pubkey {
    Pubkey::find_program_address(&[WHALE_JACKPOT_ROUND_SEED, &id.to_le_bytes()], &degenwild::id()).0
}
fn degen_state() -> Pubkey {
    Pubkey::find_program_address(&[JACKPOT_STATE_SEED], &degenwild::id()).0
}
fn degen_round(id: u64) -> Pubkey {
    Pubkey::find_program_address(&[JACKPOT_ROUND_SEED, &id.to_le_bytes()], &degenwild::id()).0
}

fn send(svm: &mut LiteSVM, ix: Instruction, payer: &Keypair) -> Result<(), String> {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
}

fn init_whale(svm: &mut LiteSVM, payer: &Keypair) {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::InitJackpot { mode: 1 }.data(),
        degenwild::accounts::InitJackpot { payer: payer.pubkey(), jackpot_state: whale_state(), system_program: system_program::ID }
            .to_account_metas(None),
    );
    send(svm, ix, payer).unwrap();
}

fn init_degen(svm: &mut LiteSVM, payer: &Keypair) {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::InitJackpot { mode: 0 }.data(),
        degenwild::accounts::InitJackpot { payer: payer.pubkey(), jackpot_state: degen_state(), system_program: system_program::ID }
            .to_account_metas(None),
    );
    send(svm, ix, payer).unwrap();
}

fn enter_whale(svm: &mut LiteSVM, player: &Keypair, round_id: u64, amount: u64) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::EnterJackpot { amount, mode: 1 }.data(),
        degenwild::accounts::EnterJackpot {
            player: player.pubkey(),
            jackpot_state: whale_state(),
            round: whale_round(round_id),
            system_program: system_program::ID,
            pause_state: anchor_lang::prelude::Pubkey::find_program_address(&[degenwild::constants::PAUSE_SEED], &degenwild::id()).0,
        }
        .to_account_metas(None),
    );
    send(svm, ix, player)
}

fn enter_degen(svm: &mut LiteSVM, player: &Keypair, round_id: u64, amount: u64) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::EnterJackpot { amount, mode: 0 }.data(),
        degenwild::accounts::EnterJackpot {
            player: player.pubkey(),
            jackpot_state: degen_state(),
            round: degen_round(round_id),
            system_program: system_program::ID,
            pause_state: anchor_lang::prelude::Pubkey::find_program_address(&[degenwild::constants::PAUSE_SEED], &degenwild::id()).0,
        }
        .to_account_metas(None),
    );
    send(svm, ix, player)
}

fn leave_whale(svm: &mut LiteSVM, player: &Keypair, round_id: u64) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::LeaveJackpot { mode: 1 }.data(),
        degenwild::accounts::LeaveJackpot { player: player.pubkey(), jackpot_state: whale_state(), round: whale_round(round_id) }
            .to_account_metas(None),
    );
    send(svm, ix, player)
}

fn read<T: AccountDeserialize>(svm: &LiteSVM, key: &Pubkey) -> T {
    let acc = svm.get_account(key).unwrap();
    T::try_deserialize(&mut &acc.data[..]).unwrap()
}
fn balance(svm: &LiteSVM, key: &Pubkey) -> u64 {
    svm.get_account(key).map(|a| a.lamports).unwrap_or(0)
}
fn closed(svm: &LiteSVM, key: &Pubkey) -> bool {
    svm.get_account(key).map_or(true, |a| a.lamports == 0 && a.data.is_empty())
}
fn write<T: AccountSerialize>(svm: &mut LiteSVM, key: Pubkey, state: &T, lamports: u64, owner: Pubkey, len: usize) {
    let mut data = Vec::new();
    state.try_serialize(&mut data).unwrap();
    data.resize(len.max(data.len()), 0);
    svm.set_account(key, Account { lamports, data, owner, executable: false, rent_epoch: 0 }).unwrap();
}

// ---------------------------------------------------------------- entering

#[test]
fn whale_entry_limits_are_2_5_to_50_sol() {
    let mut svm = svm();
    let a = funded(&mut svm, 200);
    init_whale(&mut svm, &a);
    assert!(enter_whale(&mut svm, &a, 1, 2_499_999_999).is_err(), "below 2.5 SOL");
    assert!(enter_whale(&mut svm, &a, 1, SOL).is_err(), "a Degen-size 1 SOL entry is too small");
    assert!(enter_whale(&mut svm, &a, 1, 50 * SOL + 1).is_err(), "above 50 SOL");
    enter_whale(&mut svm, &a, 1, 50 * SOL).unwrap();
    assert!(enter_whale(&mut svm, &a, 1, 2_500_000_000).is_err(), "topping up past 50 SOL in one round");
    let r: JackpotRound = read(&svm, &whale_round(1));
    assert_eq!(r.total, 50 * SOL);
}

#[test]
fn whale_countdown_starts_at_second_player_and_top_ups_add_up() {
    let mut svm = svm();
    let a = funded(&mut svm, 100);
    let b = funded(&mut svm, 100);
    init_whale(&mut svm, &a);
    enter_whale(&mut svm, &a, 1, 2_500_000_000).unwrap();
    let r: JackpotRound = read(&svm, &whale_round(1));
    assert_eq!(r.countdown_end, 0, "one player: no countdown yet");
    enter_whale(&mut svm, &a, 1, 2_500_000_000).unwrap();
    enter_whale(&mut svm, &b, 1, 20 * SOL).unwrap();
    let r: JackpotRound = read(&svm, &whale_round(1));
    assert_eq!(r.total, 25 * SOL);
    assert_eq!(r.entries.len(), 2);
    assert_eq!(r.entries[0].amount, 5 * SOL);
    let now = svm.get_sysvar::<Clock>().unix_timestamp;
    assert_eq!(r.countdown_end, now + JACKPOT_COUNTDOWN_SECS);
}

#[test]
fn whale_and_degen_pots_are_separate() {
    let mut svm = svm();
    let a = funded(&mut svm, 100);
    init_degen(&mut svm, &a);
    init_whale(&mut svm, &a);
    enter_degen(&mut svm, &a, 1, SOL).unwrap();
    enter_whale(&mut svm, &a, 1, 10 * SOL).unwrap();
    assert_ne!(whale_round(1), degen_round(1));
    let d: JackpotRound = read(&svm, &degen_round(1));
    let w: JackpotRound = read(&svm, &whale_round(1));
    assert_eq!(d.total, SOL);
    assert_eq!(w.total, 10 * SOL);
    // The Degen limits still hold for the Degen pot.
    assert!(enter_degen(&mut svm, &a, 1, 10 * SOL).is_err(), "Degen max stays 10 SOL per player");
}

#[test]
fn lone_whale_can_leave_before_countdown() {
    let mut svm = svm();
    let a = funded(&mut svm, 100);
    init_whale(&mut svm, &a);
    let before = balance(&svm, &a.pubkey());
    enter_whale(&mut svm, &a, 1, 30 * SOL).unwrap();
    leave_whale(&mut svm, &a, 1).unwrap();
    assert!(closed(&svm, &whale_round(1)));
    assert!(before - balance(&svm, &a.pubkey()) < SOL / 100, "stake and rent come back (only fees spent)");
}

// ---------------------------------------------------------------- settling / refunding

struct Drawn {
    svm: LiteSVM,
    caller: Keypair,
    players: [Pubkey; 2],
    treasury: Pubkey,
    request: Pubkey,
    config: Pubkey,
}

/// A Whale round in Drawing with entries 10 / 40 SOL and a fake ORAO account.
fn drawn(ticket: u64, fulfilled: bool) -> Drawn {
    let mut svm = svm();
    let caller = funded(&mut svm, 1);
    let players = [Keypair::new().pubkey(), Keypair::new().pubkey()];
    let treasury = Keypair::new().pubkey();
    let drawer = Keypair::new().pubkey();
    let seed = [7u8; 32];
    let request = Pubkey::find_program_address(&[b"orao-vrf-randomness-request", &seed], &orao_solana_vrf::ID).0;
    let (config, config_bump) = Pubkey::find_program_address(&[PLATFORM_CONFIG_SEED], &degenwild::id());
    let (state_key, state_bump) = Pubkey::find_program_address(&[WHALE_JACKPOT_STATE_SEED], &degenwild::id());
    let st = JackpotState { current_round: 1, last_round: 0, last_winner: Pubkey::default(), last_total: 0, last_payout: 0, last_ticket: 0, bump: state_bump };
    write(&mut svm, state_key, &st, 10_000_000, degenwild::id(), 8 + JackpotState::INIT_SPACE);

    let amounts = [10 * SOL, 40 * SOL];
    let total: u64 = amounts.iter().sum();
    let (round_key, round_bump) = Pubkey::find_program_address(&[WHALE_JACKPOT_ROUND_SEED, &1u64.to_le_bytes()], &degenwild::id());
    let round = JackpotRound {
        round_id: 1,
        status: JackpotStatus::Drawing,
        total,
        countdown_end: 1,
        drawer,
        randomness_seed: seed,
        randomness_account: request,
        drawn_slot: 0,
        entries: players.iter().zip(amounts).map(|(p, a)| JackpotEntry { player: *p, amount: a }).collect(),
        bump: round_bump,
    };
    let len = 8 + JackpotRound::INIT_SPACE;
    let rent = svm.minimum_balance_for_rent_exemption(len);
    write(&mut svm, round_key, &round, rent + total, degenwild::id(), len);
    let cfg = PlatformConfig { admin: Keypair::new().pubkey(), treasury, coinflip_fee_bps: degenwild::constants::COINFLIP_FEE_BPS as u16, bump: config_bump };
    write(&mut svm, config, &cfg, 10_000_000, degenwild::id(), 8 + PlatformConfig::INIT_SPACE);
    let mut randomness = [0u8; 64];
    randomness[0..8].copy_from_slice(&ticket.to_le_bytes());
    let req = if fulfilled {
        RequestAccount::Fulfilled(FulfilledRequest { client: drawer, seed, randomness })
    } else {
        RequestAccount::Pending(PendingRequest { client: drawer, seed, responses: vec![] })
    };
    write(&mut svm, request, &RandomnessV2 { request: req }, 10_000_000, orao_solana_vrf::ID, 0);
    Drawn { svm, caller, players, treasury, request, config }
}

fn settle(d: &mut Drawn, extra: &[Pubkey]) -> Result<(), String> {
    let mut metas = degenwild::accounts::SettleJackpot {
        jackpot_state: whale_state(),
        round: whale_round(1),
        randomness_request: d.request,
        platform_config: d.config,
        treasury: d.treasury,
    }
    .to_account_metas(None);
    metas.extend(extra.iter().map(|k| AccountMeta::new(*k, false)));
    let ix = Instruction::new_with_bytes(degenwild::id(), &degenwild::instruction::SettleJackpot { mode: 1 }.data(), metas);
    let caller = d.caller.insecure_clone();
    send(&mut d.svm, ix, &caller)
}

#[test]
fn whale_settle_pays_the_ticket_owner_minus_fee() {
    // Ticket 25 SOL lands in player 2's range [10, 50).
    let mut d = drawn(25 * SOL, true);
    let [p1, p2] = d.players;
    settle(&mut d, &[p2, p1]).unwrap();
    let total = 50 * SOL;
    let fee = total * 350 / 10_000;
    assert_eq!(balance(&d.svm, &p2), total - fee);
    assert_eq!(balance(&d.svm, &d.treasury), fee);
    assert!(closed(&d.svm, &whale_round(1)));
    let st: JackpotState = read(&d.svm, &whale_state());
    assert_eq!(st.current_round, 2);
    assert_eq!(st.last_winner, p2);
}

#[test]
fn whale_settle_rejects_the_wrong_winner_and_waits_for_randomness() {
    let mut d = drawn(SOL, true); // player 1 wins
    let [p1, p2] = d.players;
    assert!(settle(&mut d, &[p2]).is_err());
    let mut d2 = drawn(SOL, false);
    assert!(settle(&mut d2, &[p1, p2]).is_err());
    assert!(!closed(&d2.svm, &whale_round(1)));
}

// ---------------------------------------------------------------- merged instructions: mode checks

#[test]
fn unknown_mode_is_rejected() {
    let mut svm = svm();
    let a = funded(&mut svm, 200);
    init_whale(&mut svm, &a);
    // mode 2 maps to the Degen PDAs but must still be refused.
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::EnterJackpot { amount: SOL, mode: 2 }.data(),
        degenwild::accounts::EnterJackpot {
            player: a.pubkey(),
            jackpot_state: degen_state(),
            round: degen_round(1),
            system_program: system_program::ID,
            pause_state: anchor_lang::prelude::Pubkey::find_program_address(&[degenwild::constants::PAUSE_SEED], &degenwild::id()).0,
        }
        .to_account_metas(None),
    );
    assert!(send(&mut svm, ix, &a).is_err(), "mode 2");
}

#[test]
fn whale_mode_cannot_use_degen_accounts() {
    let mut svm = svm();
    let a = funded(&mut svm, 200);
    init_whale(&mut svm, &a);
    // Whale mode with the Degen state/round PDAs fails the seed check.
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::EnterJackpot { amount: 3 * SOL, mode: 1 }.data(),
        degenwild::accounts::EnterJackpot {
            player: a.pubkey(),
            jackpot_state: degen_state(),
            round: degen_round(1),
            system_program: system_program::ID,
            pause_state: anchor_lang::prelude::Pubkey::find_program_address(&[degenwild::constants::PAUSE_SEED], &degenwild::id()).0,
        }
        .to_account_metas(None),
    );
    assert!(send(&mut svm, ix, &a).is_err(), "whale mode on degen PDAs");
}
