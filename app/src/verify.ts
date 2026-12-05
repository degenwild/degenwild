// "Provably fair" check, run entirely in the player's browser against on-chain data.
//
// ORAO VRF: the game's program asks ORAO for randomness with a seed that the program derives from the game.
// Each ORAO fulfillment authority answers with an ed25519 signature of that seed (deterministic, so an
// authority can't pick a "nicer" answer) and emits it as a `Response` event. Once 2/3 of the authorities
// listed in ORAO's on-chain network config have answered, the final randomness = XOR of their answers.
// The game's winner then follows from that randomness by the rules in the program.
import {
  type Address,
  type Signature,
  type SignatureBytes,
  getAddressDecoder,
  getBase58Encoder,
  getProgramDerivedAddress,
  getPublicKeyFromAddress,
  getU64Decoder,
  verifySignature,
} from '@solana/kit';
import type { AppClient } from './client';
import { type BattleView, jackpotOraoSeed, jackpotWinner, joinSeed, opponentOf } from './chain';
import { ORAO_VRF_PROGRAM } from './config';
import { CREATE_BATTLE_DISCRIMINATOR, DEGENWILD_PROGRAM_ADDRESS, JOIN_BATTLE_DISCRIMINATOR, getCreateBattleInstructionDataDecoder } from './generated';
import type { JackpotResult } from './history';
import { fetchJackpotDrawNonce, fetchJackpotEntries } from './jackpotReplay';
import { withRetry } from './rpcRetry';

type Rpc = AppClient['rpc'];

export type VerifyStep = { label: string; ok: boolean; detail?: string };
export type VerifyReport = {
  ok: boolean;
  steps: VerifyStep[];
  randomnessAccount?: Address;
  seedHex?: string;
  randomnessHex?: string;
  /** Transactions in which ORAO authorities answered. */
  responseTxs: Signature[];
};

const utf8 = new TextEncoder();
const addrDec = getAddressDecoder();
const b58 = getBase58Encoder();
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

let responseDisc: Promise<Uint8Array> | null = null;
/** Anchor event discriminator: sha256("event:Response")[0..8]. */
function getResponseDisc() {
  responseDisc ??= crypto.subtle
    .digest('SHA-256', utf8.encode('event:Response'))
    .then((h) => new Uint8Array(h).slice(0, 8));
  return responseDisc;
}

function getTx(rpc: Rpc, signature: Signature) {
  return withRetry(() =>
    rpc.getTransaction(signature, { maxSupportedTransactionVersion: 1, encoding: 'json', commitment: 'confirmed' }).send(),
  );
}

/** ORAO NetworkState: disc(8), authority(32), treasury(32), request_fee(8), fulfillment_authorities: Vec<Pubkey>. */
async function fetchOraoAuthorities(rpc: Rpc): Promise<Address[]> {
  const [ns] = await getProgramDerivedAddress({
    programAddress: ORAO_VRF_PROGRAM,
    seeds: [utf8.encode('orao-vrf-network-configuration')],
  });
  const acc = await rpc.getAccountInfo(ns, { encoding: 'base64', commitment: 'confirmed' }).send();
  if (!acc.value || acc.value.owner !== ORAO_VRF_PROGRAM) throw new Error('ORAO network config not found');
  const d = b64(acc.value.data[0]);
  const n = new DataView(d.buffer).getUint32(80, true);
  return Array.from({ length: n }, (_, i) => addrDec.decode(d.subarray(84 + 32 * i, 116 + 32 * i)));
}

