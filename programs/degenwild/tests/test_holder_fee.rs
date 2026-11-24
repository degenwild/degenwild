//! $WILD holder fee: a winner holding enough $WILD pays 2.5% instead of 3.5%, only when they win,
//! and only when the payout transaction passes the holder config + their token account.

use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::instruction::{AccountMeta, Instruction},
        AccountSerialize, InstructionData, Space, ToAccountMetas,
    },
    degenwild::{
        constants::{HOLDER_CONFIG_SEED, PLATFORM_CONFIG_SEED, SPL_TOKEN_PROGRAM, TOKEN_2022_PROGRAM},
        instructions::HolderSettings,
        state::{Battle, BattleStatus, HolderConfig, PlatformConfig},
    },
    litesvm::LiteSVM,
    orao_solana_vrf::state::{FulfilledRequest, RandomnessV2, RequestAccount},
    solana_account::Account,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const STAKE: u64 = 1_000_000_000; // 2 SOL pot
const POT: u64 = 2 * STAKE;
const NORMAL_FEE: u64 = 70_000_000; // 3.5%
const HOLDER_FEE: u64 = 50_000_000; // 2.5%
const SEED: [u8; 32] = [9u8; 32];
const MIN: u64 = 1_000_000_000_000; // 1M tokens with 6 decimals

struct Env {
    svm: LiteSVM,
    caller: Keypair,
    admin: Keypair,
    keeper: Keypair,
    creator: Pubkey, // wins: randomness byte 0 = heads = creator's side
    opponent: Pubkey,
    treasury: Pubkey,
    battle: Pubkey,
    request: Pubkey,
    config: Pubkey,
    holder_config: Pubkey,
    mint: Pubkey,
}

fn key() -> Pubkey {
    Keypair::new().pubkey()
}

fn account_with<T: AccountSerialize>(state: &T, lamports: u64, owner: Pubkey, min_len: usize) -> Account {
    let mut data = Vec::new();
    state.try_serialize(&mut data).unwrap();
    if data.len() < min_len {
        data.resize(min_len, 0);
    }
    Account { lamports, data, owner, executable: false, rent_epoch: 0 }
}

/// A raw SPL token account (165 bytes): mint, owner, amount, state = initialized.
fn token_account(mint: Pubkey, owner: Pubkey, amount: u64, program: Pubkey) -> Account {
    let mut data = vec![0u8; 165];
    data[0..32].copy_from_slice(mint.as_ref());
    data[32..64].copy_from_slice(owner.as_ref());
    data[64..72].copy_from_slice(&amount.to_le_bytes());
    data[108] = 1;
    Account { lamports: 2_039_280, data, owner: program, executable: false, rent_epoch: 0 }
}

fn setup() -> Env {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/degenwild.so"));
    svm.add_program(degenwild::id(), bytes).unwrap();

    let caller = Keypair::new();
    let admin = Keypair::new();
    let keeper = Keypair::new();
    for k in [&caller, &admin, &keeper] {
        svm.airdrop(&k.pubkey(), 1_000_000_000).unwrap();
    }
    let creator = key();
    let opponent = key();
    let treasury = key();
    let mint = key();

    let (battle, bump) = Pubkey::find_program_address(
        &[degenwild::constants::BATTLE_SEED, creator.as_ref(), &1u64.to_le_bytes()],
        &degenwild::id(),
    );
    let (request, _) = Pubkey::find_program_address(&[b"orao-vrf-randomness-request", &SEED], &orao_solana_vrf::ID);
    let (config, config_bump) = Pubkey::find_program_address(&[PLATFORM_CONFIG_SEED], &degenwild::id());
    let (holder_config, _) = Pubkey::find_program_address(&[HOLDER_CONFIG_SEED], &degenwild::id());

    let b = Battle {
        creator,
        opponent: Some(opponent),
        amount: STAKE,
        battle_id: 1,
        status: BattleStatus::RandomnessPending,
        randomness_seed: SEED,
        randomness_account: request,
        winner: None,
        creator_side: 0,
        joined_slot: 0,
        bump,
    };
    let len = 8 + Battle::INIT_SPACE;
    let rent = svm.minimum_balance_for_rent_exemption(len);
    svm.set_account(battle, account_with(&b, rent + POT, degenwild::id(), len)).unwrap();

    let cfg = PlatformConfig {
        admin: admin.pubkey(),
        treasury,
        coinflip_fee_bps: degenwild::constants::COINFLIP_FEE_BPS as u16,
        bump: config_bump,
    };
    svm.set_account(config, account_with(&cfg, 10_000_000, degenwild::id(), 8 + PlatformConfig::INIT_SPACE))
        .unwrap();

    let orao = RandomnessV2 {
        request: RequestAccount::Fulfilled(FulfilledRequest { client: opponent, seed: SEED, randomness: [0u8; 64] }),
    };
    svm.set_account(request, account_with(&orao, 10_000_000, orao_solana_vrf::ID, 0)).unwrap();

    Env { svm, caller, admin, keeper, creator, opponent, treasury, battle, request, config, holder_config, mint }
}

