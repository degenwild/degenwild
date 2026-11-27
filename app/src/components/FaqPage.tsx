import { useMemo, useState } from 'react';
import { type Token, marked } from 'marked';
import source from '../content/faq.md?raw';
import { domainOf, useSiteSettings } from '../siteSettings';

type Item = { q: string; html: string; id: string };
type Group = { title: string; items: Item[] };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const render = (tokens: Token[]) =>
  (marked.parser(Object.assign(tokens, { links: {} }) as never) as string).replace(/<a href="http/g, '<a target="_blank" rel="noreferrer" href="http');

/**
 * src/content/faq.md: "# Title", an intro, "## Group" headings and "### Question" entries whose answer is
 * everything until the next heading. The file is written by the site owner, so its HTML is trusted.
 */
function parse(md: string) {
  const tokens = marked.lexer(md.replace(/<!--[\s\S]*?-->/g, ''), { gfm: true });
  let title = 'FAQ';
  const intro: Token[] = [];
  const groups: Group[] = [];
  let item: { q: string; body: Token[] } | null = null;
  const flush = () => {
    if (item && groups.length) groups[groups.length - 1].items.push({ q: item.q, html: render(item.body), id: slug(item.q) });
    item = null;
  };
  for (const t of tokens) {
    if (t.type === 'heading' && t.depth === 1) title = t.text;
    else if (t.type === 'heading' && t.depth === 2) {
      flush();
      groups.push({ title: t.text, items: [] });
    } else if (t.type === 'heading' && t.depth === 3) {
      flush();
      item = { q: t.text, body: [] };
    } else if (item) item.body.push(t);
    else if (!groups.length) intro.push(t);
  }
  flush();
  return { title, introHtml: render(intro), groups };
}

export function FaqPage() {
  // {{DOMAIN}} in faq.md shows the site's live public domain (set on #admin after the domain switch).
  const domain = domainOf(useSiteSettings());
  const { introHtml, groups } = useMemo(() => parse(source.replaceAll('{{DOMAIN}}', domain)), [domain]);
  // Deep links (#faq/<question>) open that question.
  const [open, setOpen] = useState<string | null>(() => window.location.hash.split('/')[1] ?? groups[0]?.items[0]?.id ?? null);

  return (
    <div className="faq-page">
      <header className="hero slim">
        <h1>
          Questions. <em>Answered.</em>
        </h1>
        <div className="hero-intro" dangerouslySetInnerHTML={{ __html: introHtml }} />
      </header>

      <nav className="faq-topics" aria-label="FAQ topics">
        {groups.map((g) => (
          <a key={g.title} href={`#faq`} onClick={(e) => { e.preventDefault(); document.getElementById(`faq-${slug(g.title)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
            {g.title}
          </a>
        ))}
      </nav>

      {groups.map((g) => (
        <section key={g.title} className="faq-group" id={`faq-${slug(g.title)}`}>
          <h2>{g.title}</h2>
          <div className="faq-list">
            {g.items.map((it) => (
              <details
                key={it.id}
                className="faq-item"
                open={open === it.id}
                onToggle={(e) => {
                  const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                  if (isOpen) setOpen(it.id);
                  else if (open === it.id) setOpen(null);
                }}
              >
                <summary>
                  <span>{it.q}</span>
                  <i aria-hidden="true">+</i>
                </summary>
                <div className="faq-answer" dangerouslySetInnerHTML={{ __html: it.html }} />
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