/** Checks the ORAO randomness for `seed` end to end. Returns the 64 random bytes when every check passes. */
async function verifyOrao(rpc: Rpc, seed: Uint8Array, steps: VerifyStep[], report: VerifyReport): Promise<Uint8Array | null> {
  const [account] = await getProgramDerivedAddress({
    programAddress: ORAO_VRF_PROGRAM,
    seeds: [utf8.encode('orao-vrf-randomness-request'), seed],
  });
  report.randomnessAccount = account;
  report.seedHex = hex(seed);

  // 1. The randomness account: owned by ORAO, fulfilled, for this exact seed.
  const acc = await withRetry(() => rpc.getAccountInfo(account, { encoding: 'base64', commitment: 'confirmed' }).send());
  const d = acc.value && acc.value.owner === ORAO_VRF_PROGRAM ? b64(acc.value.data[0]) : null;
  const fulfilled = !!d && d[8] === 1 && eq(d.subarray(41, 73), seed);
  steps.push({
    label: 'ORAO randomness account found and fulfilled for this game',
    ok: fulfilled,
    detail: d ? (d[8] === 1 ? short(account) : 'still waiting for ORAO') : 'account not found',
  });
  if (!d || !fulfilled) return null;
  const randomness = d.slice(73, 137);
  report.randomnessHex = hex(randomness);

  // 2. ORAO's authorities, from ORAO's own on-chain config.
  const authorities = await fetchOraoAuthorities(rpc);
  const quorum = Math.floor((authorities.length * 2) / 3) + 1;

  // 3. Every authority answer for this seed, from the account's transaction history.
  const disc = await getResponseDisc();
  const sigs = await withRetry(() => rpc.getSignaturesForAddress(account, { limit: 50, commitment: 'confirmed' }).send());
  const answers = new Map<Address, Uint8Array>();
  let badSig = 0;
  let missed = 0; // transactions the RPC still refused after retries (rate limit)
  for (const s of sigs.filter((x) => x.err === null)) {
    const tx = await getTx(rpc, s.signature).catch(() => null);
    if (!tx) missed++;
    let used = false;
    for (const line of tx?.meta?.logMessages ?? []) {
      if (!line.startsWith('Program data: ')) continue;
      const ev = b64(line.slice(14));
      if (ev.length < 136 || !eq(ev.subarray(0, 8), disc) || !eq(ev.subarray(8, 40), seed)) continue;
      const authority = addrDec.decode(ev.subarray(40, 72));
      const answer = ev.slice(72, 136);
      if (!authorities.includes(authority) || answers.has(authority)) continue;
      // 4. The answer must be the authority's ed25519 signature of the seed.
      const key = await getPublicKeyFromAddress(authority);
      if (await verifySignature(key, answer as SignatureBytes, seed)) {
        answers.set(authority, answer);
        used = true;
      } else badSig++;
    }
    if (used) report.responseTxs.push(s.signature);
  }
  steps.push({
    label: `Signed by ORAO: ${answers.size} of ${authorities.length} authorities (need ${quorum})`,
    ok: answers.size >= quorum && badSig === 0,
    detail: badSig
      ? `${badSig} invalid signature(s)`
      : answers.size < quorum && missed
        ? `the network is busy: ${missed} transaction(s) could not be loaded, try again in a minute`
        : 'every signature checks out (ed25519)',
  });

  // 5. Final randomness = XOR of the answers.
  const x = new Uint8Array(64);
  for (const a of answers.values()) for (let i = 0; i < 64; i++) x[i] ^= a[i];
  const xorOk = eq(x, randomness);
  steps.push({ label: 'Final randomness = the signatures combined (XOR)', ok: xorOk });
  return answers.size >= quorum && badSig === 0 && xorOk ? randomness : null;
}

const finish = (report: VerifyReport) => ({ ...report, ok: report.steps.length > 0 && report.steps.every((s) => s.ok) });

/** From the battle's history (the account is closed after payout): the side the creator picked (create_battle) and
 *  the joiner's nonce (join_battle: amount u64 + nonce u64 after the discriminator; none before the nonce upgrade). */
