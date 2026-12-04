// #admin → Marketing: the marketing department's status and post queue (server/marketing.ts).
// Reads are public (the overview endpoint + marketing_posts / marketing_reports with the publishable key).
// Every change (approve, reject, edit, retry, new post…) is a message signed by the admin wallet and checked by
// /api/marketing?task=admin, which runs the same content policy as the agents.
import { type TransactionSigner } from '@solana/kit';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SUPABASE_KEY, SUPABASE_URL, signText } from '../chat';

const PREFIX = 'DegenWild marketing\n';
const API = '/api/marketing';

type Part = { text: string; media?: { url: string; kind: 'image' | 'video'; alt?: string }[] };
type Status = 'draft' | 'needs_approval' | 'approved' | 'sending' | 'published' | 'failed' | 'manual' | 'cancelled';
type Post = {
  id: number;
  created_at: string;
  platform: 'x' | 'discord';
  target: string | null;
  category: string;
  parts: Part[];
  scheduled_at: string;
  status: Status;
  sensitive: string[];
  source: string;
  attempts: number;
  last_error: string | null;
  external_url: string | null;
  published_at: string | null;
};
type Overview = {
  mode: 'off' | 'dry' | 'live';
  autopublish: boolean;
  cluster: string;
  integrations: { database: boolean; scheduler: boolean; discordBot: boolean; discordChannels: string[]; discordCommands: boolean; discordScamWatch: boolean; xVia: string };
  lastTick?: { at: string } | null;
  buffer?: { ok: boolean; channel?: string; error?: string } | null;
  scanner?: { ready: boolean } | null;
};
type Report = { period: string; period_start: string; data: { platform?: { activePlayers: number; newPlayers: number; battles: number; jackpotRounds: number } } };

const VIEWS: { key: string; label: string; statuses: Status[] }[] = [
  { key: 'waiting', label: 'Waiting for you', statuses: ['needs_approval', 'draft'] },
  { key: 'scheduled', label: 'Scheduled', statuses: ['approved', 'sending'] },
  { key: 'attention', label: 'Failed / post by hand', statuses: ['failed', 'manual'] },
  { key: 'published', label: 'Published', statuses: ['published'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];
const STATUS_LABEL: Record<Status, string> = {
  draft: 'Draft',
  needs_approval: 'Needs approval',
  approved: 'Scheduled',
  sending: 'Sending…',
  published: 'Published',
  failed: 'Failed',
  manual: 'Post by hand',
  cancelled: 'Cancelled',
};
const RULE_LABEL: Record<string, string> = {
  'token-launch': 'token launch',
  'buy-link': 'buy link',
  tokenomics: 'tokenomics',
  revenue: 'revenue',
  'rewards-prizes': 'rewards / prizes',
  mainnet: 'mainnet',
  legal: 'legal',
  security: 'security',
  'mass-ping': '@everyone',
  'contract-address': 'contract address',
};
const DISCORD_TARGETS = ['announcements', 'official-links', 'wild-info', 'arena', 'mods'];

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
const ago = (iso: string) => {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  return s < 90 ? `${s}s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};
const xIntent = (text: string) => `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
/** datetime-local value <-> ISO */
const toLocal = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

async function rest<T>(path: string): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_KEY } });
  if (!r.ok) throw new Error(`Could not load (${r.status}).`);
  return (await r.json()) as T;
}

