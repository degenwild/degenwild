use anchor_lang::prelude::*;
use anchor_lang::Discriminator;

use crate::{
    constants::{COINFLIP_FEE_BPS, HOLDER_CONFIG_SEED, PLATFORM_CONFIG_SEED, SPL_TOKEN_PROGRAM, TOKEN_2022_PROGRAM},
    error::ErrorCode,
    state::{HolderConfig, PlatformConfig},
};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct HolderSettings {
    pub wild_mint: Pubkey,
    pub min_amount: u64,
    pub fee_bps: u16,
    pub keeper: Pubkey,
    pub enabled: bool,
}

fn apply(cfg: &mut HolderConfig, args: HolderSettings) -> Result<()> {
    require!(args.fee_bps as u64 <= COINFLIP_FEE_BPS, ErrorCode::HolderFeeTooHigh);
    cfg.wild_mint = args.wild_mint;
    cfg.min_amount = args.min_amount;
    cfg.fee_bps = args.fee_bps;
    cfg.keeper = args.keeper;
    cfg.enabled = args.enabled;
    Ok(())
}

#[derive(Accounts)]
pub struct InitHolderConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(seeds = [PLATFORM_CONFIG_SEED], bump = platform_config.bump, has_one = admin)]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(
        init,
        payer = admin,
        space = 8 + HolderConfig::INIT_SPACE,
        seeds = [HOLDER_CONFIG_SEED],
        bump
    )]
    pub holder_config: Account<'info, HolderConfig>,

    pub system_program: Program<'info, System>,
}

pub fn handle_init_holder_config(ctx: Context<InitHolderConfig>, args: HolderSettings) -> Result<()> {
    let cfg = &mut ctx.accounts.holder_config;
    cfg.bump = ctx.bumps.holder_config;
    apply(cfg, args)
}

#[derive(Accounts)]
pub struct UpdateHolderConfig<'info> {
    pub admin: Signer<'info>,

    #[account(seeds = [PLATFORM_CONFIG_SEED], bump = platform_config.bump, has_one = admin)]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(mut, seeds = [HOLDER_CONFIG_SEED], bump = holder_config.bump)]
    pub holder_config: Account<'info, HolderConfig>,
}

pub fn handle_update_holder_config(ctx: Context<UpdateHolderConfig>, args: HolderSettings) -> Result<()> {
    apply(&mut ctx.accounts.holder_config, args)
}

#[derive(Accounts)]
pub struct SetHolderMin<'info> {
    pub signer: Signer<'info>,

    #[account(seeds = [PLATFORM_CONFIG_SEED], bump = platform_config.bump)]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(mut, seeds = [HOLDER_CONFIG_SEED], bump = holder_config.bump)]
    pub holder_config: Account<'info, HolderConfig>,
}

/// The keeper (or admin) moves the minimum so it stays worth ~$150 of $WILD.
pub fn handle_set_holder_min(ctx: Context<SetHolderMin>, min_amount: u64) -> Result<()> {
    let who = ctx.accounts.signer.key();
    require!(
        who == ctx.accounts.holder_config.keeper || who == ctx.accounts.platform_config.admin,
        ErrorCode::HolderKeeperOnly
    );
    ctx.accounts.holder_config.min_amount = min_amount;
    Ok(())
}

// SPL token account layout (same first 165 bytes in Token-2022): mint, owner, amount, …, state at 108.
const TA_LEN: usize = 165;
const TA_STATE_INITIALIZED: u8 = 1;

/// Fee in basis points for this winner: the holder fee if the payout transaction passed the holder
/// config PDA and a $WILD token account owned by the winner with at least `min_amount`; otherwise the
/// normal fee. The extra accounts are optional (old clients keep working and pay the normal fee) and
/// can only lower the fee for the real winner, so whoever settles can't use them to take anything.
pub fn winner_fee_bps(extra: &[AccountInfo], winner: &Pubkey) -> u64 {
    holder_fee(extra, winner).unwrap_or(COINFLIP_FEE_BPS)
}

/// True when `wallet` holds at least the holder minimum of $WILD (same rule as the fee discount: the holder
/// config must exist and be enabled, and `extra` must contain it plus a token account of the mint owned by `wallet`).
pub fn is_holder(extra: &[AccountInfo], wallet: &Pubkey) -> bool {
    holder_fee(extra, wallet).is_some()
}

fn holder_fee(extra: &[AccountInfo], winner: &Pubkey) -> Option<u64> {
    let (cfg_key, _) = Pubkey::find_program_address(&[HOLDER_CONFIG_SEED], &crate::ID);
    let cfg_info = extra.iter().find(|a| a.key == &cfg_key)?;
    if cfg_info.owner != &crate::ID {
        return None;
    }
    let cfg = {
        let data = cfg_info.try_borrow_data().ok()?;
        if data.len() < 8 || &data[..8] != HolderConfig::DISCRIMINATOR {
            return None;
        }
        HolderConfig::try_deserialize(&mut &data[..]).ok()?
    };
    if !cfg.enabled || cfg.min_amount == 0 || cfg.fee_bps as u64 > COINFLIP_FEE_BPS {
        return None;
    }
    let holds = extra.iter().any(|a| {
        if a.owner != &SPL_TOKEN_PROGRAM && a.owner != &TOKEN_2022_PROGRAM {
            return false;
        }
        let Ok(d) = a.try_borrow_data() else { return false };
        d.len() >= TA_LEN
            && d[0..32] == cfg.wild_mint.to_bytes()
            && d[32..64] == winner.to_bytes()
            && d[108] == TA_STATE_INITIALIZED
            && u64::from_le_bytes(d[64..72].try_into().unwrap()) >= cfg.min_amount
    });
    holds.then_some(cfg.fee_bps as u64)
}
