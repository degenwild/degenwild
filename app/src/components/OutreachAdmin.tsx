// #admin → Marketing: influencer outreach. The marketing agents research creators and draft pitches (api/outreach.ts
// ?task=enqueue); the owner approves, sends each one himself in one tap (mail draft, or copy + open their profile) and
// tracks replies. Nothing is ever sent automatically.
import { useCallback, useEffect, useState } from 'react';
import type { TransactionSigner } from '@solana/kit';
import { signText } from '../chat';

const API = '/api/marketing?task=outreach';
const PREFIX = 'DegenWild outreach\n';
const SESSION = 'dw-outreach-list-sig';
const FOLLOW_UP_DAYS = 3;

type Item = {
  id: number;
  name: string;
  platform: string;
  handle: string;
  profile_url: string | null;
  contact: string | null;
  contact_kind: string | null;
  followers: number | null;
  niche: string | null;
  why: string | null;
  tier: string | null;
  risk_notes: string | null;
  evidence_urls: string[];
  pitch: string;
  follow_up: string | null;
  status: 'draft' | 'approved' | 'sent' | 'replied' | 'deal' | 'declined' | 'skipped';
  sent_at: string | null;
  followed_up_at: string | null;
  replied_at: string | null;
  terms: string | null;
  notes: string | null;
};

const VIEWS = [
  { key: 'draft', label: 'To review', match: (i: Item) => i.status === 'draft' },
  { key: 'approved', label: 'To send', match: (i: Item) => i.status === 'approved' },
  { key: 'sent', label: 'Waiting for reply', match: (i: Item) => i.status === 'sent' },
  { key: 'talking', label: 'Replied / deals', match: (i: Item) => i.status === 'replied' || i.status === 'deal' },
  { key: 'closed', label: 'Skipped / declined', match: (i: Item) => i.status === 'skipped' || i.status === 'declined' },
] as const;

const days = (iso: string | null) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86_400_000) : 0);
const followUpDue = (i: Item) => i.status === 'sent' && !i.followed_up_at && days(i.sent_at) >= FOLLOW_UP_DAYS;
const k = (n: number | null) => (n === null ? '?' : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : String(n));

/** One tap to send: a mail draft for emails, otherwise copy the text and open their profile / Telegram. */
function sendTo(i: Item, text: string) {
  if (i.contact_kind === 'email' && i.contact && /@/.test(i.contact)) {
    window.location.href = `mailto:${i.contact}?subject=${encodeURIComponent('DegenWild x ' + i.name)}&body=${encodeURIComponent(text)}`;
    return;
  }
  void navigator.clipboard?.writeText(text).catch(() => {});
  const tg = i.contact_kind === 'telegram' && i.contact ? `https://t.me/${i.contact.replace(/^@|^https?:\/\/t\.me\//, '')}` : null;
  const url = tg ?? i.profile_url;
  if (url) window.open(url, '_blank', 'noopener');
}

