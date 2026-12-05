// #admin roadmap ↔ Claude Code, through the local ops worker (app/scripts/ops-worker/worker.mjs).
// The browser talks to http://127.0.0.1:4777 on YOUR computer only; nothing goes through the public site's servers.
// The pairing token is pasted once and kept in this browser's localStorage (never in the site's code).
// Statuses change only from CHECK results with evidence (PASS → DONE); a DO result never marks a task DONE.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Status, Task } from './Checklist';

export type Mode = 'claude' | 'verify' | 'joint' | 'user' | 'external';
export const MODE_LABEL: Record<Mode, string> = {
  claude: 'CLAUDE CAN DO',
  verify: 'CLAUDE VERIFIES',
  joint: 'JOINT',
  user: 'YOU ONLY',
  external: 'NEEDS YOUR APPROVAL',
};
type Result = 'PASS' | 'FAIL' | 'PARTIAL' | 'BLOCKED' | 'NEEDS_YOUR_ATTENTION' | 'COMPLETED';
type Evidence = { check: string; how: string; observed: string; ok: boolean };
export type Entry = {
  at: string;
  finishedAt?: string;
  jobId: string;
  action: 'do' | 'check';
  mode: string;
  agent: string;
  result: Result | 'ERROR' | null;
  summary: string | null;
  evidence: Evidence[];
  user_actions: string[];
  outstanding: string[];
  commands: string[];
  steps: number;
  denied: string[];
  files_changed: string[];
  error: string | null;
};
export type Job = {
  id: string;
  taskId: string;
  action: 'do' | 'check';
  status: 'queued' | 'running' | 'done' | 'error';
  operation: string;
  steps: number;
  recent: string[];
  startedAt: string | null;
  queuePosition: number;
  entry: Entry | null;
  error: string | null;
};

const URL_KEY = 'dw-ops-url';
const TOKEN_KEY = 'dw-ops-token';
const LAST_KEY = 'dw-ops-last'; // last result per task, so results survive a closed worker
const read = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d;
  } catch {
    return d;
  }
};

/** What a finished job does to the task's status. Only CHECK + PASS (with evidence, enforced by the worker) gives DONE. */
export function nextStatus(e: Entry, current: Status): Status | null {
  if (e.result === 'ERROR' || !e.result) return null;
  if (e.action === 'check') {
    // A check only moves a task forward, or back on a proven FAIL. BLOCKED / NEEDS YOUR ATTENTION mean Claude could not
    // verify it: that is shown on the result chip, and the task's own status stays what it was.
    if (e.result === 'PASS') return 'done';
    if (e.result === 'FAIL') return current === 'done' ? 'todo' : null;
    if (e.result === 'PARTIAL') return current === 'todo' ? 'doing' : null;
    return null;
  }
  if (e.result === 'COMPLETED') return 'verify'; // done by Claude, not yet verified: run CHECK
  if (e.result === 'PARTIAL') return 'doing';
  return null;
}

