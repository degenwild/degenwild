// #admin -> Launch: program upgrade approvals. The upgrade authority is a 2-of-2 Squads v4 multisig (Phantom admin +
// the CLI key). Claude/CLI creates the proposal and signs with the CLI key; the admin approves here with Phantom;
// then the CLI executes it. Reads proposals straight from chain; Approve/Reject are plain Squads v4 instructions.
import {
  type AccountSignerMeta,
  AccountRole,
  type Address,
  type Instruction,
  type TransactionSigner,
  address,
  fetchEncodedAccount,
  getAddressDecoder,
  getAddressEncoder,
  getProgramDerivedAddress,
  getU64Encoder,
} from '@solana/kit';
import { useEffect, useState } from 'react';
import { client } from '../client';
import { CLUSTER } from '../config';
import { short } from '../format';

type Run = (label: string, build: () => Promise<Instruction> | Instruction, success: string) => Promise<boolean>;

const SQUADS = address('SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf');
const BPF_UPGRADEABLE = 'BPFLoaderUpgradeab1e11111111111111111111111';
/** Upgrade-authority multisig per cluster (mainnet: create one before the mainnet deploy). */
const MULTISIG: Partial<Record<string, Address>> = { devnet: address('4qWagAapqX3SPzrvRxtQkpFXQyaQcKeEkSUfZiu1Ga7e') };
const APPROVE = [144, 37, 164, 136, 188, 216, 42, 248];
const REJECT = [243, 62, 134, 156, 230, 106, 246, 135];
const STATUS = ['Draft', 'Active', 'Rejected', 'Approved', 'Executing', 'Executed', 'Cancelled'];

const utf8 = new TextEncoder();
const addrDec = getAddressDecoder();
const addrEnc = getAddressEncoder();

async function pda(multisig: Address, index: bigint, proposal: boolean): Promise<Address> {
  const seeds = [utf8.encode('multisig'), addrEnc.encode(multisig), utf8.encode('transaction'), getU64Encoder().encode(index)];
  if (proposal) seeds.push(utf8.encode('proposal'));
  return (await getProgramDerivedAddress({ programAddress: SQUADS, seeds }))[0];
}

type Row = { index: bigint; proposal: Address; status: string; approved: Address[]; rejected: Address[]; what: string };

/** Short description of a vault transaction: spots BPF loader upgrades, else lists the programs it calls. */
function describe(d: Uint8Array): string {
  try {
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    let o = 8 + 32 + 32 + 8 + 1 + 1 + 1;
    const u32 = () => {
      const v = dv.getUint32(o, true);
      o += 4;
      return v;
    };
    const eph = u32();
    o += eph + 3; // ephemeral signer bumps, then num_signers / writable signers / writable non-signers
    const nKeys = u32();
    const keys: Address[] = [];
    for (let i = 0; i < nKeys; i++, o += 32) keys.push(addrDec.decode(d.slice(o, o + 32)));
    const nIx = u32();
    const parts: string[] = [];
    for (let i = 0; i < nIx; i++) {
      const prog = keys[d[o++]];
      const nAcc = u32();
      const accs = Array.from(d.slice(o, o + nAcc)).map((k) => keys[k]);
      o += nAcc;
      const len = u32();
      const data = d.slice(o, o + len);
      o += len;
      if (prog === BPF_UPGRADEABLE && data[0] === 3) parts.push(`Upgrade program ${short(accs[1])} from buffer ${short(accs[2])}`);
      else if (prog === BPF_UPGRADEABLE && data[0] === 4) parts.push(`Change upgrade authority of ${short(accs[0])}`);
      else parts.push(`Call ${short(prog)}`);
    }
    return parts.join(' · ') || 'Empty';
  } catch {
    return 'Could not read';
  }
}

