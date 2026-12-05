// #admin → Launch plan: a guided view of the launch checklist (app/src/content/launch-checklist.md).
// Same data, same local ticks/notes (useChecklist) and the same Claude bridge (DO / CHECK through the local ops worker).
// Nothing here marks a task done by itself: only a CHECK that PASSes (nextStatus) or your own tick does.
import { useEffect, useState } from 'react';
import { LaunchDay } from './LaunchDay';
import { CLUSTER } from '../config';
import { type Chk, LABEL_OF, type Status, type Task, WHO_OF, inline } from './Checklist';
import { type Bridge, BridgeBar, type Entry, TaskActions, TaskResult, nextStatus, useBridge } from './ClaudeBridge';

const plain = (s: string) => s.replace(/\*\*|`/g, '');
const shortDue = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
/** Section titles without the date in brackets: "Launch minute (Sun 6 Dec 18:00 CET = 17:00 UTC)" → "Launch minute". */
const phaseName = (s: string) => s.replace(/\s*\(.*\)\s*$/, '');

/** What Claude does for this task, from its mode (the worker enforces it: no commits, deploys or transactions). */
const CLAUDE_DOES: Record<Task['mode'], string> = {
  claude: 'Claude does the work on your computer: reads the code, makes the change and runs the checks. It does not commit, deploy or send transactions. Then it checks the result with evidence.',
  joint: 'Claude does its part and the checks it can run, then lists exactly which steps are yours.',
  verify: 'You do this step. Claude then checks it independently, with evidence, and marks it done only if it passes.',
  user: 'Manual: only you can do this (your accounts or devices). Claude can write out the exact steps and check what is publicly visible afterwards.',
  external: 'Needs you: your wallet, accounts or approval. Claude cannot do it for you; it checks the result afterwards.',
};
const MANUAL: Record<Task['mode'], string> = {
  claude: 'No',
  joint: 'Partly: some steps are yours',
  verify: 'Yes: you do it, Claude checks it',
  user: 'Yes: manual task',
  external: 'Yes: needs your wallet, accounts or approval',
};
/** Systems a task touches, read from its own text. */
const SYSTEMS: [RegExp, string][] = [
  [/mainnet/i, 'Mainnet'],
  [/program|instruction|escrow|VRF|PDA|tests?\b|upgrade|deploy/i, 'Solana program'],
  [/wallet|SOL\b|treasury|rewards|bankroll/i, 'Wallets / SOL'],
  [/vercel|env/i, 'Vercel'],
  [/supabase|cron|chat/i, 'Supabase'],
  [/discord/i, 'Discord'],
  [/\bX\b|thread|tweet/i, 'X'],
  [/pump\.fun|\$WILD|coin|mint/i, '$WILD / pump.fun'],
  [/site|banner|FAQ|lobby|page|leaderboard|text|faucet/i, 'Website'],
];
const touches = (t: Task) => SYSTEMS.filter(([re]) => re.test(t.text)).map(([, n]) => n);
/** Steps that touch money, mainnet or deploys: confirm before starting a Claude run. */
const RISKY = /mainnet|deploy|upgrade|claim|treasury|transaction|\bSOL\b|multisig|key/i;
const risky = (t: Task) => t.mode === 'external' || RISKY.test(t.text);

/** The one action the main button runs: DO for tasks Claude can execute, CHECK for the rest or once Claude has done it. */
const primary = (t: Task, st: Status): 'do' | 'check' => (st === 'verify' || !(t.mode === 'claude' || t.mode === 'joint') ? 'check' : 'do');

type Outcome = { label: string; tone: 'ok' | 'bad' | 'warn' | 'info' | 'busy'; text?: string };
function outcome(b: Bridge, t: Task): Outcome | null {
  const j = b.jobs[t.id];
  if (j && (j.status === 'queued' || j.status === 'running'))
    return { label: 'Running', tone: 'busy', text: j.status === 'queued' ? `Queued #${j.queuePosition}` : `${j.action === 'do' ? 'Working' : 'Checking'} · ${j.operation} · ${j.steps} steps` };
  const e: Entry | undefined = b.last[t.id];
  if (!e) return null;
  // Done in the checklist: an older failed/partial run is history, not the task's state.
  if (t.status === 'done' && e.result !== 'PASS') return null;
  const text = e.error ?? e.summary ?? undefined;
  switch (e.result) {
    case 'PASS':
      return { label: 'Completed', tone: 'ok', text };
    case 'COMPLETED':
      return { label: 'Done by Claude · needs a check', tone: 'warn', text };
    case 'PARTIAL':
      return { label: 'Partly done', tone: 'warn', text };
    case 'FAIL':
      return { label: 'Failed', tone: 'bad', text };
    case 'BLOCKED':
      return { label: 'Blocked', tone: 'bad', text };
    case 'NEEDS_YOUR_ATTENTION':
      return { label: 'Needs your input', tone: 'info', text };
    default:
      return { label: 'Failed', tone: 'bad', text: text ?? 'The Claude run stopped with an error.' };
  }
}

