// #admin: the launch & operations roadmap. Source of truth is app/src/content/launch-checklist.md (statuses Claude
// sets from evidence); your own changes (status, ticks, notes) are saved on this device and win over the file.
//
// File format (one task per line, attributes indented underneath):
//   ## Section title
//   > optional one-line intro
//   - [ ] {id} Task text            [ ] TODO · [~] IN PROGRESS · [?] NEEDS VERIFICATION · [!] BLOCKED · [x] DONE
//     who: you | claude | both      (who does it; default you)
//     after: id1, id2               (dependencies: shown as waiting until those are DONE)
//     due: 2026-12-04T20:00Z        (shown, and overdue when passed)
//     note: free text               (shown under the task)
//     was: 2. Today (Wed 2 Dec)|old task text   (old checklist key: carries your old tick over)
//     milestone                     (highlighted)
import { useMemo, useState } from 'react';
import checklistSource from '../content/launch-checklist.md?raw';
import { type Bridge, BridgeBar, MODE_LABEL, type Mode, TaskActions, TaskResult, nextStatus, useBridge } from './ClaudeBridge';

export type Status = 'todo' | 'doing' | 'verify' | 'blocked' | 'done';
type Who = 'you' | 'claude' | 'both';
export type Task = {
  id: string; text: string; status: Status; who: Who; after: string[]; due?: number; note?: string; was?: string;
  milestone: boolean; section: string; order: number;
  /** who may execute it via the Claude bridge, and how CHECK verifies it (from the file) */
  mode: Mode; check?: string;
};
type Section = { title: string; intro?: string; tasks: Task[] };

const MARK: Record<string, Status> = { ' ': 'todo', '~': 'doing', '?': 'verify', '!': 'blocked', x: 'done', X: 'done' };
const LABEL: Record<Status, string> = { todo: 'TODO', doing: 'IN PROGRESS', verify: 'NEEDS VERIFICATION', blocked: 'BLOCKED', done: 'DONE' };
const WHO_LABEL: Record<Who, string> = { you: 'YOU', claude: 'CLAUDE', both: 'YOU + CLAUDE' };
const STORE = 'dw-admin-checklist-v2';
const LEGACY = 'dw-admin-checklist'; // v1: { "Section|task text": true }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);

export function parseChecklist(md: string): Section[] {
  const out: Section[] = [];
  let last: Task | null = null;
  let order = 0;
  for (const raw of md.split('\n')) {
    const h = raw.match(/^##\s+(.*)/);
    const it = raw.match(/^- \[( |~|\?|!|x|X)\]\s+(?:\{([\w-]+)\}\s+)?(.*)/);
    const attr = raw.match(/^\s{2,}(who|after|due|note|was|milestone|mode|check)\b:?\s*(.*)$/);
    const intro = raw.match(/^>\s?(.*)/);
    if (h) {
      out.push({ title: h[1].trim(), tasks: [] });
      last = null;
    } else if (it && out.length) {
      const sec = out[out.length - 1];
      last = { id: it[2] ?? slug(it[3]), text: it[3].trim(), status: MARK[it[1]], who: 'you', after: [], milestone: false, section: sec.title, order: order++, mode: 'user' };
      sec.tasks.push(last);
    } else if (attr && last) {
      const [, k, v] = attr;
      if (k === 'who' && (v === 'you' || v === 'claude' || v === 'both')) last.who = v;
      else if (k === 'after') last.after = v.split(',').map((s) => s.trim()).filter(Boolean);
      else if (k === 'due') last.due = Date.parse(v);
      else if (k === 'note') last.note = last.note ? `${last.note} ${v}` : v;
      else if (k === 'was') last.was = v;
      else if (k === 'milestone') last.milestone = true;
      else if (k === 'mode' && v in MODE_LABEL) last.mode = v as Mode;
      else if (k === 'check') last.check = v;
    } else if (intro && out.length && !out[out.length - 1].tasks.length) {
      out[out.length - 1].intro = intro[1];
    }
  }
  return out;
}

/** Tiny inline markdown: **bold** and `code`. */
const inline = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');

type Local = Record<string, { s?: Status; n?: string }>;

function loadLocal(sections: Section[]): Local {
  let local: Local = {};
  try {
    local = JSON.parse(localStorage.getItem(STORE) ?? '{}');
  } catch {
    /* corrupt: start clean */
  }
  // carry over ticks from the old checklist (keyed by "section|text"), once per task
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY) ?? '{}') as Record<string, boolean>;
    let changed = false;
    for (const s of sections)
      for (const t of s.tasks)
        if (t.was && legacy[t.was] === true && !local[t.id]?.s) {
          local[t.id] = { ...local[t.id], s: 'done' };
          changed = true;
        }
    if (changed) localStorage.setItem(STORE, JSON.stringify(local));
  } catch {
    /* no legacy ticks */
  }
  // one-time repair (4 Dec): early bridge checks downgraded finished tasks when Claude merely could not verify them
  try {
    if (!localStorage.getItem('dw-admin-repair-1')) {
      for (const s of sections)
        for (const t of s.tasks)
          if (t.status === 'done' && ['doing', 'blocked', 'verify'].includes(local[t.id]?.s ?? '')) local[t.id] = { ...local[t.id], s: undefined };
      localStorage.setItem(STORE, JSON.stringify(local));
      localStorage.setItem('dw-admin-repair-1', '1');
    }
  } catch {
    /* storage unavailable */
  }
  return local;
}