fn send(env: &mut Env, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
    let blockhash = env.svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&signers[0].pubkey()), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
    env.svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
}

fn args(env: &Env, enabled: bool, fee_bps: u16) -> HolderSettings {
    HolderSettings { wild_mint: env.mint, min_amount: MIN, fee_bps, keeper: env.keeper.pubkey(), enabled }
}

fn init_holder(env: &mut Env, signer: &Keypair, a: HolderSettings) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::InitHolderConfig { args: a }.data(),
        degenwild::accounts::InitHolderConfig {
            admin: signer.pubkey(),
            platform_config: env.config,
            holder_config: env.holder_config,
            system_program: anchor_lang::solana_program::system_program::ID,
        }
        .to_account_metas(None),
    );
    let s = signer.insecure_clone();
    send(env, ix, &[&s])
}

fn set_min(env: &mut Env, signer: &Keypair, min: u64) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        degenwild::id(),
        &degenwild::instruction::SetHolderMin { min_amount: min }.data(),
        degenwild::accounts::SetHolderMin {
            signer: signer.pubkey(),
            platform_config: env.config,
            holder_config: env.holder_config,
        }
        .to_account_metas(None),
    );
    let s = signer.insecure_clone();
    send(env, ix, &[&s])
}

/// Settles with the given extra (read-only) accounts after the normal ones; returns the treasury's fee.
fn settle_with(env: &mut Env, extra: &[Pubkey]) -> u64 {
    let mut metas = degenwild::accounts::SettleBattle {
        battle: env.battle,
        creator: env.creator,
        opponent: env.opponent,
        randomness_request: env.request,
        platform_config: env.config,
        treasury: env.treasury,
    }
    .to_account_metas(None);
    metas.extend(extra.iter().map(|k| AccountMeta::new_readonly(*k, false)));
    let ix = Instruction::new_with_bytes(degenwild::id(), &degenwild::instruction::SettleBattle {}.data(), metas);
    let before_t = env.svm.get_account(&env.treasury).map(|a| a.lamports).unwrap_or(0);
    let before_w = env.svm.get_account(&env.creator).map(|a| a.lamports).unwrap_or(0);
    let c = env.caller.insecure_clone();
    send(env, ix, &[&c]).expect("settle");
    let fee = env.svm.get_account(&env.treasury).unwrap().lamports - before_t;
    let won = env.svm.get_account(&env.creator).unwrap().lamports - before_w;
    // winner also gets the battle's rent back (creator), so check payout + fee = pot via the fee only
    assert!(won >= POT - fee);
    fee
}

fn holder_setup(enabled: bool) -> Env {
    let mut env = setup();
    let admin = env.admin.insecure_clone();
    let a = args(&env, enabled, 250);
    init_holder(&mut env, &admin, a).unwrap();
    env
}

fn give_tokens(env: &mut Env, owner: Pubkey, amount: u64, mint: Pubkey, program: Pubkey) -> Pubkey {
    let ta = key();
    env.svm.set_account(ta, token_account(mint, owner, amount, program)).unwrap();
    ta
}

