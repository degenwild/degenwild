//! Joins through a CPI into ORAO VRF (tests/fixtures/orao_vrf_v2.so: the orao-solana-vrf 0.8.1 crate built for SBPF v2,
//! same accounts + `init` of the request PDA, stub handlers; see test_jackpot_draw.rs).
//! The coinflip seed used to be battle + id + opponent: known in advance, so anyone could pre-create the ORAO request
//! for a given joiner (e.g. Degen Bot) and that wallet could never join. The joiner now adds a nonce.
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    degenwild::{
        constants::BATTLE_SEED,
        state::{Battle, BattleStatus},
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
const STAKE: u64 = 100_000_000;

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

fn funded(svm: &mut LiteSVM) -> Keypair {
    let k = Keypair::new();
    svm.airdrop(&k.pubkey(), SOL).unwrap();
    k
}

fn send(svm: &mut LiteSVM, ix: Instruction, payer: &Keypair) -> Result<(), String> {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
}

fn battle_pda(creator: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[BATTLE_SEED, creator.as_ref(), &1u64.to_le_bytes()], &degenwild::id()).0
}

fn create(svm: &mut LiteSVM, creator: &Keypair) -> Pubkey {
    let battle = battle_pda(&creator.pubkey());
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::CreateBattle { battle_id: 1, amount: STAKE, creator_side: 0 }.data(),
        degenwild::accounts::CreateBattle { creator: creator.pubkey(), battle, system_program: system_program::ID }
            .to_account_metas(None),
    );
    send(svm, ix, creator).unwrap();
    battle
}

/// Mirrors the seed in join_battle.rs.
fn seed(battle: &Pubkey, opponent: &Pubkey, nonce: Option<u64>) -> [u8; 32] {
    let id = 1u64.to_le_bytes();
    let n = nonce.map(|n| n.to_le_bytes());
    let mut seeds: Vec<&[u8]> = vec![b"degenwild-coinflip-v1", battle.as_ref(), &id, opponent.as_ref()];
    if let Some(n) = &n {
        seeds.push(n);
    }
    Pubkey::find_program_address(&seeds, &degenwild::id()).0.to_bytes()
}

fn join(svm: &mut LiteSVM, opponent: &Keypair, battle: Pubkey, amount: u64, nonce: u64) -> Result<(), String> {
    let request = orao_solana_vrf::randomness_account_address(
        &orao_solana_vrf::ID,
        &seed(&battle, &opponent.pubkey(), Some(nonce)),
    );
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::JoinBattle { amount, nonce }.data(),
        degenwild::accounts::JoinBattle {
            opponent: opponent.pubkey(),
            battle,
            orao_network_state: orao_solana_vrf::network_state_account_address(&orao_solana_vrf::ID),
            orao_treasury: treasury(svm),
            randomness_request: request,
            orao_program: orao_solana_vrf::ID,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(svm, ix, opponent)
}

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

fn battle(svm: &LiteSVM, key: &Pubkey) -> Battle {
    Battle::try_deserialize(&mut &svm.get_account(key).unwrap().data[..]).unwrap()
}

#[test]
fn join_escrows_the_stake_and_requests_randomness_for_the_nonce() {
    let mut svm = svm();
    let (creator, opponent) = (funded(&mut svm), funded(&mut svm));
    let key = create(&mut svm, &creator);
    let before = svm.get_account(&key).unwrap().lamports;
    join(&mut svm, &opponent, key, STAKE, 42).unwrap();
    let b = battle(&svm, &key);
    assert_eq!(b.status, BattleStatus::RandomnessPending);
    assert_eq!(b.opponent, Some(opponent.pubkey()));
    assert_eq!(b.randomness_seed, seed(&key, &opponent.pubkey(), Some(42)));
    assert_eq!(svm.get_account(&key).unwrap().lamports, before + STAKE);
    assert_eq!(svm.get_account(&b.randomness_account).unwrap().owner, orao_solana_vrf::ID);
}

#[test]
fn front_running_one_nonce_does_not_lock_the_joiner_out() {
    let mut svm = svm();
    let (creator, house, attacker) = (funded(&mut svm), funded(&mut svm), funded(&mut svm));
    let key = create(&mut svm, &creator);
    orao_request(&mut svm, &attacker, seed(&key, &house.pubkey(), Some(7))).unwrap();
    assert!(join(&mut svm, &house, key, STAKE, 7).is_err());
    assert_eq!(battle(&svm, &key).status, BattleStatus::Open);
    join(&mut svm, &house, key, STAKE, 8).unwrap();
    assert_eq!(battle(&svm, &key).status, BattleStatus::RandomnessPending);
}

#[test]
fn the_old_predictable_seed_no_longer_blocks_a_join() {
    let mut svm = svm();
    let (creator, house, attacker) = (funded(&mut svm), funded(&mut svm), funded(&mut svm));
    let key = create(&mut svm, &creator);
    orao_request(&mut svm, &attacker, seed(&key, &house.pubkey(), None)).unwrap();
    join(&mut svm, &house, key, STAKE, 0).unwrap();
}

#[test]
fn join_rejects_wrong_stake_creator_and_second_opponent() {
    let mut svm = svm();
    let (creator, a, b) = (funded(&mut svm), funded(&mut svm), funded(&mut svm));
    let key = create(&mut svm, &creator);
    assert!(join(&mut svm, &a, key, STAKE + 1, 1).is_err(), "wrong stake");
    assert!(join(&mut svm, &creator, key, STAKE, 1).is_err(), "creator can't join own battle");
    join(&mut svm, &a, key, STAKE, 1).unwrap();
    assert!(join(&mut svm, &b, key, STAKE, 2).is_err(), "second opponent");
}