export function useChecklist() {
  const sections = useMemo(() => parseChecklist(checklistSource), []);
  const [local, setLocal] = useState<Local>(() => loadLocal(sections));
  const save = (next: Local) => {
    setLocal(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      /* storage blocked */
    }
  };
  const byId = useMemo(() => new Map(sections.flatMap((s) => s.tasks.map((t) => [t.id, t] as const))), [sections]);
  const status = (t: Task): Status => local[t.id]?.s ?? t.status;
  const setStatus = (t: Task, s: Status) => save({ ...local, [t.id]: { ...local[t.id], s: s === t.status ? undefined : s } });
  const setNote = (t: Task, n: string) => save({ ...local, [t.id]: { ...local[t.id], n: n.trim() || undefined } });
  const depsOpen = (t: Task) => t.after.map((d) => byId.get(d)).filter((d): d is Task => !!d && status(d) !== 'done');
  return { sections, local, byId, status, setStatus, setNote, depsOpen };
}
type Chk = ReturnType<typeof useChecklist>;

const shortDue = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
const plain = (s: string) => s.replace(/\*\*|`/g, '');
const cut = (s: string, n = 48) => (plain(s).length > n ? `${plain(s).slice(0, n - 1)}…` : plain(s));

function Chips({ chk, t, now }: { chk: Chk; t: Task; now: number }) {
  const st = chk.status(t);
  const overdue = t.due !== undefined && st !== 'done' && now > t.due;
  return (
    <>
      <span className={`chk-who ${t.who}`}>{WHO_LABEL[t.who]}</span>
      {t.due !== undefined && st !== 'done' && <span className={`chk-due ${overdue ? 'over' : ''}`}>{overdue ? 'OVERDUE · ' : ''}{shortDue(t.due)}</span>}
    </>
  );
}

/** The next 3-5 things to do: open, not blocked, dependencies done; overdue first, then due date, then roadmap order. */
export function NextActions({ chk }: { chk: Chk }) {
  const now = Date.now();
  const all = chk.sections.flatMap((s) => s.tasks);
  const open = all.filter((t) => chk.status(t) !== 'done');
  const ready = open.filter((t) => chk.status(t) !== 'blocked' && chk.depsOpen(t).length === 0);
  const rank = (t: Task) => [t.due !== undefined && now > t.due ? 0 : 1, t.due ?? Infinity, t.order] as const;
  ready.sort((a, b) => {
    const x = rank(a), y = rank(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  const mine = ready.filter((t) => t.who !== 'claude').slice(0, 5);
  const claude = ready.filter((t) => t.who === 'claude').slice(0, 3);
  const waiting = open.filter((t) => chk.status(t) !== 'blocked' && chk.depsOpen(t).length > 0).length;
  const blocked = open.filter((t) => chk.status(t) === 'blocked').length;
  const go = (id: string) => document.getElementById(`chk-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  return (
    <div className="chk-next">
      <div className="chk-next-head">
        <h3>Next actions</h3>
        <span className="adm-muted">
          {waiting} waiting on other tasks · {blocked} blocked · {open.length} open in total
        </span>
      </div>
      {mine.length === 0 ? (
        <p className="adm-muted">Nothing for you right now.</p>
      ) : (
        <ol>
          {mine.map((t) => (
            <li key={t.id} className={t.milestone ? 'ms' : ''}>
              <button type="button" onClick={() => go(t.id)}>
                <span className="chk-phase">{t.section}</span>
                <span className="chk-next-text" dangerouslySetInnerHTML={{ __html: inline(t.text) }} />
                <span className="chk-next-meta">
                  <span className={`chk-status ${chk.status(t)}`}>{LABEL[chk.status(t)]}</span>
                  <Chips chk={chk} t={t} now={now} />
                  {t.after.length > 0 && <span className="chk-dep ok">after {t.after.map((d) => cut(chk.byId.get(d)?.text ?? d, 28)).join(', ')} ✓</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {claude.length > 0 && (
        <div className="chk-next-claude">
          <b>Claude can do next</b> (just ask):{' '}
          {claude.map((t, i) => (
            <span key={t.id}>
              {i > 0 && ' · '}
              <button type="button" onClick={() => go(t.id)}>{cut(t.text, 60)}</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ chk, t, now, b }: { chk: Chk; t: Task; now: number; b: Bridge }) {
  const st = chk.status(t);
  const deps = chk.depsOpen(t);
  const myNote = chk.local[t.id]?.n ?? '';
  const [editing, setEditing] = useState(false);
  const ops = (
    <span className="chk-ops">
      <span className={`ops-mode ${t.mode}`}>{MODE_LABEL[t.mode]}</span>
      <TaskActions b={b} t={t} ctx={{ status: st, note: myNote || undefined, depStatus: Object.fromEntries(t.after.map((d) => [d, chk.byId.get(d) ? chk.status(chk.byId.get(d)!) : 'todo'])) }} />
    </span>
  );
  return (
    <div id={`chk-${t.id}`} className={`chk-row ${st} ${t.milestone ? 'ms' : ''}`}>
      <input type="checkbox" checked={st === 'done'} onChange={(e) => chk.setStatus(t, e.target.checked ? 'done' : t.status === 'done' ? 'todo' : t.status)} aria-label="Done" />
      <div className="chk-body">
        <span className="chk-text">
          {t.milestone && <b className="chk-star">★ MILESTONE</b>}
          <span dangerouslySetInnerHTML={{ __html: inline(t.text) }} />
        </span>
        <span className="chk-meta">
          <select className={`chk-status ${st}`} value={st} onChange={(e) => chk.setStatus(t, e.target.value as Status)} aria-label="Status">
            {(Object.keys(LABEL) as Status[]).map((s) => (
              <option key={s} value={s}>{LABEL[s]}</option>
            ))}
          </select>
          <Chips chk={chk} t={t} now={now} />
          {deps.length > 0 && <span className="chk-dep">waiting on: {deps.map((d) => cut(d.text, 34)).join(' · ')}</span>}
          <button type="button" className="chk-note-btn" onClick={() => setEditing((v) => !v)}>{myNote ? 'edit note' : '+ note'}</button>
          {st !== 'done' && ops}
        </span>
        {st === 'done' && ops}
        <TaskResult b={b} t={t} />
        {t.note && <small className="chk-note" dangerouslySetInnerHTML={{ __html: inline(t.note) }} />}
        {editing ? (
          <textarea
            className="chk-note-edit"
            defaultValue={myNote}
            autoFocus
            rows={2}
            placeholder="Your note (saved on this device)"
            onBlur={(e) => {
              chk.setNote(t, e.target.value);
              setEditing(false);
            }}
          />
        ) : (
          myNote && <small className="chk-note mine">Note: {myNote}</small>
        )}
      </div>
    </div>
  );
}

export function Checklist({ chk }: { chk: Chk }) {
  const now = Date.now();
  // results from the Claude bridge move the status (CHECK + PASS is the only way to DONE from Claude)
  const b = useBridge((id, e) => {
    const t = chk.byId.get(id);
    if (!t) return;
    const s = nextStatus(e, chk.status(t));
    if (s) chk.setStatus(t, s);
  });
  const all = chk.sections.flatMap((s) => s.tasks);
  const done = all.filter((t) => chk.status(t) === 'done').length;
  // ticked tasks are archived under each section ("N done · show"), so the open work stays on screen
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const toggle = (title: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(title)) n.delete(title);
      else n.add(title);
      return n;
    });
  return (
    <>
      <h3 className="lc-sub">
        Roadmap checklist <span className="adm-muted">{done} / {all.length} done · your ticks, statuses and notes are saved on this device</span>
      </h3>
      <BridgeBar b={b} />
      <div className="chk">
        {chk.sections.map((s) => {
          const d = s.tasks.filter((t) => chk.status(t) === 'done').length;
          return (
            <section key={s.title} className="chk-sec">
              <h4>
                {s.title} <span>{d} / {s.tasks.length}</span>
              </h4>
              {s.intro && d < s.tasks.length && <p className="chk-intro" dangerouslySetInnerHTML={{ __html: inline(s.intro) }} />}
              {s.tasks
                .filter((t) => chk.status(t) !== 'done')
                .map((t) => (
                  <Row key={t.id} chk={chk} t={t} now={now} b={b} />
                ))}
              {d > 0 && (
                <button className="chk-archive" onClick={() => toggle(s.title)} aria-expanded={open.has(s.title)}>
                  {open.has(s.title) ? '▾' : '▸'} {d === s.tasks.length ? 'All done' : `${d} done`} · {open.has(s.title) ? 'hide' : 'show'}
                </button>
              )}
              {open.has(s.title) &&
                s.tasks
                  .filter((t) => chk.status(t) === 'done')
                  .map((t) => <Row key={t.id} chk={chk} t={t} now={now} b={b} />)}
            </section>
          );
        })}
      </div>
    </>
  );
}
