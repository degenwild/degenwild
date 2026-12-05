// Rebuilds who was in a finished jackpot round, and with how much, from the round's transactions.
// The round account is closed after payout, so the entries only live on in its history:
// every enter_jackpot / enter_whale_jackpot (player = account 0, amount = u64 after the discriminator) adds to an entry,
// and leave_jackpot (only possible when alone) empties the round again.
// The draw_jackpot call also carries the drawer's nonce (mode u8 + nonce u64 after the discriminator), which is part
// of the ORAO seed; draws before the nonce upgrade have no nonce bytes.
import { type Address, type Signature, getBase58Encoder, getU64Decoder } from '@solana/kit';
import type { AppClient } from './client';
import { withRetry } from './rpcRetry';
import {
  DEGENWILD_PROGRAM_ADDRESS,
  DRAW_JACKPOT_DISCRIMINATOR,
  ENTER_JACKPOT_DISCRIMINATOR,
  LEAVE_JACKPOT_DISCRIMINATOR,
} from './generated';
import { LEGACY_ENTER_WHALE_JACKPOT_DISCRIMINATOR, LEGACY_LEAVE_WHALE_JACKPOT_DISCRIMINATOR } from './legacyIx';

type Rpc = AppClient['rpc'];
export type ReplayEntry = { player: Address; amount: bigint };

const b58 = getBase58Encoder();
const u64 = getU64Decoder();
const same = (a: Uint8Array, d: ArrayLike<number>) => d.length <= a.length && Array.from(d).every((x, i) => a[i] === x);

type Replay = { entries: ReplayEntry[]; drawNonce: bigint | null; incomplete: boolean };
const cache = new Map<string, Promise<Replay>>();

export async function fetchJackpotEntries(rpc: Rpc, round: Address): Promise<ReplayEntry[]> {
  return (await replay(rpc, round)).entries;
}

/** The nonce of the round's draw, or null for rounds drawn before the nonce upgrade (old seed without it). */
export async function fetchJackpotDrawNonce(rpc: Rpc, round: Address): Promise<bigint | null> {
  return (await replay(rpc, round)).drawNonce;
}

function replay(rpc: Rpc, round: Address): Promise<Replay> {
  let hit = cache.get(round);
  if (!hit) {
    hit = load(rpc, round);
    cache.set(round, hit);
    // Keep only complete answers: a transaction that still failed after retries means the next look loads again.
    hit.then((r) => r.incomplete && cache.delete(round), () => cache.delete(round));
  }
  return hit;
}

async function load(rpc: Rpc, round: Address): Promise<Replay> {
  const sigs = await withRetry(() => rpc.getSignaturesForAddress(round, { limit: 200, commitment: 'confirmed' }).send());
  const ok = sigs.filter((s) => s.err === null).reverse(); // oldest first
  const txs: (Awaited<ReturnType<typeof getTx>> | null)[] = [];
  for (let i = 0; i < ok.length; i += 6) {
    txs.push(...(await Promise.all(ok.slice(i, i + 6).map((s) => getTx(rpc, s.signature).catch(() => null)))));
  }

  let entries: ReplayEntry[] = [];
  let drawNonce: bigint | null = null;
  for (const tx of txs) {
    if (!tx) continue;
    const msg = tx.transaction.message;
    const keys: string[] = [
      ...msg.accountKeys,
      ...(tx.meta?.loadedAddresses?.writable ?? []),
      ...(tx.meta?.loadedAddresses?.readonly ?? []),
    ];
    for (const ix of msg.instructions) {
      if (keys[ix.programIdIndex] !== DEGENWILD_PROGRAM_ADDRESS) continue;
      const data = new Uint8Array(b58.encode(ix.data));
      if (same(data, ENTER_JACKPOT_DISCRIMINATOR) || same(data, LEGACY_ENTER_WHALE_JACKPOT_DISCRIMINATOR)) {
        const player = keys[ix.accounts[0]] as Address;
        const amount = u64.decode(data, 8);
        const e = entries.find((x) => x.player === player);
        if (e) e.amount += amount;
        else entries.push({ player, amount });
      } else if (same(data, LEAVE_JACKPOT_DISCRIMINATOR) || same(data, LEGACY_LEAVE_WHALE_JACKPOT_DISCRIMINATOR)) {
        entries = [];
      } else if (same(data, DRAW_JACKPOT_DISCRIMINATOR)) {
        drawNonce = data.length >= 17 ? u64.decode(data, 9) : null;
      }
    }
  }
  return { entries, drawNonce, incomplete: txs.some((t) => !t) };
}

function getTx(rpc: Rpc, signature: Signature) {
  return withRetry(() => rpc
    .getTransaction(signature, { maxSupportedTransactionVersion: 1, encoding: 'json', commitment: 'confirmed' })
    .send()
    .then((t) => {
      if (!t) throw new Error('missing');
      return t;
    }));
}