function readProposal(d: Uint8Array) {
  let o = 8 + 32 + 8;
  const tag = d[o++];
  if (tag !== 4) o += 8; // every status but Executing carries a timestamp
  o += 1; // bump
  const vec = () => {
    const n = new DataView(d.buffer, d.byteOffset).getUint32(o, true);
    o += 4;
    const out: Address[] = [];
    for (let i = 0; i < n; i++, o += 32) out.push(addrDec.decode(d.slice(o, o + 32)));
    return out;
  };
  const approved = vec();
  const rejected = vec();
  return { status: STATUS[tag] ?? `#${tag}`, approved, rejected };
}

export function SquadsAdmin({ admin, run }: { admin: TransactionSigner; run: Run }) {
  const multisig = MULTISIG[CLUSTER];
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    if (!multisig) return;
    setErr(null);
    try {
      const ms = await fetchEncodedAccount(client.rpc, multisig, { commitment: 'confirmed' });
      if (!ms.exists) throw new Error('Multisig not found on this network.');
      const last = new DataView(ms.data.buffer, ms.data.byteOffset).getBigUint64(78, true);
      const out: Row[] = [];
      for (let i = last; i >= 1n && i > last - 5n; i--) {
        const [tx, prop] = await Promise.all([pda(multisig, i, false), pda(multisig, i, true)]);
        const [t, p] = await Promise.all([
          fetchEncodedAccount(client.rpc, tx, { commitment: 'confirmed' }),
          fetchEncodedAccount(client.rpc, prop, { commitment: 'confirmed' }),
        ]);
        const what = t.exists ? describe(new Uint8Array(t.data)) : 'Transaction closed';
        const info = p.exists ? readProposal(new Uint8Array(p.data)) : { status: 'No proposal', approved: [], rejected: [] };
        out.push({ index: i, proposal: prop, what, ...info });
      }
      setRows(out);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load proposals.');
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multisig]);

  if (!multisig) return null;

  const vote = async (r: Row, approve: boolean) => {
    const signerMeta: AccountSignerMeta = { address: admin.address, role: AccountRole.WRITABLE_SIGNER, signer: admin };
    const ix = {
      programAddress: SQUADS,
      accounts: [{ address: multisig, role: AccountRole.READONLY }, signerMeta, { address: r.proposal, role: AccountRole.WRITABLE }],
      data: new Uint8Array([...(approve ? APPROVE : REJECT), 0]),
    } as Instruction;
    const ok = await run('squads', () => ix, approve ? `Approved proposal #${r.index}.` : `Rejected proposal #${r.index}.`);
    if (ok) await load();
  };

  return (
    <section className="panel adm-card lc">
      <div className="lc-head">
        <h2>Program upgrades (Squads 2 of 2)</h2>
        <span className="adm-muted">
          Upgrade authority: multisig <code>{short(multisig)}</code>. Each upgrade needs your Phantom and the CLI key. Approve only what you asked for:
          check the program and the proposal number Claude gave you.
        </span>
      </div>
      {err && <div className="lc-msg bad">{err}</div>}
      <div className="geo-row">
        <button className="adm-btn ghost" onClick={() => void load()}>
          Refresh
        </button>
        <a className="adm-btn ghost" href={`https://explorer.solana.com/address/${multisig}${CLUSTER === 'mainnet' ? '' : `?cluster=${CLUSTER}`}`} target="_blank" rel="noreferrer">
          Multisig on Explorer ↗
        </a>
      </div>
      {rows && rows.length === 0 && <small className="adm-muted">No proposals yet.</small>}
      {rows && rows.length > 0 && (
        <table className="kyc-table">
          <thead>
            <tr>
              <th>#</th>
              <th>What</th>
              <th>Status</th>
              <th>Signed</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const mine = r.approved.includes(admin.address);
              return (
                <tr key={String(r.index)}>
                  <td>{String(r.index)}</td>
                  <td>{r.what}</td>
                  <td>{r.status}</td>
                  <td title={r.approved.join('\n')}>{r.approved.length} / 2{mine ? ' (you)' : ''}</td>
                  <td className="kyc-actions">
                    {r.status === 'Active' && !mine && (
                      <>
                        <button className="adm-btn sm" onClick={() => void vote(r, true)}>
                          Approve
                        </button>
                        <button className="adm-btn sm ghost" onClick={() => void vote(r, false)}>
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
