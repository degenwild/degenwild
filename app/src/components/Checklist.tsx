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
//     why: plain-English reason      (shown as "Why this matters")
//     done: success criteria         (shown as "Done when")
import { useMemo, useState } from 'react';
import checklistSource from '../content/launch-checklist.md?raw';
import { MODE_LABEL, type Mode } from './ClaudeBridge';

export type Status = 'todo' | 'doing' | 'verify' | 'blocked' | 'done';
type Who = 'you' | 'claude' | 'both';
export type Task = {
  id: string; text: string; status: Status; who: Who; after: string[]; due?: number; note?: string; was?: string;
  milestone: boolean; section: string; order: number;
  /** who may execute it via the Claude bridge, and how CHECK verifies it (from the file) */
  mode: Mode; check?: string;
  /** plain-English context for the guided plan */
  why?: string; done?: string;
};
export type Section = { title: string; intro?: string; tasks: Task[] };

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
    const attr = raw.match(/^\s{2,}(who|after|due|note|was|milestone|mode|check|why|done)\b:?\s*(.*)$/);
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
      else if (k === 'why') last.why = v;
      else if (k === 'done') last.done = v;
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
  // one-time (5 Dec): pre-demo is now automated (pg_cron demo-on-launch) and DONE in the file; drop a stale local status
  try {
    if (!localStorage.getItem('dw-admin-repair-2')) {
      if (local['pre-demo']?.s && local['pre-demo'].s !== 'done') local['pre-demo'] = { ...local['pre-demo'], s: undefined };
      localStorage.setItem(STORE, JSON.stringify(local));
      localStorage.setItem('dw-admin-repair-2', '1');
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
  // A task ticked [x] in launch-checklist.md (with evidence) is done everywhere: an older status saved in this
  // browser (e.g. from an earlier Run with Claude) must not hide that.
  const status = (t: Task): Status => (t.status === 'done' ? 'done' : (local[t.id]?.s ?? t.status));
  const setStatus = (t: Task, s: Status) => save({ ...local, [t.id]: { ...local[t.id], s: s === t.status ? undefined : s } });
  const setNote = (t: Task, n: string) => save({ ...local, [t.id]: { ...local[t.id], n: n.trim() || undefined } });
  const depsOpen = (t: Task) => t.after.map((d) => byId.get(d)).filter((d): d is Task => !!d && status(d) !== 'done');
  return { sections, local, byId, status, setStatus, setNote, depsOpen };
}

export const LABEL_OF = LABEL;
export const WHO_OF = WHO_LABEL;
export type Chk = ReturnType<typeof useChecklist>;
export { inline };
