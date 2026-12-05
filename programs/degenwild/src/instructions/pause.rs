//! Emergency pause for new play. Only the platform admin can flip it. While paused, create_battle, join_battle and
//! enter_jackpot fail; everything that finishes or returns money (cancel, settle, refund, leave, draw) keeps working,
//! so a pause can never trap a stake. The pause PDA is created on first use; until then the platform is not paused.
use anchor_lang::prelude::*;

use crate::{
    constants::{PAUSE_SEED, PLATFORM_CONFIG_SEED},
    error::ErrorCode,
    state::{PauseState, PlatformConfig},
};

#[derive(Accounts)]
pub struct SetPaused<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(seeds = [PLATFORM_CONFIG_SEED], bump = platform_config.bump, has_one = admin)]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(init_if_needed, payer = admin, space = 8 + PauseState::INIT_SPACE, seeds = [PAUSE_SEED], bump)]
    pub pause_state: Account<'info, PauseState>,

    pub system_program: Program<'info, System>,
}

pub fn handle_set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
    let p = &mut ctx.accounts.pause_state;
    p.paused = paused;
    p.bump = ctx.bumps.pause_state;
    Ok(())
}

/// Fails with PlatformPaused when the pause PDA exists and says paused. The account's address is checked by the
/// `seeds` constraint in each instruction; an empty (never created) account means not paused.
pub fn require_not_paused(pause: &AccountInfo) -> Result<()> {
    if pause.data_is_empty() {
        return Ok(());
    }
    require_keys_eq!(*pause.owner, crate::ID, ErrorCode::PlatformPaused);
    let state = PauseState::try_deserialize(&mut &pause.try_borrow_data()?[..])?;
    require!(!state.paused, ErrorCode::PlatformPaused);
    Ok(())
}