export function useBridge(onResult: (taskId: string, e: Entry) => void) {
  const [url, setUrl] = useState(() => localStorage.getItem(URL_KEY) ?? 'http://127.0.0.1:4777');
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? '');
  const [state, setState] = useState<'checking' | 'offline' | 'unpaired' | 'ready'>('checking');
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [last, setLast] = useState<Record<string, Entry>>(() => read(LAST_KEY, {}));
  const cb = useRef(onResult);
  cb.current = onResult;
  const lastRef = useRef(last);
  lastRef.current = last;
  const seen = useRef(new Set<string>(Object.values(last).map((e) => e.jobId)));

  const call = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      const r = await fetch(`${url}${path}`, { ...init, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
      const j = (await r.json().catch(() => ({}))) as T & { error?: string };
      if (!r.ok) throw new Error(j.error ?? `worker ${r.status}`);
      return j;
    },
    [url, token],
  );

  const probe = useCallback(async () => {
    try {
      const h = await call<{ paired: boolean }>('/health');
      setState(h.paired ? 'ready' : 'unpaired');
      // pick up jobs that were started before a page refresh (or in another tab): the poller below then follows them
      if (h.paired) {
        const r = await call<{ jobs: Job[] }>('/jobs').catch(() => null);
        const active = (r?.jobs ?? []).filter((j) => j.status === 'queued' || j.status === 'running');
        if (active.length) setJobs((m) => ({ ...m, ...Object.fromEntries(active.map((j) => [j.taskId, j])) }));
        // results that finished while this page was closed: record them once (same path as a live result)
        for (const j of r?.jobs ?? []) {
          if ((j.status !== 'done' && j.status !== 'error') || !j.entry) continue;
          if (seen.current.has(j.entry.jobId)) continue;
          seen.current.add(j.entry.jobId);
          const known = lastRef.current[j.taskId];
          if (known && Date.parse(known.finishedAt ?? known.at) >= Date.parse(j.entry.finishedAt ?? j.entry.at)) continue;
          setLast((m) => {
            const next = { ...m, [j.taskId]: j.entry! };
            localStorage.setItem(LAST_KEY, JSON.stringify(next));
            return next;
          });
          cb.current(j.taskId, j.entry);
        }
      }
    } catch {
      setState('offline');
    }
  }, [call]);
  useEffect(() => {
    void probe();
    const t = setInterval(probe, 20_000);
    return () => clearInterval(t);
  }, [probe]);

  // poll running jobs
  const active = Object.values(jobs).filter((j) => j.status === 'queued' || j.status === 'running');
  useEffect(() => {
    if (!active.length) return;
    const t = setInterval(async () => {
      for (const j of active) {
        const v = await call<Job>(`/jobs/${j.id}`).catch(() => null);
        if (!v) continue;
        setJobs((m) => ({ ...m, [v.taskId]: v }));
        if ((v.status === 'done' || v.status === 'error') && v.entry) {
          setLast((m) => {
            const next = { ...m, [v.taskId]: v.entry! };
            localStorage.setItem(LAST_KEY, JSON.stringify(next));
            return next;
          });
          seen.current.add(v.entry.jobId);
          cb.current(v.taskId, v.entry);
        }
      }
    }, 2000);
    return () => clearInterval(t);
  }, [active.map((j) => j.id).join(','), call]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (t: Task, action: 'do' | 'check', ctx: { status: Status; note?: string; depStatus: Record<string, Status> }) => {
    try {
      const v = await call<Job>('/jobs', { method: 'POST', body: JSON.stringify({ taskId: t.id, action, ...ctx }) });
      setJobs((m) => ({ ...m, [t.id]: v }));
    } catch (e) {
      // already running (e.g. started before a refresh): re-sync so its progress shows instead of an error
      if (e instanceof Error && /already has a job/.test(e.message)) {
        await probe();
        return;
      }
      throw e;
    }
  };
  const cancel = async (taskId: string) => {
    const j = jobs[taskId];
    if (j) await call(`/jobs/${j.id}/cancel`, { method: 'POST' }).catch(() => {});
  };
  const history = (taskId: string) => call<{ entries: Entry[] }>(`/history/${taskId}`).then((r) => r.entries);
  const pair = (u: string, tok: string) => {
    localStorage.setItem(URL_KEY, u);
    localStorage.setItem(TOKEN_KEY, tok.trim());
    setUrl(u);
    setToken(tok.trim());
    setState('checking');
  };
  const running = Object.values(jobs).filter((j) => j.status === 'queued' || j.status === 'running');
  return { url, state, jobs, running, last, run, cancel, history, pair, probe };
}
export type Bridge = ReturnType<typeof useBridge>;

export function BridgeBar({ b }: { b: Bridge }) {
  const [open, setOpen] = useState(false);
  const [tok, setTok] = useState('');
  const label = { checking: 'checking…', offline: 'worker not running', unpaired: 'worker found, not paired', ready: 'connected' }[b.state];
  return (
    <div className={`ops-bar ${b.state}`}>
      <span className="ops-dot" />
      <b>Claude bridge</b> <span>{label}</span>
      {b.state !== 'ready' && (
        <button type="button" onClick={() => setOpen((v) => !v)}>
          {open ? 'hide' : 'set up'}
        </button>
      )}
      {open && b.state !== 'ready' && (
        <div className="ops-setup">
          <p>
            Runs Claude Code on <b>your computer</b> (your existing Claude login, no extra cost). In a terminal in the repo: <code>node app/scripts/ops-worker/worker.mjs</code>, then paste the
            pairing token it prints. First time only: run <code>claude</code> once and log in.
          </p>
          <input placeholder="pairing token" value={tok} onChange={(e) => setTok(e.target.value)} />
          <button type="button" onClick={() => b.pair(b.url, tok)} disabled={!tok.trim()}>
            Pair
          </button>
        </div>
      )}
    </div>
  );
}

