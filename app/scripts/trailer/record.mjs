// DegenWild trailer, step 1: shoot raw takes from the live site.
//   npm run record   (or: LD_LIBRARY_PATH=... node record.mjs <outDir>)
// Every shot is framed tight with an instant camera snap (no slow moves) and bracketed by wall-clock cues
// ("name:in" / "name:out" plus moments like "cf:flip"), so edit.mjs can cut them to the beat.
// Output: <outDir>/frames/*.jpg, frames.json, events.json. Read-only on the site: replays + side/stake pickers only.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = process.env.SITE ?? 'https://degenwild.vercel.app/';
const OUT = process.argv[2] ?? 'out';
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(OUT, 'frames'), { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => {
  localStorage.setItem('dw-welcome-seen', '1');
  localStorage.setItem('dw-news-seen', '2026-11-holder-perks');
});
const page = await ctx.newPage();
const T = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const mark = (label) => T((l) => T.mark(l), label);
const closeDialogs = () => T(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
/** Snap the camera (no transition) onto an element: zoom s, optional offset in un-zoomed px. */
const snap = (sel, s, dx = 0, dy = 0) => T(([sel, s, dx, dy]) => { const p = T.at(sel); if (p) T.cam(s, p.x + dx, p.y + dy, 0); }, [sel, s, dx, dy]);
const take = async (name, ms, setup) => {
  if (setup) await setup();
  await wait(120); // let the snap render before the cue
  await mark(`${name}:in`);
  await wait(ms);
  await mark(`${name}:out`);
};
const card = async (name, lines, ms = 900, opts = {}) => {
  await T(([lines, opts]) => T.card(lines, 99999, { keep: true, flash: false, ...opts }), [lines, opts]).catch(() => {});
};

console.log('loading', SITE);
await page.goto(SITE, { waitUntil: 'networkidle' });
await page.waitForSelector('.battle-row', { timeout: 30000 });
await page.waitForSelector('.prev-coin', { timeout: 30000 });
await wait(1500);
await closeDialogs();
await page.addScriptTag({ content: readFileSync(join(here, 'kit.js'), 'utf8') });
await T(() => { document.getElementById('tk').classList.add('fast'); document.querySelector('#tk .vig').style.display = 'none'; document.querySelector('#tk .grain').style.display = 'none'; });
const logoSrc = new URL('degenwild-logo-t.png', SITE).href;

// ---- frame capture
const cdp = await ctx.newCDPSession(page);
const frames = [];
let n = 0;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const f = `f${String(++n).padStart(5, '0')}.jpg`;
  writeFileSync(join(OUT, 'frames', f), Buffer.from(data, 'base64'));
  frames.push([f, metadata.timestamp]);
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
const t0 = Date.now();

// ---- title cards (each slams in; the edit uses the first ~0.4-0.8 s)
const cards = [
  ['hook1', [['Are you']]],
  ['hook2', [['degen', 'r'], ['enough?', 'r']]],
  ['pick', [['Pick.']]],
  ['flip', [['Flip.', 'r']]],
  ['spin', [['Spin.', 'r']]],
  ['win', [['Win.', 'g']]],
  ['fair', [['Provably'], ['fair.', 'r']]],
  ['chain', [['Every payout'], ['on-chain.', 'r']]],
  ['best1', [['The best']]],
  ['best2', [['PvP arena']]],
  ['best3', [['on Solana.', 'r']]],
];
for (const [name, lines] of cards) {
  await T(() => { T.sparks(true); });
  await mark(`card-${name}:in`);
  await T((lines) => { T.card(lines, 99999, { keep: true, flash: false }); }, lines);
  await wait(900);
  await mark(`card-${name}:out`);
}
await T(() => T.uncard());

// ---- logo slams
await mark('logo:in');
await T((src) => { T.logo(src, 'The Solana <b>PvP</b> arena', '', 99999); }, logoSrc);
await wait(1600);
await mark('logo:out');
await T(() => T.unlogo());
await mark('end:in');
await T((src) => { T.logo(src, 'Enter the <b>arena</b>', 'degenwild.vercel.app', 99999); }, logoSrc);
await wait(3200);
await mark('end:out');
await T(() => T.unlogo());

// ---- lobby shots
await take('lobby', 900, () => T(() => T.cam(1, 960, 540, 0)));
await take('hero', 900, () => snap('.hero', 1.9, -430, -10));
await take('rows', 1200, () => snap('.battle-list .battle-row', 1.9, 250, 30));
await take('pots', 900, () => snap('.battle-list .battle-row .pot-badge', 3.2, -60, 20));
await take('prev', 900, () => snap('.prev-flips', 2.8, -200, 0));
// Pick side + stake, cursor clicks (cut on the clicks)
await snap('.create-panel', 1.8, 0, 0);
await wait(150);
await mark('pick:in');
for (const sel of ['.side-choice:not(.selected)', '.quick-amounts button:nth-child(4)', '.create-btn']) {
  const pt = await T((s) => T.cursorTo(s, 320), sel);
  await T(({ x, y }) => T.ripple(x, y), pt);
  if (!sel.includes('create-btn')) await page.mouse.click(pt.x, pt.y);
  await mark('pick:click');
  await wait(250);
}
await mark('pick:out');
await T(() => T.hideCursor());

// ---- open battle pop-up: VS
await T(() => T.camReset());
await page.click('.battle-list .battle-row .view-btn');
await page.waitForSelector('dialog.match-dialog[open]');
await wait(500);
await take('vs', 1000, () => T(() => { T.top(); const p = T.at('.match-versus'); T.cam(1.9, p.x, p.y, 0); }));
await closeDialogs();

// ---- coinflip replay: countdown, flip, result
await T(() => T.camReset());
await page.click('.prev-coin');
await page.waitForSelector('dialog.match-dialog[open]');
await T(() => { T.top(); const p = T.at('.match-stage'); T.cam(1.75, p.x, p.y - 90, 0); });
await mark('cf:in');
await page.waitForSelector('.match-count', { timeout: 10000 }).catch(() => {});
await mark('cf:count');
await page.waitForSelector('.match-count', { state: 'detached', timeout: 10000 }).catch(() => {});
await mark('cf:flip');
await T(() => { const p = T.at('.match-stage'); T.cam(2.3, p.x, p.y, 0); });
await page.waitForSelector('.match-outcome', { timeout: 20000 });
await T(() => { const p = T.at('.match-status'); T.cam(1.6, p.x, p.y - 70, 0); });
await mark('cf:result');
await wait(1400);
await mark('cf:out');
await T(() => T.camReset());
await closeDialogs();

// ---- jackpot page + replay with the most players
await T(() => { location.hash = '#jackpot'; });
await page.waitForSelector('.jp-recent .replay-btn', { timeout: 30000 });
await wait(1500);
await take('jpage', 900, () => snap('.jp-wheel-wrap', 1.55, 180, 0));
await T(() => T.camReset());
await T(() => {
  const rows = [...document.querySelectorAll('.jp-recent')];
  const score = (r) => Number((r.textContent.match(/(\d+)\s*player/i) || [0, 0])[1]);
  rows.sort((a, b) => score(b) - score(a));
  rows[0].querySelector('.replay-btn').dataset.tkPick = '1';
});
await page.click('[data-tk-pick="1"]');
await page.waitForSelector('dialog.jp-replay[open] .jp-replay-wheel');
await wait(150);
await T(() => { T.top(); const p = T.at('.jp-replay-wheel'); T.cam(1.6, p.x, p.y, 0); });
await mark('jp:in');
await page.waitForSelector('.jp-replay-count', { timeout: 20000 }).catch(() => {});
await mark('jp:count');
await page.waitForSelector('.jp-replay-count', { state: 'detached', timeout: 20000 }).catch(() => {});
await mark('jp:spin');
await T(() => { const p = T.at('.jp-replay-wheel'); T.cam(2.0, p.x, p.y, 0); });
await page.waitForSelector('.jp-replay-result.show', { timeout: 20000 }).catch(() => {});
await T(() => { const p = T.at('.jp-replay-result'); T.cam(1.5, p.x, p.y - 120, 0); });
await mark('jp:result');
await wait(1400);
await mark('jp:out');
await T(() => T.camReset());
await closeDialogs();

// ---- top wagers
await T(() => { location.hash = '#wagers'; });
await wait(3500);
await take('podium', 1000, () => snap('.tw-podium', 1.3, 0, 0));
await take('race', 1000, () => snap('.race', 1.6, -250, -120));

await cdp.send('Page.stopScreencast');
const events = await T(() => T.events);
writeFileSync(join(OUT, 'frames.json'), JSON.stringify(frames));
writeFileSync(join(OUT, 'events.json'), JSON.stringify(events));
console.log('frames', frames.length, 'seconds', ((Date.now() - t0) / 1000).toFixed(1), 'cues', events.length);
await browser.close();
