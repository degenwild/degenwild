// #admin → Access: the geographic restriction list (site_settings.geo_*), admin-signed like every site setting.
// OFF by default. Saving the list never switches it on; the switch is a separate, explicit click.
import { type TransactionSigner } from '@solana/kit';
import { useEffect, useMemo, useState } from 'react';
import { signText } from '../chat';
import { GEO_CODE, GEO_PRESETS, type GeoKind, RECOMMENDED, fetchGeo, geoName, type GeoStatus } from '../geo';

const PREFIX = 'DegenWild admin settings\n';
const presetOf = new Map(GEO_PRESETS.map((p) => [p.code, p]));

export function AccessAdmin({ admin }: { admin: TransactionSigner | null }) {
  const [geo, setGeo] = useState<GeoStatus | null>(null);
  const [list, setList] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<string, GeoKind>>({});
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    const g = await fetchGeo(true, true);
    setGeo(g);
    setList(g?.blocked ?? []);
    setNotes((g?.notes as Record<string, GeoKind>) ?? {});
  };
  useEffect(() => void load(), []);

  const saved = JSON.stringify([...(geo?.blocked ?? [])].sort()) === JSON.stringify([...list].sort());
  const kindOf = (c: string): GeoKind => notes[c] ?? presetOf.get(c)?.kind ?? 'voluntary';
  const sorted = useMemo(() => [...list].sort((a, b) => (kindOf(a) === kindOf(b) ? geoName(a).localeCompare(geoName(b)) : kindOf(a) === 'legal' ? -1 : 1)), [list, notes]); // eslint-disable-line react-hooks/exhaustive-deps
  const selfBlocked = !!geo?.country && (list.includes(geo.country) || (!!geo.region && list.includes(geo.region)));

  const send = async (patch: object, done: string) => {
    if (!admin) return setMsg({ ok: false, text: 'Connect the admin wallet first.' });
    setBusy(true);
    setMsg(null);
    try {
      const text = PREFIX + JSON.stringify({ ...patch, ts: Date.now() });
      const signature = await signText(admin, text);
      const r = await fetch('/api/site-settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, signature }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      setMsg({ ok: true, text: done });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  };

  const addCode = (raw: string, kind?: GeoKind) => {
    const c = raw.trim().toUpperCase();
    if (!GEO_CODE.test(c)) return setMsg({ ok: false, text: 'Use an ISO code like US, GB or UA-43.' });
    setMsg(null);
    setList((l) => (l.includes(c) ? l : [...l, c]));
    if (kind) setNotes((n) => ({ ...n, [c]: kind }));
    setAdd('');
  };
  const remove = (c: string) => setList((l) => l.filter((x) => x !== c));
  const loadRecommended = () => {
    setList((l) => [...new Set([...l, ...RECOMMENDED])]);
    setNotes((n) => ({ ...Object.fromEntries(RECOMMENDED.map((c) => [c, presetOf.get(c)!.kind])), ...n }));
  };

  const groups = useMemo(() => [...new Set(GEO_PRESETS.map((p) => p.group))], []);

  return (
    <section className="panel adm-card lc geo-admin">
      <div className="lc-head">
        <h2>Access restrictions</h2>
        <span className="adm-muted">
          Blocks visitors by IP location (Vercel geolocation, free). They see the ACCESS RESTRICTED screen instead of the site. A VPN gets around it, and the
          on-chain program stays open to anyone who talks to Solana directly, so this is a site-level control. #admin itself is never blocked, so you can't lock yourself out.
        </span>
      </div>
      {msg && <div className={`lc-msg ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</div>}
      {!geo && <div className="adm-muted">Loading…</div>}
      {geo && !geo.ready && <div className="lc-msg bad">The database isn't set up for this yet (migration 0012 not applied).</div>}

      <div className="demo-bar">
        <span className={`demo-state ${geo?.enabled ? 'on' : 'off'}`}>{geo?.enabled ? '● ON: blocking' : '○ OFF: nobody is blocked'}</span>
        <button
          className="adm-btn"
          disabled={busy || !geo || (!geo.enabled && !(geo.blocked ?? []).length)}
          onClick={() => void send({ geo_block_enabled: !geo?.enabled }, geo?.enabled ? 'Restrictions switched off.' : 'Restrictions switched on (live within ~30 s).')}
        >
          {busy ? 'Sign in wallet…' : geo?.enabled ? 'Switch off' : 'Switch on'}
        </button>
        <span className="adm-muted">
          Your location now: <b>{geo?.country ? `${geoName(geo.country)} (${geo.region ?? geo.country})` : 'unknown (local dev)'}</b>
          {selfBlocked && <> · <b className="neg">on the list</b>: you'd see the block screen outside #admin</>}
        </span>
      </div>

      <h3 className="geo-h">Blocked list ({list.length}){!saved && <span className="neg"> · not saved</span>}</h3>
      {list.length === 0 && <div className="adm-muted">Empty. Load the recommended starting list below, or add codes yourself.</div>}
      <div className="geo-chips">
        {sorted.map((c) => (
          <span key={c} className={`geo-chip ${kindOf(c)}`} title={presetOf.get(c)?.why ?? ''}>
            <b>{c}</b> {geoName(c)}
            <button
              className="geo-kind"
              onClick={() => setNotes((n) => ({ ...n, [c]: kindOf(c) === 'legal' ? 'voluntary' : 'legal' }))}
              title="Switch between legal requirement and voluntary"
            >
              {kindOf(c) === 'legal' ? 'LEGAL' : 'VOLUNTARY'}
            </button>
            <button className="geo-x" onClick={() => remove(c)} aria-label={`Remove ${geoName(c)}`}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="geo-row">
        <input value={add} placeholder="Add code: e.g. SG or CA-QC" onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addCode(add)} />
        <button className="adm-btn ghost" onClick={() => addCode(add)}>Add</button>
        <button className="adm-btn ghost" onClick={loadRecommended}>Load recommended</button>
        <button className="adm-btn ghost" disabled={saved} onClick={() => void load()}>Undo changes</button>
        <button className="adm-btn" disabled={busy || saved} onClick={() => void send({ geo_blocked: list, geo_notes: Object.fromEntries(list.map((c) => [c, kindOf(c)])) }, `List saved (${list.length}). ${geo?.enabled ? 'Live within ~30 s.' : 'Restrictions are still OFF.'}`)}>
          {busy ? 'Sign in wallet…' : 'Save list'}
        </button>
      </div>

      <details className="geo-presets">
        <summary>Why each country (research notes, not legal advice)</summary>
        {groups.map((g) => (
          <div key={g} className="geo-group">
            <h4>{g}</h4>
            {GEO_PRESETS.filter((p) => p.group === g).map((p) => (
              <div key={p.code} className="geo-line">
                <span className={`geo-tag ${p.kind}`}>{p.kind === 'legal' ? 'LEGAL' : 'VOLUNTARY'}</span>
                <b>{p.code}</b> {geoName(p.code)}: <span className="adm-muted">{p.why}</span>
                {!list.includes(p.code) && (
                  <button className="adm-btn sm" onClick={() => addCode(p.code, p.kind)}>
                    Add
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}
      </details>
    </section>
  );
}
