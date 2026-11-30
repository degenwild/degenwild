// Reads a win straight from its payout transaction (coinflip settle or jackpot settle), so a share card can't be faked.
// Shared by /api/card (the image) and /api/win (the share page X reads).
import { type Address, type Signature, createSolanaRpc } from '@solana/kit';
import { fetchAllUsernames } from '../src/chain.ts';
import { parseEvents } from '../src/history.ts';
import { fetchJackpotEntries } from '../src/jackpotReplay.ts';

const RPC_URL = process.env.FAUCET_RPC_URL ?? 'https://api.devnet.solana.com';
export const SIG = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

export type Win = {
  game: 'coinflip' | 'jackpot';
  winner: Address;
  name: string;
  /** Pot before fees, in lamports (same number the site shows). */
  amount: bigint;
  /** Winner's chance in percent. */
  chance: number;
  landed?: 'HEADS' | 'TAILS';
  round?: bigint;
  whale?: boolean;
};

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const cache = new Map<string, Win | null>();

export async function loadWin(sig: string): Promise<Win | null> {
  if (!SIG.test(sig)) return null;
  if (cache.has(sig)) return cache.get(sig)!;
  const rpc = createSolanaRpc(RPC_URL);
  const tx = await rpc
    .getTransaction(sig as Signature, { encoding: 'json', maxSupportedTransactionVersion: 1, commitment: 'confirmed' })
    .send()
    .catch(() => null);
  if (!tx || tx.meta?.err) return null;
  const { games, jackpots } = parseEvents(tx.meta?.logMessages ?? [], sig as Signature, tx.blockTime === null ? null : Number(tx.blockTime));
  let win: Win | null = null;
  const g = games.find((x) => x.kind === 'settled');
  if (g && g.kind === 'settled') {
    win = { game: 'coinflip', winner: g.winner, name: '', amount: g.payout + g.fee, chance: 50, landed: g.coin ? 'TAILS' : 'HEADS' };
  } else if (jackpots[0]) {
    const j = jackpots[0];
    const entries = await fetchJackpotEntries(rpc as never, j.round).catch(() => []);
    const stake = entries.find((e) => e.player === j.winner)?.amount ?? 0n;
    const chance = j.total > 0n && stake > 0n ? (Number(stake) / Number(j.total)) * 100 : 0;
    win = { game: 'jackpot', winner: j.winner, name: '', amount: j.total, chance, round: j.roundId, whale: j.mode === 'whale' };
  }
  if (win) {
    const names = await fetchAllUsernames(rpc as never).catch(() => new Map<Address, string>());
    win.name = names.get(win.winner) ?? short(win.winner);
  }
  cache.set(sig, win);
  return win;
}

const chanceText = (c: number) => (c < 10 ? c.toFixed(2) : c.toFixed(1)).replace(/\.0+$/, '');
export const solText = (l: bigint) => (Number(l) / 1e9).toFixed(2);

/** The post text, also used as the page title. */
export function winTitle(w: Win): string {
  return w.game === 'jackpot'
    ? `hit the DegenWild jackpot for ${solText(w.amount)} SOL on a ${chanceText(w.chance)}% chance`
    : `won ${solText(w.amount)} SOL on a coinflip battle at DegenWild`;
}
export { chanceText };
