// #admin → Access: wager race winner KYC. Mark winning wallets, see their check, pay only Approved + 18+ + allowed country.
import { type TransactionSigner } from '@solana/kit';
import { useState } from 'react';
import { signText } from '../chat';
import { short } from '../format';
import { fetchGeo, geoName } from '../geo';

const PREFIX = 'DegenWild admin settings\n';
type Row = { wallet: string; required: boolean; note: string | null; status: string; doc_country: string | null; adult: boolean | null; decided_at: string | null; created_at: string };

export function KycAdmin({ admin }: { admin: TransactionSigner | null }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [wallet, setWallet] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const call = async (kyc: object) => {
    if (!admin) throw new Error('Connect the admin wallet first.');
    const text = PREFIX + JSON.stringify({ kyc, ts: Date.now() });
    const signature = await signText(admin, text);
    const r = await fetch('/api/site-settings?kyc=admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, signature }) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; rows?: Row[]; ready?: boolean };
    if (!r.ok || !j.ok) throw new Error(j.error ?? `Error ${r.status}`);
    return j;
  };
  const run = async (kyc: object, done?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      if ((kyc as { action: string }).action !== 'list') await call(kyc);
      const j = await call({ action: 'list' });
      setRows(j.rows ?? []);
      setReady(!!j.ready);
      setBlocked((await fetchGeo(true, true))?.blocked ?? []);
      if (done) setMsg({ ok: true, text: done });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Failed.' });
    } finally {
      setBusy(false);
    }
  };

  const verdict = (r: Row) => {
    if (r.status !== 'Approved') return { pay: false, why: r.status };
    if (r.adult === false) return { pay: false, why: 'Under 18' };
    if (r.doc_country && blocked.includes(r.doc_country)) return { pay: false, why: `ID from restricted ${geoName(r.doc_country)}` };
    return { pay: true, why: 'OK to pay' };
  };

  return (
    <section className="panel adm-card lc geo-admin">
      <div className="lc-head">
        <h2>Race winner KYC</h2>
        <span className="adm-muted">
          Mark a wager race winner's wallet. They see "Verify identity" on Top Wagers, do the check on Didit (photo ID + selfie), and the result shows here. Pay only rows marked
          OK TO PAY: approved, 18+, ID country not on your restricted list. We store no names or birth dates. Each check uses about $0.33 of Didit's $10 free monthly credit.
        </span>
      </div>
      {msg && <div className={`lc-msg ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</div>}
      {ready === false && <div className="lc-msg bad">Didit isn't connected yet: add DIDIT_API_KEY and DIDIT_WORKFLOW_ID in Vercel. Winners see "Opens soon" until then.</div>}

      <div className="geo-row">
        <input value={wallet} onChange={(e) => setWallet(e.target.value.trim())} placeholder="Winner wallet" spellCheck={false} />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note, e.g. Race 1 · 3rd · 2.4 SOL" />
        <button className="adm-btn" disabled={busy || !wallet} onClick={() => void run({ action: 'require', wallet, note }, 'Winner added: they can verify now.').then(() => (setWallet(''), setNote('')))}>
          {busy ? 'Sign in wallet…' : 'Require KYC'}
        </button>
        <button className="adm-btn ghost" disabled={busy} onClick={() => void run({ action: 'list' })}>
          {rows ? 'Refresh' : 'Load winners (sign)'}
        </button>
      </div>

      {rows && (
        <table className="kyc-table">
          <thead>
            <tr>
              <th>Wallet</th>
              <th>Note</th>
              <th>Check</th>
              <th>ID country</th>
              <th>18+</th>
              <th>Payout</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="adm-muted">No winners marked yet.</td>
              </tr>
            )}
            {rows.map((r) => {
              const v = verdict(r);
              return (
                <tr key={r.wallet} className={r.required ? '' : 'off'}>
                  <td title={r.wallet}>{short(r.wallet)}</td>
                  <td>{r.note ?? ''}</td>
                  <td>{r.required ? r.status : 'Not required'}</td>
                  <td>{r.doc_country ? `${geoName(r.doc_country)} (${r.doc_country})` : '–'}</td>
                  <td>{r.adult === null ? '–' : r.adult ? 'Yes' : 'No'}</td>
                  <td>{r.required && <span className={`kyc-pay ${v.pay ? 'ok' : 'no'}`}>{v.pay ? 'OK TO PAY' : v.why.toUpperCase()}</span>}</td>
                  <td className="kyc-actions">
                    {(r.status === 'Declined' || r.status === 'Expired' || r.status === 'Abandoned') && (
                      <button className="adm-btn sm ghost" disabled={busy} onClick={() => void run({ action: 'reset', wallet: r.wallet }, 'Reset: they can try again.')}>Let retry</button>
                    )}
                    {r.required && (
                      <button className="adm-btn sm ghost" disabled={busy} onClick={() => void run({ action: 'unrequire', wallet: r.wallet }, 'No longer required.')}>Remove</button>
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
