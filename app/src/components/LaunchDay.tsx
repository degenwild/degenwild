// #admin → Launch plan: the launch-day roadmap (Sun 6 Dec 2026) as a visual timeline. Each stop links to its checklist
// tasks; a stop is done when its tasks are done (or, for automatic stops, once their time has passed).
import { useEffect, useState } from 'react';
import type { Chk } from './Checklist';

type Who = 'you' | 'claude' | 'auto';
type Stop = {
  at: number; // UTC ms
  until?: number;
  big?: boolean;
  who: Who[];
  title: string;
  lines: string[];
  tasks?: string[];
  /** No fixed time: shown instead of a clock, never marked overdue. */
  when?: string;
};

const T = (h: number, m = 0) => Date.UTC(2026, 11, 6, h, m);
const LAUNCH = T(19);

const STOPS: Stop[] = [
  {
    at: T(9),
    until: T(17),
    who: ['you'],
    title: 'Morning prep',
    lines: ['X profile: website degenwild.app, bio, banner', 'Phantom ready with the creator wallet + dev-buy SOL'],
    tasks: ['pre-x-profile', 'pre-phantom'],
  },
  {
    at: T(17),
    who: ['auto'],
    title: 'Teaser goes out',
    lines: ['X + Discord #announcements post automatically (already approved)', 'You: check both are live'],
    tasks: ['pre-teaser-post'],
  },
  {
    at: T(18),
    who: ['auto'],
    title: 'Demo players switch on',
    lines: ['The arena fills with live coinflips + jackpot action', 'Automatic, nothing to do'],
  },
  {
    at: T(18, 15),
    until: T(19),
    who: ['you'],
    title: 'Final site check',
    lines: ['Open the site: lobby, a flip vs Degen Bot, a jackpot round, chat sign-in'],
    tasks: ['pre-site-test'],
  },
  {
    at: LAUNCH,
    big: true,
    who: ['you', 'claude'],
    title: '$WILD LAUNCH',
    lines: [
      '1 · Create $WILD on pump.fun (creator wallet 72JL…yYNs + dev buy)',
      '2 · Tell Claude in chat: GO — THAT\'S OUR CA: <address> (or the pump.fun link)',
      '3 · Claude: verifies on mainnet, switches the site (LIVE + Buy + CA), edits your #official-links + #wild-info messages with the CA, queues #announcements (+5 min), updates transparency/FAQ/roadmap',
      '4 · You: post + pin your X launch tweet (CA from Claude)',
      'Backup if Claude is unreachable: #admin → Launch $WILD (one Phantom signature does steps 3\'s site + posts)',
    ],
    tasks: ['launch-create', 'launch-apply', 'launch-tell-claude', 'launch-discord', 'launch-x'],
  },
  {
    at: T(19, 5),
    until: T(20),
    who: ['claude'],
    title: 'First-hour checks',
    lines: ['Mint, Buy button, holder leaderboard, fund bar, CA pinned in Discord, all links', 'You: pin the X post, hype in #arena'],
    tasks: ['a-token', 'a-buy', 'a-admin', 'a-board', 'a-fund', 'a-discord-ca', 'a-discord-info', 'a-x', 'a-links'],
  },
  {
    at: T(20),
    who: ['auto'],
    title: 'Jackpot post on X',
    lines: ['Scheduled post #13 goes out automatically'],
  },
  {
    at: T(22),
    when: 'At 4 SOL',
    who: ['you', 'claude'],
    title: 'Mainnet switch',
    lines: ['GO / NO-GO, then the mainnet switch from the runbook (an hour or two of work)', 'Pause → deploy → test → reopen'],
    tasks: ['d-review'],
  },
];

const WHO_LABEL: Record<Who, string> = { you: 'You', claude: 'Claude', auto: 'Auto' };
const fmt = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const utc = (ms: number) => `${String(new Date(ms).getUTCHours()).padStart(2, '0')}:${String(new Date(ms).getUTCMinutes()).padStart(2, '0')} UTC`;

function countdown(ms: number) {
  if (ms <= 0) return null;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
}

export function LaunchDay({ chk, onOpen }: { chk: Chk; onOpen: (id: string) => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const state = (s: Stop, i: number) => {
    const ts = (s.tasks ?? []).map((id) => chk.byId.get(id)).filter((t) => !!t);
    const open = ts.filter((t) => chk.status(t!) !== 'done');
    const end = s.until ?? STOPS[i + 1]?.at ?? s.at + 3_600_000;
    const done = ts.length ? open.length === 0 : now >= end;
    const live = !done && !s.when && now >= s.at && now < end;
    const late = !done && !s.when && now >= end;
    return { done, live, late, open, total: ts.length };
  };
  const states = STOPS.map(state);
  const doneCount = states.filter((x) => x.done).length;
  const left = countdown(LAUNCH - now);

  return (
    <div className="ld">
      <div className="ld-head">
        <div>
          <span className="lp-eyebrow">Launch day · Sun 6 Dec</span>
          <h2 className="ld-title">ROAD TO <span>$WILD</span></h2>
        </div>
        <div className={`ld-count ${left ? '' : 'live'}`}>
          <span>{left ? 'Coin launches in' : 'Coin is'}</span>
          <b>{left ?? 'LIVE'}</b>
          <small>
            {fmt(LAUNCH)} your time · {utc(LAUNCH)}
          </small>
        </div>
      </div>

      <div className="ld-bar" aria-label={`${doneCount} of ${STOPS.length} stops done`}>
        <i style={{ width: `${(doneCount / STOPS.length) * 100}%` }} />
      </div>

      <ol className="ld-line">
        {STOPS.map((s, i) => {
          const st = states[i];
          const cls = st.done ? 'done' : st.live ? 'live' : st.late ? 'late' : '';
          const first = st.open[0];
          return (
            <li key={s.title} className={`ld-stop ${cls} ${s.big ? 'big' : ''}`}>
              <div className="ld-time">
                <b>{s.when ?? fmt(s.at)}</b>
                <small>{s.when ? 'after launch' : utc(s.at)}</small>
              </div>
              <div className="ld-dot" aria-hidden>
                {st.done ? '✓' : s.big ? '★' : ''}
              </div>
              <div className="ld-body">
                <div className="ld-row">
                  <h4>{s.title}</h4>
                  {s.who.map((w) => (
                    <span key={w} className={`ld-who ${w}`}>{WHO_LABEL[w]}</span>
                  ))}
                  {st.live && <span className="ld-tag live">NOW</span>}
                  {st.late && <span className="ld-tag late">OVERDUE</span>}
                  {st.total > 0 && (
                    <span className="ld-tag">
                      {st.total - st.open.length}/{st.total}
                    </span>
                  )}
                </div>
                <ul>
                  {s.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                {first && (
                  <button type="button" className="ld-open" onClick={() => onOpen(first.id)}>
                    Open task →
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
