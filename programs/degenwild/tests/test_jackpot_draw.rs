//! Draws through a CPI into ORAO VRF, plus the player cap.
//! The devnet ORAO binary is SBPF v3, which LiteSVM 0.10 cannot load. tests/fixtures/orao_vrf_v2.so is built from the
//! published orao-solana-vrf 0.8.1 crate (`cargo build-sbf --arch v2 --no-default-features --features solana-v3`):
//! same accounts and constraints (RequestV2 `init`s the request PDA), handler bodies are stubs (no fee, no state write).
//! tests/fixtures/orao_network_state.bin is the real devnet network state account.
//! Audit F1: the ORAO seed was predictable and RequestV2 is permissionless, so anyone could create the request first
//! and every draw of that round failed (pot frozen). The drawer now picks a nonce at draw time.
use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    degenwild::{
        constants::{JACKPOT_COUNTDOWN_SECS, JACKPOT_MAX_PLAYERS, JACKPOT_ROUND_SEED, JACKPOT_STATE_SEED},
        instructions::jackpot::jackpot_seed,
        state::{JackpotRound, JackpotStatus},
    },
    litesvm::LiteSVM,
    orao_solana_vrf::state::NetworkState,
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
    svm.add_program(orao_solana_vrf::ID, include_bytes!("fixtures/orao_vrf_v2.so")).unwrap();
    let data = include_bytes!("fixtures/orao_network_state.bin").to_vec();
    let state = NetworkState::try_deserialize(&mut &data[..]).unwrap();
    let net = orao_solana_vrf::network_state_account_address(&orao_solana_vrf::ID);
    svm.set_account(net, Account { lamports: 104_176_000, data, owner: orao_solana_vrf::ID, executable: false, rent_epoch: 0 })
        .unwrap();
    svm.airdrop(&state.config.treasury, SOL).unwrap();
    svm
}

fn treasury(svm: &LiteSVM) -> Pubkey {
    let net = orao_solana_vrf::network_state_account_address(&orao_solana_vrf::ID);
    let acc = svm.get_account(&net).unwrap();
    NetworkState::try_deserialize(&mut &acc.data[..]).unwrap().config.treasury
}

fn funded(svm: &mut LiteSVM, sol: u64) -> Keypair {
    let k = Keypair::new();
    svm.airdrop(&k.pubkey(), sol * SOL).unwrap();
    k
}

fn state_pda() -> Pubkey {
    Pubkey::find_program_address(&[JACKPOT_STATE_SEED], &degenwild::id()).0
}

fn round_pda(id: u64) -> Pubkey {
    Pubkey::find_program_address(&[JACKPOT_ROUND_SEED, &id.to_le_bytes()], &degenwild::id()).0
}

fn send(svm: &mut LiteSVM, ix: Instruction, payer: &Keypair) -> Result<(), String> {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
}

fn set_time(svm: &mut LiteSVM, unix: i64, slot: u64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = unix;
    clock.slot = slot;
    svm.set_sysvar(&clock);
}

fn init(svm: &mut LiteSVM, payer: &Keypair) {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::InitJackpot { mode: 0 }.data(),
        degenwild::accounts::InitJackpot {
            payer: payer.pubkey(),
            jackpot_state: state_pda(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(svm, ix, payer).unwrap();
}

fn enter(svm: &mut LiteSVM, player: &Keypair, amount: u64) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::EnterJackpot { amount, mode: 0 }.data(),
        degenwild::accounts::EnterJackpot {
            player: player.pubkey(),
            jackpot_state: state_pda(),
            round: round_pda(1),
            system_program: system_program::ID,
            pause_state: anchor_lang::prelude::Pubkey::find_program_address(&[degenwild::constants::PAUSE_SEED], &degenwild::id()).0,
        }
        .to_account_metas(None),
    );
    send(svm, ix, player)
}

fn request_address(nonce: u64) -> Pubkey {
    orao_solana_vrf::randomness_account_address(&orao_solana_vrf::ID, &jackpot_seed(&round_pda(1), 1, nonce))
}

fn draw(svm: &mut LiteSVM, drawer: &Keypair, nonce: u64) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::DrawJackpot { mode: 0, nonce }.data(),
        degenwild::accounts::DrawJackpot {
            drawer: drawer.pubkey(),
            jackpot_state: state_pda(),
            round: round_pda(1),
            orao_network_state: orao_solana_vrf::network_state_account_address(&orao_solana_vrf::ID),
            orao_treasury: treasury(svm),
            randomness_request: request_address(nonce),
            orao_program: orao_solana_vrf::ID,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(svm, ix, drawer)
}

