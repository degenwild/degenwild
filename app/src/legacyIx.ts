// Instruction discriminators of the old separate Whale jackpot instructions (before the Degen/Whale merge, Dec 2026).
// Devnet history still contains them, so replays and history keep recognising both. Amount stays at data offset 8.
export const LEGACY_ENTER_WHALE_JACKPOT_DISCRIMINATOR = new Uint8Array([55, 83, 152, 210, 117, 254, 212, 245]);
export const LEGACY_LEAVE_WHALE_JACKPOT_DISCRIMINATOR = new Uint8Array([17, 10, 235, 119, 106, 241, 175, 153]);
