// Wager race winners: identity check before the prize is paid (api/site-settings.ts ?kyc=…, Didit hosted page).
// Only shows for a connected wallet the owner marked in #admin → Access. Everyone else sees nothing.
import { type TransactionSigner } from '@solana/kit';
import { useEffect, useState } from 'react';
import { signText } from '../chat';

const PREFIX = 'DegenWild KYC\n';
type Kyc = { required: boolean; status: string | null; ready?: boolean };

export function KycClaim({ me, signer }: { me?: string; signer: TransactionSigner | null }) {
  const [kyc, setKyc] = useState<Kyc | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setKyc(null);
    if (!me) return;
    let live = true;
    const load = () =>
      fetch(`/api/site-settings?kyc=status&wallet=${me}`, { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<Kyc>) : null))
        .then((k) => live && setKyc(k))
        .catch(() => {});
    void load();
    // while a check is running, look again every 15 s
    const id = window.setInterval(load, 15_000);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [me]);

  if (!me || !kyc?.required) return null;
  const s = kyc.status ?? 'Required';

  const start = async () => {
    if (!signer || signer.address !== me) return setErr('Connect the winning wallet to sign.');
    setBusy(true);
    setErr(null);
    try {
      const text = PREFIX + JSON.stringify({ wallet: me, ts: Date.now() });
      const signature = await signText(signer, text);
      const r = await fetch('/api/site-settings?kyc=start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, signature }) });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !j.url) throw new Error(j.error ?? `Error ${r.status}`);
      window.location.href = j.url;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not start the check.');
      setBusy(false);
    }
  };

  const waiting = s === 'In Progress' || s === 'In Review' || s === 'Awaiting User';
  return (
    <section className={`kyc-claim ${s === 'Approved' ? 'ok' : s === 'Declined' ? 'bad' : ''}`}>
      <div className="kyc-claim-text">
        <b>{s === 'Approved' ? 'Identity verified' : s === 'Declined' ? 'Identity check declined' : 'You have a wager race prize waiting'}</b>
        <span>
          {s === 'Approved'
            ? 'Thanks. Your prize will be paid to this wallet.'
            : s === 'Declined'
              ? 'We could not verify you. Open a ticket in our Discord and a team member will help.'
              : waiting
                ? 'Your check is being reviewed. This page updates on its own.'
                : 'Before we pay a prize we verify the winner (photo ID and a quick selfie, about 2 minutes). The check runs on Didit; we only keep: verified yes/no, the ID’s country and 18+ yes/no.'}
        </span>
        {err && <span className="kyc-err">{err}</span>}
      </div>
      {s !== 'Approved' && s !== 'Declined' && !waiting && (
        <button className="kyc-btn" disabled={busy || kyc.ready === false} onClick={() => void start()}>
          {kyc.ready === false ? 'Opens soon' : busy ? 'Sign in wallet…' : 'Verify identity'}
        </button>
      )}
    </section>
  );
}