export function MarketingAdmin({ admin }: { admin: TransactionSigner | null }) {
  const [ov, setOv] = useState<Overview | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState('waiting');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, p, r] = await Promise.all([
        fetch(`${API}?task=overview`).then((x) => x.json() as Promise<Overview>),
        rest<Post[]>('marketing_posts?select=*&order=scheduled_at.desc&limit=200'),
        rest<Report[]>('marketing_reports?select=period,period_start,data&period=eq.day&order=period_start.desc&limit=1'),
      ]);
      setOv(o);
      setPosts(p);
      setReport(r[0] ?? null);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load the marketing queue.');
    }
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(load, 20_000);
    return () => window.clearInterval(t);
  }, [load]);

  /** Sign an admin action with the admin wallet and send it. */
  const act = async (key: string, action: object, done: string) => {
    if (!admin) return setMsg({ ok: false, text: 'Connect the admin wallet first.' });
    setBusy(key);
    setMsg(null);
    try {
      const text = PREFIX + JSON.stringify({ ...action, ts: Date.now() });
      const signature = await signText(admin, text);
      const r = await fetch(`${API}?task=admin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, signature }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!r.ok || j.ok === false) throw new Error(j.error ?? `Error ${r.status}`);
      setMsg({ ok: true, text: done });
      await load();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Failed.' });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.key, (posts ?? []).filter((p) => v.statuses.includes(p.status)).length])), [posts]);
  const shown = useMemo(() => {
    const v = VIEWS.find((x) => x.key === view) ?? VIEWS[0];
    const list = (posts ?? []).filter((p) => v.statuses.includes(p.status));
    // waiting / scheduled: soonest first; history: newest first
    return view === 'waiting' || view === 'scheduled' ? [...list].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)) : list;
  }, [posts, view]);

  const i = ov?.integrations;
  const tickOk = ov?.lastTick?.at ? Date.now() - Date.parse(ov.lastTick.at) < 5 * 60_000 : false;

  return (
    <>
      <section className="panel adm-card lc">
        <div className="lc-head">
          <h2>Marketing</h2>
          <span className="adm-muted">
            The marketing department runs every minute. Nothing reaches Discord or X without your approval here
            {ov && !ov.autopublish ? '' : ' (routine posts are auto-approved)'}. X posts go to Buffer
            {i?.xVia === 'buffer-drafts' ? ' as drafts: you press publish in Buffer.' : i?.xVia === 'buffer' ? ' and are published by Buffer.' : ', or you post them by hand.'}
          </span>
        </div>
        {err && <div className="lc-msg bad">{err}</div>}
        <div className="mk-status">
          <Pill ok={ov?.mode === 'live'} warn={ov?.mode === 'dry'} label="Mode" value={ov ? ov.mode.toUpperCase() : '…'} title="live = sends approved posts; dry = only records what it would send" />
          <Pill ok={tickOk} label="Scheduler" value={ov?.lastTick?.at ? ago(ov.lastTick.at) : '…'} title="Last run (every minute)" />
          <Pill ok={!!i?.discordBot} label="Discord bot" value={i?.discordBot ? `${i.discordChannels.length} channels` : 'off'} />
          <Pill ok={!!i?.discordCommands} label="Slash commands" value={i?.discordCommands ? '/ca /links /faq /devnet' : 'off'} />
          <Pill ok={!!i?.discordScamWatch} label="Scam watch" value={i?.discordScamWatch ? 'flags to #moderator-only' : 'off'} />
          <Pill ok={!!ov?.buffer?.ok} warn={!ov?.buffer} label="X via Buffer" value={ov?.buffer?.ok ? ov.buffer.channel?.replace('twitter:', '@') ?? 'ok' : (ov?.buffer?.error ?? i?.xVia ?? '…')} />
          <Pill ok={!!ov?.scanner?.ready} warn={!ov?.scanner?.ready} label="Game events" value={ov?.scanner?.ready ? 'watching' : 'reading history…'} />
        </div>
        {report?.data.platform && (
          <div className="adm-muted mk-report">
            Daily report {new Date(report.period_start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}: <b>{report.data.platform.activePlayers}</b> players (
            {report.data.platform.newPlayers} new) · <b>{report.data.platform.battles}</b> coinflips · <b>{report.data.platform.jackpotRounds}</b> jackpot rounds · full report in #moderator-only
          </div>
        )}
      </section>

      <section className="panel adm-card lc">
        <div className="mk-views">
          {VIEWS.map((v) => (
            <button key={v.key} className={`mk-view ${view === v.key ? 'on' : ''} ${v.key === 'waiting' && counts[v.key] ? 'hot' : ''}`} onClick={() => setView(v.key)}>
              {v.label} <span>{counts[v.key] ?? 0}</span>
            </button>
          ))}
          <button className="adm-btn mk-refresh" onClick={() => void load()}>
            Refresh
          </button>
        </div>
        {msg && <div className={`lc-msg ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</div>}
        {!posts && !err && <div className="adm-muted">Loading the queue…</div>}
        {posts && !shown.length && <div className="adm-muted mk-empty">Nothing here.</div>}
        <div className="mk-list">
          {shown.map((p) => (
            <PostCard key={p.id} p={p} busy={busy} act={act} />
          ))}
        </div>
      </section>

      <Composer busy={busy} act={act} />
    </>
  );
}