export function OutreachAdmin({ admin }: { admin: TransactionSigner | null }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [view, setView] = useState<string>('draft');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [edit, setEdit] = useState<Record<number, Partial<Item>>>({});
  const closeEdit = (id: number) => setEdit((m) => Object.fromEntries(Object.entries(m).filter(([key]) => Number(key) !== id)));

  const call = async (body: object) => {
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { items?: Item[]; item?: Item; error?: string };
    if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
    return j;
  };

  const load = useCallback(async (sign: boolean) => {
    let saved: { text: string; signature: string } | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(SESSION) ?? 'null');
    } catch {
      /* storage blocked */
    }
    if (!saved && !sign) return;
    if (!saved) {
      if (!admin) return setMsg({ ok: false, text: 'Connect the admin wallet first.' });
      const text = PREFIX + JSON.stringify({ action: 'list', ts: Date.now() });
      saved = { text, signature: await signText(admin, text) };
    }
    try {
      const j = await call(saved);
      sessionStorage.setItem(SESSION, JSON.stringify(saved));
      setItems(j.items ?? []);
    } catch (e) {
      sessionStorage.removeItem(SESSION);
      setItems(null);
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load outreach.' });
    }
  }, [admin]);
  useEffect(() => {
    void load(false);
  }, [load]);

  const act = async (i: Item, action: string, extra: object, done: string) => {
    if (!admin) return setMsg({ ok: false, text: 'Connect the admin wallet first.' });
    setBusy(`${i.id}:${action}`);
    setMsg(null);
    try {
      const text = PREFIX + JSON.stringify({ action, id: i.id, ...extra, ts: Date.now() });
      const j = await call({ text, signature: await signText(admin, text) });
      if (j.item) setItems((xs) => (xs ?? []).map((x) => (x.id === i.id ? (j.item as Item) : x)));
      setMsg({ ok: true, text: done });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Failed.' });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const list = items ?? [];
  const shown = list.filter(VIEWS.find((v) => v.key === view)!.match).sort((a, b) => Number(followUpDue(b)) - Number(followUpDue(a)));
  const due = list.filter(followUpDue).length;

  return (
    <section className="panel adm-card outreach">
      <h2>Influencer outreach</h2>
      <p className="adm-muted">
        The marketing team researches creators and drafts a pitch for each. You approve it, then send it yourself in one tap
        (a mail draft opens, or the text is copied and their profile opens). Nothing is sent automatically, so the X account
        stays safe. Paid posts must be marked #ad by the creator.
      </p>
      {!items ? (
        <button className="adm-btn" disabled={!admin} onClick={() => void load(true)}>
          {admin ? 'Open outreach (sign once)' : 'Connect the admin wallet'}
        </button>
      ) : (
        <>
          <div className="or-tabs">
            {VIEWS.map((v) => (
              <button key={v.key} className={`adm-btn ${view === v.key ? '' : 'ghost'}`} onClick={() => setView(v.key)}>
                {v.label} <b>{list.filter(v.match).length}</b>
                {v.key === 'sent' && due > 0 && <i className="or-due"> {due} follow-up due</i>}
              </button>
            ))}
          </div>
          {msg && <div className={`adm-msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
          {shown.length === 0 && <p className="adm-muted">Nothing here.</p>}
          {shown.map((i) => {
            const e = edit[i.id];
            const b = (a: string) => busy === `${i.id}:${a}`;
            return (
              <article key={i.id} className={`or-item ${followUpDue(i) ? 'due' : ''}`}>
                <header>
                  <b>{i.name}</b>
                  {i.profile_url ? (
                    <a href={i.profile_url} target="_blank" rel="noreferrer">{i.handle} ↗</a>
                  ) : (
                    <span>{i.handle}</span>
                  )}
                  <span className="or-tag">{i.platform}</span>
                  <span className="or-tag">{k(i.followers)} followers</span>
                  {i.tier && <span className={`or-tag ${i.tier}`}>{i.tier}</span>}
                  {i.contact && <span className="or-tag contact">{i.contact_kind ?? 'contact'}: {i.contact}</span>}
                  {i.sent_at && <span className="or-tag">sent {days(i.sent_at)}d ago</span>}
                </header>
                {i.niche && <p className="or-niche">{i.niche}</p>}
                {i.why && <p>{i.why}</p>}
                {i.risk_notes && <p className="or-risk">Risk: {i.risk_notes}</p>}
                {i.evidence_urls?.length > 0 && (
                  <p className="or-ev">
                    {i.evidence_urls.map((u, n) => (
                      <a key={u} href={u} target="_blank" rel="noreferrer">source {n + 1}</a>
                    ))}
                  </p>
                )}
                {e ? (
                  <div className="or-edit">
                    <label>Pitch<textarea rows={6} value={e.pitch ?? ''} onChange={(x) => setEdit({ ...edit, [i.id]: { ...e, pitch: x.target.value } })} /></label>
                    <label>Follow-up<textarea rows={3} value={e.follow_up ?? ''} onChange={(x) => setEdit({ ...edit, [i.id]: { ...e, follow_up: x.target.value } })} /></label>
                    <label>Deal terms<input value={e.terms ?? ''} onChange={(x) => setEdit({ ...edit, [i.id]: { ...e, terms: x.target.value } })} /></label>
                    <label>Notes<input value={e.notes ?? ''} onChange={(x) => setEdit({ ...edit, [i.id]: { ...e, notes: x.target.value } })} /></label>
                    <div className="or-actions">
                      <button className="adm-btn" disabled={!!busy} onClick={() => void act(i, 'edit', { pitch: e.pitch, follow_up: e.follow_up, terms: e.terms, notes: e.notes }, 'Saved.').then((ok) => ok && closeEdit(i.id))}>Save</button>
                      <button className="adm-btn ghost" onClick={() => closeEdit(i.id)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <pre className="or-pitch">{i.status === 'sent' && followUpDue(i) ? (i.follow_up ?? i.pitch) : i.pitch}</pre>
                    {(i.terms || i.notes) && <p className="or-niche">{[i.terms && `Terms: ${i.terms}`, i.notes && `Notes: ${i.notes}`].filter(Boolean).join(' · ')}</p>}
                    <div className="or-actions">
                      {i.status === 'draft' && (
                        <>
                          <button className="adm-btn mk-approve" disabled={!!busy} onClick={() => void act(i, 'approve', {}, `Approved: ${i.name} is under "To send".`)}>{b('approve') ? '…' : 'Approve'}</button>
                          <button className="adm-btn ghost" disabled={!!busy} onClick={() => void act(i, 'skip', {}, 'Skipped.')}>Skip</button>
                        </>
                      )}
                      {i.status === 'approved' && (
                        <>
                          <button className="adm-btn" onClick={() => sendTo(i, i.pitch)}>{i.contact_kind === 'email' ? 'Open mail draft' : 'Copy pitch + open profile'}</button>
                          <button className="adm-btn mk-approve" disabled={!!busy} onClick={() => void act(i, 'sent', {}, 'Marked as sent. Follow-up reminder in 3 days.')}>I sent it</button>
                        </>
                      )}
                      {i.status === 'sent' && (
                        <>
                          {followUpDue(i) && (
                            <>
                              <button className="adm-btn" onClick={() => sendTo(i, i.follow_up ?? i.pitch)}>Copy follow-up + open</button>
                              <button className="adm-btn" disabled={!!busy} onClick={() => void act(i, 'followed_up', {}, 'Follow-up marked as sent.')}>I followed up</button>
                            </>
                          )}
                          <button className="adm-btn mk-approve" disabled={!!busy} onClick={() => void act(i, 'replied', {}, 'Marked as replied.')}>They replied</button>
                          <button className="adm-btn ghost" disabled={!!busy} onClick={() => void act(i, 'declined', {}, 'Marked as declined.')}>Declined</button>
                        </>
                      )}
                      {i.status === 'replied' && (
                        <>
                          <button className="adm-btn mk-approve" disabled={!!busy} onClick={() => void act(i, 'deal', {}, 'Deal! Add the terms with Edit.')}>Deal</button>
                          <button className="adm-btn ghost" disabled={!!busy} onClick={() => void act(i, 'declined', {}, 'Marked as declined.')}>Declined</button>
                        </>
                      )}
                      {(i.status === 'skipped' || i.status === 'declined') && (
                        <button className="adm-btn ghost" disabled={!!busy} onClick={() => void act(i, 'unskip', {}, 'Back under "To review".')}>Back to review</button>
                      )}
                      <button className="adm-btn ghost" onClick={() => setEdit({ ...edit, [i.id]: { pitch: i.pitch, follow_up: i.follow_up, terms: i.terms, notes: i.notes } })}>Edit</button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}