/// What an attacker can do: call ORAO's RequestV2 directly with any seed they like.
fn orao_request(svm: &mut LiteSVM, attacker: &Keypair, seed: [u8; 32]) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        orao_solana_vrf::ID,
        &orao_solana_vrf::instruction::RequestV2 { seed }.data(),
        orao_solana_vrf::accounts::RequestV2 {
            payer: attacker.pubkey(),
            network_state: orao_solana_vrf::network_state_account_address(&orao_solana_vrf::ID),
            treasury: treasury(svm),
            request: orao_solana_vrf::randomness_account_address(&orao_solana_vrf::ID, &seed),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(svm, ix, attacker)
}

fn round(svm: &LiteSVM) -> JackpotRound {
    let acc = svm.get_account(&round_pda(1)).unwrap();
    JackpotRound::try_deserialize(&mut &acc.data[..]).unwrap()
}

/// Round 1 with two players and the countdown over.
fn ready() -> LiteSVM {
    let mut svm = svm();
    set_time(&mut svm, 1_000, 10);
    let a = funded(&mut svm, 5);
    let b = funded(&mut svm, 5);
    init(&mut svm, &a);
    enter(&mut svm, &a, SOL).unwrap();
    enter(&mut svm, &b, SOL).unwrap();
    set_time(&mut svm, 1_000 + JACKPOT_COUNTDOWN_SECS, 20);
    svm
}

#[test]
fn draw_creates_the_orao_request_for_the_chosen_nonce() {
    let mut svm = ready();
    let drawer = funded(&mut svm, 1);
    draw(&mut svm, &drawer, 42).unwrap();
    let r = round(&svm);
    assert_eq!(r.status, JackpotStatus::Drawing);
    assert_eq!(r.drawer, drawer.pubkey());
    assert_eq!(r.randomness_seed, jackpot_seed(&round_pda(1), 1, 42));
    assert_eq!(r.randomness_account, request_address(42));
    assert_eq!(svm.get_account(&request_address(42)).unwrap().owner, orao_solana_vrf::ID);
}

#[test]
fn front_running_one_nonce_does_not_freeze_the_round() {
    let mut svm = ready();
    let attacker = funded(&mut svm, 1);
    let drawer = funded(&mut svm, 1);
    // The attacker guesses a nonce and creates that ORAO request first: only that draw attempt fails ...
    orao_request(&mut svm, &attacker, jackpot_seed(&round_pda(1), 1, 7)).unwrap();
    assert!(draw(&mut svm, &drawer, 7).is_err());
    assert_eq!(round(&svm).status, JackpotStatus::Open);
    // ... and a retry with a fresh nonce goes through.
    draw(&mut svm, &drawer, 8).unwrap();
    assert_eq!(round(&svm).status, JackpotStatus::Drawing);
}

#[test]
fn the_old_predictable_seed_no_longer_blocks_the_draw() {
    // The seed before the fix (no nonce). Pre-creating it froze every round; now it is unrelated to any draw.
    let old_seed = Pubkey::find_program_address(
        &[b"degenwild-jackpot-v1", round_pda(1).as_ref(), &1u64.to_le_bytes()],
        &degenwild::id(),
    )
    .0
    .to_bytes();
    let mut svm = ready();
    let attacker = funded(&mut svm, 1);
    let drawer = funded(&mut svm, 1);
    orao_request(&mut svm, &attacker, old_seed).unwrap();
    draw(&mut svm, &drawer, 0).unwrap();
    assert_eq!(round(&svm).status, JackpotStatus::Drawing);
}

#[test]
fn cannot_draw_before_the_countdown_ends() {
    let mut svm = ready();
    set_time(&mut svm, 1_000 + JACKPOT_COUNTDOWN_SECS - 1, 20);
    let drawer = funded(&mut svm, 1);
    assert!(draw(&mut svm, &drawer, 1).is_err());
}

// ---------------------------------------------------------------- player cap (audit F3)

#[test]
fn round_is_capped_so_the_refund_still_fits_one_transaction() {
    assert_eq!(JACKPOT_MAX_PLAYERS, 24);
    let mut svm = svm();
    set_time(&mut svm, 1_000, 10);
    let first = funded(&mut svm, 2);
    init(&mut svm, &first);
    enter(&mut svm, &first, SOL / 10).unwrap();
    // Late joiners keep the countdown from ending in this test: the clock does not move.
    for _ in 1..JACKPOT_MAX_PLAYERS {
        let p = funded(&mut svm, 1);
        enter(&mut svm, &p, SOL / 10).unwrap();
    }
    assert_eq!(round(&svm).entries.len(), JACKPOT_MAX_PLAYERS);
    let extra = funded(&mut svm, 1);
    let err = enter(&mut svm, &extra, SOL / 10).unwrap_err();
    assert!(err.contains("Custom(6019)"), "expected JackpotFull, got {err}");
}