const RESULT_LABEL: Record<string, string> = {
  PASS: 'PASS',
  FAIL: 'FAIL',
  PARTIAL: 'PARTIAL',
  BLOCKED: 'BLOCKED',
  NEEDS_YOUR_ATTENTION: 'NEEDS YOUR ATTENTION',
  COMPLETED: 'DONE BY CLAUDE · CHECK IT',
  ERROR: 'ERROR',
};

const elapsed = (iso: string | null) => (iso ? `${Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))}s` : '');

export function TaskActions({ b, t, ctx }: { b: Bridge; t: Task; ctx: { status: Status; note?: string; depStatus: Record<string, Status> } }) {
  const job = b.jobs[t.id];
  const busy = job && (job.status === 'queued' || job.status === 'running');
  const [err, setErr] = useState('');
  const go = (a: 'do' | 'check') => {
    setErr('');
    b.run(t, a, ctx).catch((e: Error) => setErr(e.message));
  };
  const off = b.state !== 'ready';
  const executes = t.mode === 'claude' || t.mode === 'joint';
  return (
    <>
      <button type="button" className="ops-btn do" disabled={off || !!busy} onClick={() => go('do')} title={executes ? 'Claude does this task (no commits, deploys or transactions)' : 'This one is yours: Claude explains exactly what to do'}>
        DO WITH CLAUDE
      </button>
      <button type="button" className="ops-btn check" disabled={off || !!busy} onClick={() => go('check')} title="Claude checks independently, with evidence">
        CHECK WITH CLAUDE
      </button>
      {err && <span className="ops-err">{err}</span>}
      {busy && (
        <span className="ops-working">
          <b>WORKING…</b> {job.action === 'do' ? 'doing' : 'checking'} {t.id}
          {job.status === 'queued' ? ` · queued #${job.queuePosition}` : ` · ${job.operation} · ${job.steps} steps · ${elapsed(job.startedAt)}`}
          <button type="button" onClick={() => b.cancel(t.id)}>
            stop
          </button>
        </span>
      )}
    </>
  );
}

export function TaskResult({ b, t }: { b: Bridge; t: Task }) {
  const e = b.last[t.id];
  const [open, setOpen] = useState(false);
  const [hist, setHist] = useState<Entry[] | null>(null);
  if (!e) return null;
  const r = e.result ?? 'ERROR';
  const toggle = () => {
    setOpen((v) => !v);
    if (!hist && b.state === 'ready') b.history(t.id).then(setHist).catch(() => setHist(null));
  };
  const list = hist ?? [e];
  return (
    <div className="ops-result">
      <button type="button" className="ops-sum" onClick={toggle}>
        <span className={`ops-res ${r.toLowerCase()}`}>{e.action === 'check' ? 'CHECK' : 'DO'} · {RESULT_LABEL[r] ?? r}</span>
        <span className="ops-sum-text">{e.error ?? e.summary}</span>
        <span className="ops-when">{new Date(e.finishedAt ?? e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {open ? 'hide log' : 'log'}</span>
      </button>
      {open && (
        <div className="ops-log">
          {list.map((h) => (
            <div key={h.jobId} className="ops-entry">
              <div className="ops-entry-head">
                <b>{new Date(h.at).toLocaleString('en-GB')}</b> · {h.action.toUpperCase()} · {h.agent} · <span className={`ops-res ${(h.result ?? 'error').toLowerCase()}`}>{RESULT_LABEL[h.result ?? 'ERROR'] ?? h.result}</span>
              </div>
              {h.summary && <p>{h.summary}</p>}
              {h.error && <p className="ops-err">Error: {h.error}</p>}
              {h.evidence.length > 0 && (
                <ul className="ops-ev">
                  {h.evidence.map((v, i) => (
                    <li key={i} className={v.ok ? 'ok' : 'bad'}>
                      <b>{v.ok ? '✓' : '✗'} {v.check}</b> <code>{v.how}</code> → {v.observed}
                    </li>
                  ))}
                </ul>
              )}
              {h.user_actions.length > 0 && (
                <>
                  <b className="ops-k">What you need to do</b>
                  <ol>
                    {h.user_actions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ol>
                </>
              )}
              {h.outstanding.length > 0 && <p><b className="ops-k">Still open:</b> {h.outstanding.join(' · ')}</p>}
              {h.files_changed.length > 0 && <p><b className="ops-k">Files changed (not committed):</b> {h.files_changed.join(', ')}</p>}
              {h.commands.length > 0 && <p><b className="ops-k">Commands run:</b> <code>{h.commands.join(' ; ')}</code></p>}
              {h.denied.length > 0 && <p><b className="ops-k">Denied by the safety allowlist:</b> {h.denied.join(' · ')}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