async function fetchBattleArgs(rpc: Rpc, battle: Address): Promise<{ side: number | null; joinNonce: bigint | null }> {
  const out: { side: number | null; joinNonce: bigint | null } = { side: null, joinNonce: null };
  const sigs = await withRetry(() => rpc.getSignaturesForAddress(battle, { limit: 50, commitment: 'confirmed' }).send());
  for (const s of sigs.filter((x) => x.err === null).reverse()) {
    const tx = await getTx(rpc, s.signature).catch(() => null);
    if (!tx) continue;
    const msg = tx.transaction.message;
    const keys: string[] = [...msg.accountKeys, ...(tx.meta?.loadedAddresses?.writable ?? []), ...(tx.meta?.loadedAddresses?.readonly ?? [])];
    for (const ix of msg.instructions) {
      if (keys[ix.programIdIndex] !== DEGENWILD_PROGRAM_ADDRESS) continue;
      const data = new Uint8Array(b58.encode(ix.data));
      if (data.length >= 8 && eq(data.subarray(0, 8), new Uint8Array(CREATE_BATTLE_DISCRIMINATOR))) {
        out.side = getCreateBattleInstructionDataDecoder().decode(data).creatorSide;
      } else if (data.length >= 8 && eq(data.subarray(0, 8), new Uint8Array(JOIN_BATTLE_DISCRIMINATOR))) {
        out.joinNonce = data.length >= 24 ? getU64Decoder().decode(data, 16) : null;
      }
    }
  }
  return out;
}

const SIDE = ['Heads', 'Tails'];

/** `shown`: the winner on screen, used while the payout hasn't settled yet (live games). */
export async function verifyCoinflip(rpc: Rpc, b: BattleView, shown?: Address | null): Promise<VerifyReport> {
  const report: VerifyReport = { ok: false, steps: [], responseTxs: [] };
  const steps = report.steps;
  const opponent = opponentOf(b);
  const paid = b.winner.__option === 'Some' ? b.winner.value : null;
  const winner = paid ?? shown ?? null;
  if (!opponent || !winner) {
    steps.push({ label: 'Game has a result', ok: false, detail: 'not settled yet' });
    return finish(report);
  }
  // Seed: mirrors join_battle.rs (battle, id, opponent and the joiner's nonce), fixed at join, before anyone knows
  // the result. The nonce comes from the join transaction; games joined before the nonce upgrade have none.
  const args = await fetchBattleArgs(rpc, b.address).catch(() => ({ side: null, joinNonce: null }));
  const rnd = await verifyOrao(rpc, await joinSeed(b, opponent, args.joinNonce), steps, report);
  if (!rnd) return finish(report);

  const coin = rnd[0] & 1;
  const side = args.side;
  if (side === null) {
    steps.push({ label: 'Creator’s side found', ok: false, detail: 'create transaction not in history' });
    return finish(report);
  }
  const expected = coin === side ? b.creator : opponent;
  steps.push({
    label: `Coin = ${SIDE[coin]} (first random byte is ${coin ? 'odd' : 'even'}), creator picked ${SIDE[side]}`,
    ok: expected === winner,
    detail: expected === winner ? (paid ? 'same winner as paid on-chain' : 'same winner as shown') : 'winner does NOT match',
  });
  return finish(report);
}

export async function verifyJackpot(rpc: Rpc, r: JackpotResult): Promise<VerifyReport> {
  const report: VerifyReport = { ok: false, steps: [], responseTxs: [] };
  const steps = report.steps;
  // Seed: mirrors jackpot_seed() in jackpot.rs (same for Degen and Whale rounds): round + id + the drawer's nonce,
  // read from the draw transaction (rounds drawn before the nonce upgrade have none).
  const nonce = await fetchJackpotDrawNonce(rpc, r.round);
  const rnd = await verifyOrao(rpc, await jackpotOraoSeed(r.round, r.roundId, nonce), steps, report);
  if (!rnd) return finish(report);

  const entries = await fetchJackpotEntries(rpc, r.round);
  const sum = entries.reduce((s, e) => s + e.amount, 0n);
  if (entries.length === 0 || sum !== r.total) {
    steps.push({ label: 'Round entries rebuilt from history', ok: false, detail: 'entries do not add up to the pot' });
    return finish(report);
  }
  const { index, ticket } = jackpotWinner(entries, r.total, rnd);
  const ok = ticket === r.ticket && entries[index].player === r.winner;
  steps.push({
    label: `Ticket = random number mod pot = ${ticket.toString()} → entry #${index + 1}`,
    ok,
    detail: ok ? 'same winner as paid on-chain' : 'winner does NOT match',
  });
  return finish(report);
}