#[test]
fn holder_who_wins_pays_2_5_percent() {
    let mut env = holder_setup(true);
    let (creator, mint) = (env.creator, env.mint);
    let ta = give_tokens(&mut env, creator, MIN, mint, SPL_TOKEN_PROGRAM);
    let hc = env.holder_config;
    assert_eq!(settle_with(&mut env, &[hc, ta]), HOLDER_FEE);
}

#[test]
fn token_2022_accounts_count_too() {
    let mut env = holder_setup(true);
    let (creator, mint) = (env.creator, env.mint);
    let ta = give_tokens(&mut env, creator, MIN * 3, mint, TOKEN_2022_PROGRAM);
    let hc = env.holder_config;
    assert_eq!(settle_with(&mut env, &[hc, ta]), HOLDER_FEE);
}

#[test]
fn without_the_extra_accounts_the_normal_fee_applies() {
    let mut env = holder_setup(true);
    assert_eq!(settle_with(&mut env, &[]), NORMAL_FEE);
}

#[test]
fn below_the_minimum_pays_the_normal_fee() {
    let mut env = holder_setup(true);
    let (creator, mint) = (env.creator, env.mint);
    let ta = give_tokens(&mut env, creator, MIN - 1, mint, SPL_TOKEN_PROGRAM);
    let hc = env.holder_config;
    assert_eq!(settle_with(&mut env, &[hc, ta]), NORMAL_FEE);
}

#[test]
fn only_the_winners_own_tokens_count() {
    // The loser holds plenty: the winner still pays the normal fee.
    let mut env = holder_setup(true);
    let (opponent, mint) = (env.opponent, env.mint);
    let ta = give_tokens(&mut env, opponent, MIN * 10, mint, SPL_TOKEN_PROGRAM);
    let hc = env.holder_config;
    assert_eq!(settle_with(&mut env, &[hc, ta]), NORMAL_FEE);
}

#[test]
fn other_mints_and_fake_accounts_do_not_count() {
    let mut env = holder_setup(true);
    let creator = env.creator;
    let wrong_mint = give_tokens(&mut env, creator, MIN, key(), SPL_TOKEN_PROGRAM);
    let mint = env.mint;
    let fake = give_tokens(&mut env, creator, MIN, mint, key()); // not owned by a token program
    let hc = env.holder_config;
    assert_eq!(settle_with(&mut env, &[hc, wrong_mint, fake]), NORMAL_FEE);
}

#[test]
fn disabled_config_means_normal_fee() {
    let mut env = holder_setup(false);
    let (creator, mint) = (env.creator, env.mint);
    let ta = give_tokens(&mut env, creator, MIN, mint, SPL_TOKEN_PROGRAM);
    let hc = env.holder_config;
    assert_eq!(settle_with(&mut env, &[hc, ta]), NORMAL_FEE);
}

#[test]
fn only_admin_can_create_the_config_and_fee_is_capped() {
    let mut env = setup();
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    let a = args(&env, true, 250);
    assert!(init_holder(&mut env, &stranger, a).is_err());
    let admin = env.admin.insecure_clone();
    let too_high = args(&env, true, 400);
    assert!(init_holder(&mut env, &admin, too_high).is_err());
    let ok = args(&env, true, 250);
    assert!(init_holder(&mut env, &admin, ok).is_ok());
}

#[test]
fn keeper_and_admin_can_move_the_minimum_nobody_else() {
    let mut env = holder_setup(true);
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    assert!(set_min(&mut env, &stranger, 1).is_err());
    let keeper = env.keeper.insecure_clone();
    assert!(set_min(&mut env, &keeper, 5).is_ok());
    let admin = env.admin.insecure_clone();
    assert!(set_min(&mut env, &admin, 6).is_ok());

    let acc = env.svm.get_account(&env.holder_config).unwrap();
    let cfg: HolderConfig = anchor_lang::AccountDeserialize::try_deserialize(&mut &acc.data[..]).unwrap();
    assert_eq!(cfg.min_amount, 6);
}
