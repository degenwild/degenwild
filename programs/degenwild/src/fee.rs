use crate::constants::COINFLIP_FEE_BPS;

/// Returns (platform_fee, winner_payout) in lamports.
/// The fee is calculated from the entire pot.
pub fn calculate_coinflip_fee(pot: u64) -> Option<(u64, u64)> {
    calculate_fee(pot, COINFLIP_FEE_BPS)
}

/// Same as `calculate_coinflip_fee` with a given fee in basis points (e.g. the $WILD holder fee).
pub fn calculate_fee(pot: u64, fee_bps: u64) -> Option<(u64, u64)> {
    let fee = (pot as u128)
        .checked_mul(fee_bps as u128)?
        .checked_div(10_000)?;

    let fee = u64::try_from(fee).ok()?;
    let payout = pot.checked_sub(fee)?;

    Some((fee, payout))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calculates_3_5_percent_fee_from_entire_pot() {
        let pot = 2_000_000_000; // 2 SOL

        let (fee, payout) = calculate_coinflip_fee(pot).unwrap();

        assert_eq!(fee, 70_000_000); // 0.07 SOL
        assert_eq!(payout, 1_930_000_000); // 1.93 SOL
    }

    #[test]
    fn handles_small_pots_with_integer_rounding() {
        let (fee, payout) = calculate_coinflip_fee(1).unwrap();

        assert_eq!(fee, 0);
        assert_eq!(payout, 1);
    }

    #[test]
    fn fee_and_payout_always_add_up_to_the_pot() {
        let pot = 123_456_789;

        let (fee, payout) = calculate_coinflip_fee(pot).unwrap();

        assert_eq!(fee + payout, pot);
    }

    #[test]
    fn no_lamport_is_lost_and_nothing_overflows_at_either_rate() {
        // Normal (3.5%) and $WILD holder (2.5%) fee, from dust up to the largest possible pot.
        for bps in [0, 250, COINFLIP_FEE_BPS] {
            for pot in [0, 1, 28, 29, 39, 40, 9_999, 10_001, 100_000_000, 1_200_000_000_000, u64::MAX] {
                let (fee, payout) = calculate_fee(pot, bps).unwrap();
                // Rounded down, so any fraction of a lamport stays with the winner.
                assert_eq!(fee as u128, pot as u128 * bps as u128 / 10_000);
                assert_eq!(fee.checked_add(payout), Some(pot));
            }
        }
        // A fee above 100% is refused instead of wrapping.
        assert_eq!(calculate_fee(1_000, 20_000), None);
        assert_eq!(calculate_fee(u64::MAX, u64::MAX), None);
    }
}
