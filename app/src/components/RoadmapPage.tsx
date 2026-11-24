import { type ReactNode, useMemo } from 'react';
import { type Token, type Tokens, marked } from 'marked';
import source from '../content/roadmap.md?raw';
import { COINFLIP_FEE_BPS } from '../config';

type Status = 'live' | 'building' | 'next' | 'planned';
type Milestone = { status: Status; title: string; html: string };
type Section = { title: string; html: string; milestones: Milestone[]; spotlight?: { introHtml: string; items: string[] } };

const STATUSES: Status[] = ['live', 'building', 'next', 'planned'];

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);
/** Icons for the [UP NEXT] tiles, in order: fee, race, badge, coin skin, founder, vote. */
const PERK_ICONS = [
  svg(<><path d="M5 19L19 5" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></>),
  svg(<><path d="M7 4h10v4a5 5 0 01-10 0z" /><path d="M7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3" /><path d="M12 13v4M8 20h8" /></>),
  svg(<><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></>),
  svg(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 7.5v9" /></>),
  svg(<><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /></>),
  svg(<><path d="M4 13h16v7H4z" /><path d="M8 13V5h8v8" /><path d="M10 9l1.5 1.5L14 8" /></>),
];

/** Markdown → HTML for one group of tokens, with TODO placeholders highlighted. */
function render(tokens: Token[]): string {
  const html = marked.parser(Object.assign(tokens, { links: {} }) as never) as string;
  return html.replace(/(<p>|<li>)TODO:/g, '$1<span class="rm-todo">TODO</span>');
}

/**
 * Splits src/content/roadmap.md into: intro (# heading + text), ## sections, and ### milestones
 * inside a section. The file is written by the site owner, so its HTML is trusted.
 */
function parse(md: string) {
  const tokens = marked.lexer(md.replace(/<!--[\s\S]*?-->/g, ''), { gfm: true });
  let title = 'Roadmap';
  const intro: Token[] = [];
  const sections: Section[] = [];
  let section: { title: string; body: Token[]; milestones: { status: Status; title: string; body: Token[] }[] } | null = null;
  const flush = () => {
    if (!section) return;
    const up = section.title.match(/^\[UP NEXT\]\s*(.*)$/i);
    if (up) {
      const list = section.body.find((t) => t.type === 'list') as Tokens.List | undefined;
      sections.push({
        title: up[1],
        html: '',
        milestones: [],
        spotlight: {
          introHtml: render(section.body.filter((t) => t !== list)),
          items: (list?.items ?? []).map((it) => marked.parseInline(it.text) as string),
        },
      });
      return;
    }
    sections.push({
      title: section.title,
      html: render(section.body),
      milestones: section.milestones.map((m) => ({ status: m.status, title: m.title, html: render(m.body) })),
    });
  };
  for (const t of tokens) {
    if (t.type === 'heading' && (t as Tokens.Heading).depth === 1) {
      title = (t as Tokens.Heading).text;
    } else if (t.type === 'heading' && (t as Tokens.Heading).depth === 2) {
      flush();
      section = { title: (t as Tokens.Heading).text, body: [], milestones: [] };
    } else if (t.type === 'heading' && (t as Tokens.Heading).depth === 3 && section) {
      const m = (t as Tokens.Heading).text.match(/^\[(LIVE|BUILDING|NEXT|PLANNED)\]\s*(.*)$/i);
      section.milestones.push({
        status: (m ? m[1].toLowerCase() : 'planned') as Status,
        title: m ? m[2] : (t as Tokens.Heading).text,
        body: [],
      });
    } else if (section) {
      const last = section.milestones[section.milestones.length - 1];
      (last ? last.body : section.body).push(t);
    } else {
      intro.push(t);
    }
  }
  flush();
  return { title, introHtml: render(intro), sections };
}

export function RoadmapPage() {
  const { title, introHtml, sections } = useMemo(() => parse(source), []);
  const spotlights = sections.filter((s) => s.spotlight);
  const textSections = sections.filter((s) => !s.spotlight && s.milestones.length === 0);
  const timelines = sections.filter((s) => s.milestones.length > 0);
  const feePct = Number(COINFLIP_FEE_BPS) / 100;

  return (
    <div className="roadmap-page">
      <header className="hero slim">
        <h1>
          {title.includes(' ') ? title.split(' ').slice(0, -1).join(' ') : 'The'} <em>{title.split(' ').slice(-1)[0]}.</em>
        </h1>
        <div className="hero-intro" dangerouslySetInnerHTML={{ __html: introHtml }} />
      </header>

      {spotlights.map((s) => (
        <section key={s.title} className="rm-next">
          <div className="rm-next-head">
            <span className="rm-next-badge">
              <i aria-hidden="true" />
              UP NEXT
            </span>
            <span className="rm-next-eyebrow">The next step on the roadmap</span>
          </div>
          <h2>{s.title}</h2>
          <div className="rm-next-intro" dangerouslySetInnerHTML={{ __html: s.spotlight!.introHtml }} />
          <ul className="rm-next-grid">
            {s.spotlight!.items.map((html, i) => (
              <li key={i} className="rm-next-item">
                <span className="rm-next-icon" aria-hidden="true">
                  {PERK_ICONS[i % PERK_ICONS.length]}
                </span>
                <span dangerouslySetInnerHTML={{ __html: html }} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      {textSections.length > 0 && (
        <div className="rm-cards">
          {textSections.map((s) => (
            <section key={s.title} className="rm-card panel">
              <h2>{s.title}</h2>
              {/fee/i.test(s.title) && (
                <div className="rm-feebar" aria-label={`Winner ${100 - feePct}%, platform fee ${feePct}%`}>
                  <div className="rm-feebar-win" style={{ flexBasis: `${100 - feePct}%` }}>
                    <b>{100 - feePct}%</b> to the winner
                  </div>
                  <div className="rm-feebar-fee" style={{ flexBasis: `${feePct}%` }} />
                  <small>
                    <b>{feePct}%</b> platform fee
                  </small>
                </div>
              )}
              <div className="rm-body" dangerouslySetInnerHTML={{ __html: s.html }} />
            </section>
          ))}
        </div>
      )}

      {timelines.map((s) => (
        <section key={s.title} className="rm-timeline-section">
          <div className="lobby-heading">
            <div>
              <div className="eyebrow">WHAT'S DONE AND WHAT'S NEXT</div>
              <h2>{s.title}</h2>
            </div>
            <div className="rm-legend">
              {STATUSES.map((st) => (
                <span key={st} className={`rm-status ${st}`}>
                  {st.toUpperCase()}
                </span>
              ))}
            </div>
          </div>
          {s.html.trim() && <div className="rm-body" dangerouslySetInnerHTML={{ __html: s.html }} />}
          <ol className="rm-timeline">
            {s.milestones.map((m, i) => (
              <li key={i} className={`rm-step ${m.status}`}>
                <span className="rm-dot" aria-hidden="true" />
                <div className="rm-step-card panel">
                  <span className={`rm-status ${m.status}`}>{m.status.toUpperCase()}</span>
                  <h3>{m.title}</h3>
                  <div className="rm-body" dangerouslySetInnerHTML={{ __html: m.html }} />
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