function Pill({ ok, warn, label, value, title }: { ok: boolean; warn?: boolean; label: string; value: string; title?: string }) {
  return (
    <div className={`mk-pill ${ok ? 'ok' : warn ? 'warn' : 'bad'}`} title={title}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

type Act = (key: string, action: object, done: string) => Promise<boolean | void>;

function PostCard({ p, busy, act }: { p: Post; busy: string | null; act: Act }) {
  const [editing, setEditing] = useState(false);
  const [texts, setTexts] = useState(p.parts.map((x) => x.text));
  const [url, setUrl] = useState('');
  const b = (k: string) => busy === `${p.id}:${k}`;
  const any = busy !== null;
  const where = p.platform === 'x' ? 'X' : `Discord #${p.target ?? '?'}`;
  const full = p.parts.map((x) => x.text).join('\n\n');

  return (
    <article className={`mk-post ${p.status}`}>
      <header>
        <span className={`mk-plat ${p.platform}`}>{where}</span>
        <span className="mk-cat">{p.category}</span>
        {p.parts.length > 1 && <span className="mk-cat">thread · {p.parts.length}</span>}
        <span className={`mk-st ${p.status}`}>{STATUS_LABEL[p.status]}</span>
        <span className="adm-muted mk-when">
          {p.status === 'published' ? `posted ${when(p.published_at)}` : `for ${when(p.scheduled_at)}`} · by {p.source.replace(/^event:/, 'game event: ')}
        </span>
      </header>
      {p.sensitive.length > 0 && <div className="mk-sens">Needs your eyes: {p.sensitive.map((s) => RULE_LABEL[s] ?? s).join(', ')}</div>}
      {p.last_error && p.status !== 'published' && <div className="lc-msg bad">Last error: {p.last_error}</div>}

      {editing ? (
        <div className="mk-edit">
          {texts.map((t, n) => (
            <textarea key={n} value={t} rows={Math.min(10, Math.max(3, t.split('\n').length + 1))} onChange={(e) => setTexts(texts.map((x, k) => (k === n ? e.target.value : x)))} />
          ))}
          <div className="mk-actions">
            <button
              className="adm-btn"
              disabled={any}
              onClick={() =>
                void act(`${p.id}:edit`, { action: 'edit', id: p.id, parts: p.parts.map((x, n) => ({ ...x, text: texts[n] })) }, 'Saved. It needs your approval again.').then((ok) => ok && setEditing(false))
              }
            >
              {b('edit') ? 'Sign in wallet…' : 'Save'}
            </button>
            <button className="adm-btn ghost" disabled={any} onClick={() => (setEditing(false), setTexts(p.parts.map((x) => x.text)))}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mk-parts">
          {p.parts.map((x, n) => (
            <div key={n} className="mk-part">
              {p.parts.length > 1 && <span className="mk-n">{n + 1}</span>}
              <p>{x.text}</p>
              {x.media?.map((m) =>
                m.kind === 'image' ? <img key={m.url} src={m.url} alt={m.alt ?? ''} loading="lazy" /> : <video key={m.url} src={m.url} controls muted preload="metadata" />,
              )}
            </div>
          ))}
        </div>
      )}

      {!editing && (
        <div className="mk-actions">
          {(p.status === 'needs_approval' || p.status === 'draft') && (
            <>
              <button className="adm-btn mk-approve" disabled={any} onClick={() => void act(`${p.id}:approve`, { action: 'approve', id: p.id }, 'Approved: it goes out at its scheduled time.')}>
                {b('approve') ? 'Sign in wallet…' : 'Approve'}
              </button>
              <button className="adm-btn ghost" disabled={any} onClick={() => void act(`${p.id}:reject`, { action: 'reject', id: p.id }, 'Rejected.')}>
                {b('reject') ? 'Sign in wallet…' : 'Reject'}
              </button>
            </>
          )}
          {p.status === 'approved' && (
            <button className="adm-btn ghost" disabled={any} onClick={() => void act(`${p.id}:cancel`, { action: 'cancel', id: p.id }, 'Cancelled.')}>
              {b('cancel') ? 'Sign in wallet…' : 'Cancel'}
            </button>
          )}
          {p.status === 'failed' && (
            <>
              <button className="adm-btn" disabled={any} onClick={() => void act(`${p.id}:retry`, { action: 'retry', id: p.id }, 'Queued again.')}>
                {b('retry') ? 'Sign in wallet…' : 'Retry'}
              </button>
              <button className="adm-btn ghost" disabled={any} onClick={() => void act(`${p.id}:cancel`, { action: 'cancel', id: p.id }, 'Cancelled.')}>
                Cancel
              </button>
            </>
          )}
          {p.status === 'manual' && (
            <>
              <a className="adm-btn" href={xIntent(p.parts[0]?.text ?? '')} target="_blank" rel="noreferrer">
                Open in X
              </a>
              {p.parts.length > 1 && (
                <button className="adm-btn ghost" onClick={() => void navigator.clipboard.writeText(full)}>
                  Copy thread
                </button>
              )}
              <input className="mk-url" placeholder="Link to your post (optional)" value={url} onChange={(e) => setUrl(e.target.value)} />
              <button className="adm-btn" disabled={any} onClick={() => void act(`${p.id}:posted`, { action: 'mark_posted', id: p.id, url: url.trim() || undefined }, 'Marked as posted.')}>
                {b('posted') ? 'Sign in wallet…' : 'Mark as posted'}
              </button>
            </>
          )}
          {['needs_approval', 'approved', 'failed', 'manual'].includes(p.status) && (
            <button className="adm-btn ghost" disabled={any} onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
          {p.external_url && (
            <a className="adm-btn ghost" href={p.external_url} target="_blank" rel="noreferrer">
              View post
            </a>
          )}
        </div>
      )}
    </article>
  );
}

function Composer({ busy, act }: { busy: string | null; act: Act }) {
  const [platform, setPlatform] = useState<'x' | 'discord'>('discord');
  const [target, setTarget] = useState('announcements');
  const [category, setCategory] = useState('community');
  const [text, setText] = useState('');
  const [at, setAt] = useState('');
  const limit = platform === 'x' ? 280 : 2000;
  // X threads: blank line + "---" splits parts
  const parts = text
    .split(/\n-{3,}\n/)
    .map((t) => t.trim())
    .filter(Boolean);
  const tooLong = parts.some((t) => t.length > limit);

  const submit = async () => {
    const post = {
      platform,
      target: platform === 'discord' ? target : null,
      category,
      parts: parts.map((t) => ({ text: t })),
      scheduled_at: at ? new Date(at).toISOString() : undefined,
    };
    const ok = await act('new', { action: 'create', post }, 'Queued. Approve it under "Waiting for you".');
    if (ok) {
      setText('');
      setAt('');
    }
  };

  return (
    <section className="panel adm-card lc">
      <div className="lc-head">
        <h2>New post</h2>
        <span className="adm-muted">
          Checked by the same rules as the agents (no invented contract address, no price promises, devnet stated). It lands in "Waiting for you" first. For an X thread, put a line with
          <code> --- </code>between tweets.
        </span>
      </div>
      <div className="mk-compose">
        <div className="mk-row">
          <select value={platform} onChange={(e) => setPlatform(e.target.value as 'x' | 'discord')}>
            <option value="discord">Discord</option>
            <option value="x">X</option>
          </select>
          {platform === 'discord' && (
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {DISCORD_TARGETS.map((t) => (
                <option key={t} value={t}>
                  #{t === 'mods' ? 'moderator-only' : t}
                </option>
              ))}
            </select>
          )}
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {['community', 'hype', 'gameplay', 'development', 'token'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <label className="adm-muted">
            Time{' '}
            <input type="datetime-local" value={at} min={toLocal(new Date().toISOString())} onChange={(e) => setAt(e.target.value)} />
          </label>
          <span className="adm-muted">{at ? '' : '(empty = as soon as approved)'}</span>
        </div>
        <textarea rows={6} value={text} placeholder={platform === 'x' ? 'Tweet text…' : 'Discord message…'} onChange={(e) => setText(e.target.value)} />
        <div className="mk-row">
          <span className={`adm-muted ${tooLong ? 'neg' : ''}`}>{parts.map((t) => `${t.length}/${limit}`).join(' · ') || `0/${limit}`}</span>
          <button className="adm-btn mk-approve" disabled={busy !== null || !parts.length || tooLong} onClick={() => void submit()}>
            {busy === 'new' ? 'Sign in wallet…' : 'Queue post'}
          </button>
        </div>
      </div>
    </section>
  );
}