/** Launch timeline. The mainnet switch can come within the first hour after the coin, so security (E) is finished before
 *  the coin, and the GO / NO-GO (D) and the switch (F) follow straight after the launch checks (A). Devnet upkeep (B) and
 *  growth (C) come after. Everything up to F is launch-critical. */
const TIMELINE: RegExp[] = [/before the coin/i, /phase e\b/i, /launch minute/i, /phase a\b/i, /phase d\b/i, /phase f\b/i, /phase b\b/i, /phase c\b/i];
const LAST_CRITICAL = 5;
const phaseRank = (title: string) => {
  const i = TIMELINE.findIndex((re) => re.test(title));
  return i < 0 ? -1 : i; // unknown sections (Done history) keep their place at the top
};
const critSection = (title: string) => {
  const r = phaseRank(title);
  return r >= 0 && r <= LAST_CRITICAL;
};
export const isCritical = (t: Task) => critSection(t.section);

/** Ready = open, not blocked, every dependency done. Order: launch-critical first, then in progress, then overdue, then roadmap order (milestones first within a phase). */
export function planOf(chk: Chk) {
  const now = Date.now();
  const all = chk.sections.flatMap((s) => s.tasks);
  const open = all.filter((t) => chk.status(t) !== 'done');
  const blocked = open.filter((t) => chk.status(t) === 'blocked');
  const ready = open.filter((t) => chk.status(t) !== 'blocked' && chk.depsOpen(t).length === 0);
  const key = (t: Task) => {
    const st = chk.status(t);
    return [isCritical(t) ? 0 : 1, st === 'doing' || st === 'verify' ? 0 : 1, t.due !== undefined && now > t.due ? 0 : 1, phaseRank(t.section), t.milestone ? 0 : 1, t.order];
  };
  ready.sort((a, b) => {
    const x = key(a), y = key(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  });
  const overdue = ready.filter((t) => t.due !== undefined && now > t.due);
  const critical = open.filter(isCritical);
  return { all, open, ready, blocked, overdue, critical, done: all.length - open.length };
}

function Overview({ chk, plan, b }: { chk: Chk; plan: ReturnType<typeof planOf>; b: Bridge }) {
  const pct = plan.all.length ? Math.round((plan.done / plan.all.length) * 100) : 0;
  const phase = plan.ready[0]?.section ?? plan.open[0]?.section;
  const waiting = plan.open.length - plan.ready.length - plan.blocked.length;
  return (
    <div className="lp-over">
      <div className="lp-over-top">
        <div>
          <span className="lp-k">Launch progress</span>
          <b className="lp-pct">{pct}%</b>
        </div>
        <div className="lp-stats">
          <span><b>{plan.done}</b> done</span>
          <span><b>{plan.open.length}</b> to go</span>
          <span className={plan.critical.length ? 'crit' : ''}><b>{plan.critical.length}</b> launch-critical left</span>
          <span><b>{waiting}</b> waiting on others</span>
        </div>
      </div>
      <div className="lp-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="lp-facts">
        <span><em>Phase</em> {phase ? phaseName(phase) : 'All done'}</span>
        <span><em>Network</em> <b className={`lp-net ${CLUSTER}`}>{CLUSTER.toUpperCase()}</b></span>
        <span><em>Claude</em> <b className={`lp-dot ${b.state}`}>{b.state === 'ready' ? (b.running.length ? `Working on ${b.running.length}` : 'Connected') : b.state === 'checking' ? 'Checking…' : 'Not connected'}</b></span>
        <span className={plan.blocked.length ? 'lp-warn' : ''}>
          <em>Blockers</em> {plan.blocked.length ? plan.blocked.map((t) => plain(t.text).slice(0, 40)).join(' · ') : 'None'}
        </span>
        {plan.overdue.length > 0 && (
          <span className="lp-warn">
            <em>Overdue</em> {plan.overdue.length}
          </span>
        )}
      </div>
      {chk.sections.length === 0 && <p className="adm-muted">Checklist file is empty.</p>}
    </div>
  );
}

/** The main button: runs the same bridge job as DO / CHECK WITH CLAUDE, after a confirm when money, mainnet or deploys are involved. */
function RunButton({ chk, b, t, big }: { chk: Chk; b: Bridge; t: Task; big?: boolean }) {
  const st = chk.status(t);
  const action = primary(t, st);
  const job = b.jobs[t.id];
  const busy = !!job && (job.status === 'queued' || job.status === 'running');
  const last = b.last[t.id];
  const failed = !!last && (last.result === 'FAIL' || last.result === 'ERROR' || !last.result);
  const [err, setErr] = useState('');
  const go = () => {
    if (
      risky(t) &&
      !window.confirm(
        `This step involves ${t.mode === 'external' ? 'your wallet, accounts or approval' : 'mainnet, SOL or a deploy'}.\n\nClaude will ${action === 'do' ? 'work on it' : 'check it'} on your computer and report back. It will not deploy, commit, move SOL or send transactions.\n\nStart?`,
      )
    )
      return;
    setErr('');
    const depStatus = Object.fromEntries(t.after.map((d) => [d, chk.byId.get(d) ? chk.status(chk.byId.get(d)!) : 'todo']));
    b.run(t, action, { status: st, note: chk.local[t.id]?.n, depStatus }).catch((e: Error) => setErr(e.message));
  };
  return (
    <div className="lp-run">
      <button type="button" className={`lp-btn ${big ? 'big' : ''}`} disabled={b.state !== 'ready' || busy} onClick={go}>
        {busy ? 'Running…' : failed ? 'Retry with Claude' : 'Run with Claude'}
      </button>
      <span className="lp-run-what">{action === 'do' ? 'Claude does it, then checks it' : 'Claude checks it with evidence'}</span>
      {busy && (
        <button type="button" className="lp-link" onClick={() => b.cancel(t.id)}>
          Stop
        </button>
      )}
      {err && <span className="lp-err">Could not start: {err}</span>}
    </div>
  );
}

function Result({ b, t }: { b: Bridge; t: Task }) {
  const o = outcome(b, t);
  if (!o) return null;
  return (
    <div className={`lp-result ${o.tone}`}>
      <b>{o.label}</b>
      {o.text && <span>{o.text}</span>}
    </div>
  );
}

function NextStep({ chk, b, t }: { chk: Chk; b: Bridge; t: Task }) {
  const st = chk.status(t);
  const manual = t.mode === 'user' || t.mode === 'external';
  const sys = touches(t);
  return (
    <div className="lp-next">
      <div className="lp-next-head">
        <span className="lp-eyebrow">Your next step</span>
        <span className="lp-tags">
          {isCritical(t) && <span className="lp-tag crit">Launch-critical</span>}
          <span className="lp-tag">{phaseName(t.section)}</span>
          {t.milestone && <span className="lp-tag key">Key step</span>}
          {t.due !== undefined && <span className={`lp-tag ${Date.now() > t.due ? 'over' : ''}`}>{Date.now() > t.due ? 'Overdue · ' : 'Due '}{shortDue(t.due)}</span>}
          {st !== 'todo' && <span className="lp-tag">{LABEL_OF[st]}</span>}
        </span>
      </div>
      <h2 className="lp-title" dangerouslySetInnerHTML={{ __html: inline(t.text) }} />
      {t.note && <p className="lp-note" dangerouslySetInnerHTML={{ __html: inline(t.note) }} />}
      <div className="lp-grid">
        <div>
          <h4>Why this matters</h4>
          <p>{t.why ?? 'Part of the launch plan for this phase.'}</p>
        </div>
        <div>
          <h4>What Claude will do</h4>
          <p>{CLAUDE_DOES[t.mode]}</p>
        </div>
        <div>
          <h4>Expected result</h4>
          <p>{t.done ?? (t.check ? plain(t.check) : 'The task passes its check.')}</p>
        </div>
      </div>
      {manual && (
        <p className="lp-manual">
          <b>Manual step.</b> Do it yourself first, then press Run with Claude to check it. If Claude can't see the result, mark it done yourself below.
        </p>
      )}
      <RunButton chk={chk} b={b} t={t} big />
      {b.state !== 'ready' && <p className="lp-hint">Connect the Claude bridge (below) to run this from here.</p>}
      <Result b={b} t={t} />
      <div className="lp-next-foot">
        {sys.length > 0 && <span>Touches: {sys.join(' · ')}</span>}
        {manual && (
          <button type="button" className="lp-link" onClick={() => window.confirm('Mark this step done yourself?') && chk.setStatus(t, 'done')}>
            I did it, mark done
          </button>
        )}
      </div>
    </div>
  );
}

function Detail({ chk, b, t }: { chk: Chk; b: Bridge; t: Task }) {
  const st = chk.status(t);
  const deps = chk.depsOpen(t);
  const myNote = chk.local[t.id]?.n ?? '';
  const sys = touches(t);
  return (
    <div className="lp-detail">
      {t.note && <p className="lp-note" dangerouslySetInnerHTML={{ __html: inline(t.note) }} />}
      <dl>
        {t.why && (
          <>
            <dt>Why it matters</dt>
            <dd>{t.why}</dd>
          </>
        )}
        <dt>What Claude will do</dt>
        <dd>{CLAUDE_DOES[t.mode]}</dd>
        <dt>Manual work</dt>
        <dd>{MANUAL[t.mode]}</dd>
        {sys.length > 0 && (
          <>
            <dt>Touches</dt>
            <dd>{sys.join(' · ')}</dd>
          </>
        )}
        <dt>Done when</dt>
        <dd>{t.done ?? (t.check ? plain(t.check) : '—')}</dd>
        {t.after.length > 0 && (
          <>
            <dt>Needs first</dt>
            <dd>
              {t.after.map((d) => {
                const x = chk.byId.get(d);
                const ok = !deps.some((o) => o.id === d);
                return (
                  <span key={d} className={`lp-dep ${ok ? 'ok' : ''}`}>
                    {ok ? '✓' : '○'} {x ? plain(x.text).slice(0, 60) : d}
                  </span>
                );
              })}
            </dd>
          </>
        )}
      </dl>
      {st !== 'done' && <RunButton chk={chk} b={b} t={t} />}
      <Result b={b} t={t} />
      <details className="lp-more">
        <summary>Technical details & manual controls</summary>
        <div className="lp-more-body">
          {t.check && (
            <p>
              <b>How Claude checks it:</b> {t.check}
            </p>
          )}
          <div className="lp-ctrl">
            <label>
              Status{' '}
              <select value={st} onChange={(e) => chk.setStatus(t, e.target.value as Status)}>
                {(Object.keys(LABEL_OF) as Status[]).map((s) => (
                  <option key={s} value={s}>
                    {LABEL_OF[s]}
                  </option>
                ))}
              </select>
            </label>
            <span className="lp-muted">Who: {WHO_OF[t.who]}</span>
          </div>
          <div className="chk-ops">
            <TaskActions b={b} t={t} ctx={{ status: st, note: myNote || undefined, depStatus: Object.fromEntries(t.after.map((d) => [d, chk.byId.get(d) ? chk.status(chk.byId.get(d)!) : 'todo'])) }} />
          </div>
          <TaskResult b={b} t={t} />
          <textarea
            className="chk-note-edit"
            defaultValue={myNote}
            rows={2}
            placeholder="Your note (saved on this device)"
            onBlur={(e) => e.target.value.trim() !== myNote && chk.setNote(t, e.target.value)}
          />
        </div>
      </details>
    </div>
  );
}

function TaskRow({ chk, b, t, open, onToggle }: { chk: Chk; b: Bridge; t: Task; open: boolean; onToggle: () => void }) {
  const st = chk.status(t);
  const deps = chk.depsOpen(t);
  const over = t.due !== undefined && st !== 'done' && Date.now() > t.due;
  const o = outcome(b, t);
  return (
    <div id={`chk-${t.id}`} className={`lp-row ${st} ${open ? 'open' : ''}`}>
      <div className="lp-row-main">
        <button
          type="button"
          className={`lp-tick ${st}`}
          title={st === 'done' ? 'Done (click to reopen)' : 'Mark done'}
          aria-label={st === 'done' ? 'Reopen task' : 'Mark task done'}
          onClick={() => chk.setStatus(t, st === 'done' ? (t.status === 'done' ? 'todo' : t.status) : 'done')}
        >
          {st === 'done' ? '✓' : ''}
        </button>
        <button type="button" className="lp-row-text" onClick={onToggle} aria-expanded={open}>
          <span className="lp-row-title">{plain(t.text)}</span>
          <span className="lp-row-meta">
            {t.milestone && <span className="lp-tag key">Key</span>}
            {over && <span className="lp-tag over">Overdue</span>}
            {st === 'blocked' && <span className="lp-tag over">Blocked</span>}
            {(st === 'doing' || st === 'verify') && <span className="lp-tag">{LABEL_OF[st]}</span>}
            {st !== 'done' && deps.length > 0 && <span className="lp-tag dim">Waiting</span>}
            {o && !(st === 'blocked' && o.label === 'Blocked') && <span className={`lp-tag res ${o.tone}`}>{o.label}</span>}
            <span className="lp-who">{t.mode === 'claude' ? 'Claude' : t.mode === 'user' || t.mode === 'external' ? 'You' : t.mode === 'verify' ? 'You + check' : 'Both'}</span>
            <span className="lp-chev">{open ? '▾' : '▸'}</span>
          </span>
        </button>
      </div>
      {open && <Detail chk={chk} b={b} t={t} />}
    </div>
  );
}

function AllTasks({ chk, b, current, focus }: { chk: Chk; b: Bridge; current?: string; focus: { id: string; n: number } | null }) {
  const [openSec, setOpenSec] = useState<Set<string>>(() => new Set(current ? [current] : []));
  const [openTask, setOpenTask] = useState<string | null>(null);
  useEffect(() => {
    const t = focus && chk.byId.get(focus.id);
    if (!t) return;
    setOpenSec((o) => new Set(o).add(t.section));
    setOpenTask(t.id);
    setTimeout(() => document.getElementById(`chk-${t.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showDone, setShowDone] = useState<Set<string>>(() => new Set());
  const flip = (set: Set<string>, k: string) => {
    const n = new Set(set);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  };
  return (
    <div className="lp-all">
      {[...chk.sections].sort((a, b) => phaseRank(a.title) - phaseRank(b.title)).map((s) => {
        const done = s.tasks.filter((t) => chk.status(t) === 'done');
        const left = s.tasks.length - done.length;
        const isOpen = openSec.has(s.title);
        const pct = s.tasks.length ? (done.length / s.tasks.length) * 100 : 0;
        return (
          <section key={s.title} className={`lp-sec ${isOpen ? 'open' : ''} ${critSection(s.title) && left ? 'crit' : ''}`}>
            <button type="button" className="lp-sec-head" onClick={() => setOpenSec((o) => flip(o, s.title))} aria-expanded={isOpen}>
              <span className="lp-chev">{isOpen ? '▾' : '▸'}</span>
              <span className="lp-sec-title">{s.title}</span>
              {critSection(s.title) && left > 0 && <span className="lp-tag crit">Launch-critical</span>}
              <span className="lp-sec-bar">
                <i style={{ width: `${pct}%` }} />
              </span>
              <span className="lp-sec-count">{left ? `${left} left` : 'Done'}</span>
            </button>
            {isOpen && (
              <div className="lp-sec-body">
                {s.intro && left > 0 && <p className="lp-intro" dangerouslySetInnerHTML={{ __html: inline(s.intro) }} />}
                {s.tasks
                  .filter((t) => chk.status(t) !== 'done')
                  .map((t) => (
                    <TaskRow key={t.id} chk={chk} b={b} t={t} open={openTask === t.id} onToggle={() => setOpenTask((x) => (x === t.id ? null : t.id))} />
                  ))}
                {done.length > 0 && (
                  <button type="button" className="lp-link lp-done-toggle" onClick={() => setShowDone((o) => flip(o, s.title))}>
                    {showDone.has(s.title) ? 'Hide' : 'Show'} {done.length} done
                  </button>
                )}
                {showDone.has(s.title) &&
                  done.map((t) => <TaskRow key={t.id} chk={chk} b={b} t={t} open={openTask === t.id} onToggle={() => setOpenTask((x) => (x === t.id ? null : t.id))} />)}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Every Claude job the worker is running or has queued: survives page refreshes (the bridge re-syncs from the worker). */
function Working({ chk, b, onOpen }: { chk: Chk; b: Bridge; onOpen: (id: string) => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!b.running.length) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [b.running.length]);
  if (!b.running.length) return null;
  const list = [...b.running].sort((x, y) => (x.status === 'running' ? 0 : 1) - (y.status === 'running' ? 0 : 1) || x.queuePosition - y.queuePosition);
  return (
    <div className="lp-working">
      <span className="lp-eyebrow">Claude is working</span>
      {list.map((j) => {
        const t = chk.byId.get(j.taskId);
        const secs = j.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(j.startedAt)) / 1000)) : 0;
        return (
          <div key={j.id} className={`lp-job ${j.status}`}>
            <span className="lp-job-dot" />
            <button type="button" className="lp-job-title" onClick={() => onOpen(j.taskId)}>
              {t ? plain(t.text) : j.taskId}
            </button>
            <span className="lp-job-meta">
              {j.status === 'queued'
                ? `Queued #${j.queuePosition}`
                : `${j.action === 'do' ? 'Doing' : 'Checking'} · ${j.operation} · ${j.steps} steps · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`}
            </span>
            <button type="button" className="lp-link" onClick={() => b.cancel(j.taskId)}>
              Stop
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function LaunchPlan({ chk }: { chk: Chk }) {
  // Bridge results move statuses exactly as before: only CHECK + PASS gives DONE; a DO run never does.
  const b = useBridge((id, e) => {
    const t = chk.byId.get(id);
    if (!t) return;
    const s = nextStatus(e, chk.status(t));
    if (s) chk.setStatus(t, s);
  });
  const plan = planOf(chk);
  const next = plan.ready[0];
  const upcoming = plan.ready.slice(1, 4);
  const [all, setAll] = useState(false);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const openTask = (id: string) => {
    setAll(true);
    setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }));
  };

  return (
    <section className="panel adm-card lp">
      <Overview chk={chk} plan={plan} b={b} />
      <LaunchDay chk={chk} onOpen={openTask} />
      <Working chk={chk} b={b} onOpen={openTask} />

      {next ? (
        <NextStep chk={chk} b={b} t={next} />
      ) : (
        <div className="lp-next empty">
          <span className="lp-eyebrow">Your next step</span>
          <h2 className="lp-title">{plan.open.length ? 'Everything open is waiting on a blocker' : 'Every task is done'}</h2>
          {plan.blocked.length > 0 && <p className="lp-note">Clear the blockers listed above to continue.</p>}
        </div>
      )}

      {upcoming.length > 0 && (
        <div className="lp-up">
          <h3>Coming up</h3>
          {upcoming.map((t) => {
            const o = outcome(b, t);
            return (
              <button key={t.id} type="button" className={`lp-up-row ${isCritical(t) ? 'crit' : ''}`} onClick={() => openTask(t.id)}>
                <span className="lp-up-title">{plain(t.text)}</span>
                <span className="lp-up-why">{t.why ?? phaseName(t.section)}</span>
                <span className="lp-up-st">{o ? o.label : t.mode === 'claude' ? 'Claude can do it' : t.mode === 'user' || t.mode === 'external' ? 'Manual' : 'Ready'}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="lp-foot">
        <button type="button" className="lp-all-btn" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? 'Hide all tasks' : `View all tasks (${plan.open.length} open)`}
        </button>
        <BridgeBar b={b} />
      </div>
      {all && <AllTasks chk={chk} b={b} current={next?.section} focus={focus} />}
    </section>
  );
}
