// DegenWild trailer v3, step 1: shoot the raw takes from the live site.
//   npm run record   (or: LD_LIBRARY_PATH=... node record-v3.mjs <outDir>)
// The page runs in slow motion (warp.js + CDP Animation.setPlaybackRate, factor K) so the software-rendered
// screencast samples every animation densely; edit-v3.mjs divides the timestamps by K again.
// Takes: title cards + logo screens (kit-v3.js), one coinflip replay, one jackpot replay. In-browser camera moves are
// short and eased. Read-only on the site: it only opens replays and navigates; no wallet, no inputs, no transactions.
// Output: <outDir>/frames/*.jpg, frames.json ([file, wall s]), events.json ([label, wall s]), meta.json ({warps: [[k, wall s]...]}).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = process.env.SITE ?? 'https://degenwild.vercel.app/';
const OUT = process.argv[2] ?? 'out3';
let K = Number(process.env.K ?? 4);
const warpLog = [[K, 0]]; // [k, wall s] from which k applies
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(OUT, 'frames'), { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await ctx.addInitScript(`localStorage.setItem('dw-welcome-seen','1');localStorage.setItem('dw-news-seen','2026-11-holder-perks');window.__TK_WARP=${K};`);
await ctx.addInitScript({ content: readFileSync(join(here, 'warp.js'), 'utf8') });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const T = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms * K); // content milliseconds
const mark = (label) => T((l) => T.mark(l), label);
const closeDialogs = () => T(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
const until = (fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms * K, polling: 'raf' });

console.log('loading', SITE, 'warp', K);
await page.goto(SITE, { waitUntil: 'networkidle' });
await page.waitForSelector('.prev-coin', { timeout: 60000 });
await page.waitForTimeout(1500);
await closeDialogs();
await cdp.send('Animation.enable');
await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / K });
await page.addScriptTag({ content: readFileSync(join(here, 'kit-v3.js'), 'utf8') });
await T(() => document.fonts.ready);
const logoSrc = new URL('degenwild-logo-t.png', SITE).href;

// ---- frame capture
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
await wait(300);

// ---- title cards and logo screens
await mark('hook:in');
await T(() => T.title([['Two players.'], ['One winner.', 'r']], { delays: [0, 0.55] }));
await wait(2600);
await mark('hook:out');
await T(() => T.untitle(true));
await wait(300);
await mark('logo:in');
await T((src) => T.logo(src, 'The Solana <b>PvP</b> arena'), logoSrc);
await wait(2600);
await mark('logo:out');
await T(() => T.unlogo(true));
await wait(300);
await mark('end:in');
await T((src) => T.logo(src, 'Enter the <b>arena</b>', 'degenwild.vercel.app'), logoSrc);
await wait(3600);
await mark('end:out');
await T(() => T.unlogo());
await wait(400);

// ---- coinflip replay: VS -> countdown -> flip -> win
await page.click('.prev-coin');
await page.waitForSelector('dialog.match-dialog[open] .match-versus');
// One framing holds the avatars, VS and the countdown ring; the tag stays up until the coin goes.
/** Change the slow-motion factor (heavier scenes need more). */
const setWarp = async (k) => {
  await T((k) => window.__tkSetWarp(k), k);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / k });
  warpLog.push([k, Date.now() / 1000]);
  K = k;
};
const vsFrame = () => { const v = T.at('.match-versus'), c = T.at('.match-stage'); return { x: v.x, y: (v.y + c.y) / 2 - 10 }; };
await T((f) => { T.top(); const p = eval(f)(); T.cam(2.2, p.x, p.y, 0); }, `(${vsFrame})`);
await wait(60);
await mark('cf:in');
T((f) => { const p = eval(f)(); T.cam(2.55, p.x, p.y, 900); }, `(${vsFrame})`);
await T(() => T.tag('Game 01', 'Coinflip', '1v1 · 50/50 · winner takes all'));
await until(() => document.querySelector('.match-count')?.textContent === '1', null, 8000).catch(() => {});
await mark('cf:c1');
await page.waitForSelector('.match-count', { state: 'detached', timeout: 10000 * K }).catch(() => {});
await mark('cf:flip');
await T(() => { T.untag(); const p = T.at('.match-stage'); T.cam(3.2, p.x, p.y, 550); });
await page.waitForSelector('.match-outcome', { timeout: 20000 * K });
await mark('cf:win');
await T(() => {
  // Frame the landed coin and the "X WON n SOL" line together.
  const c = T.at('.match-stage'), o = T.at('.match-outcome');
  const top = c.y - c.h / 2, bot = o.y + o.h / 2;
  T.cam(Math.min(3.2, (1080 * 0.8) / (bot - top)), c.x, (top + bot) / 2, 650);
});
await wait(2600);
await mark('cf:out');
await closeDialogs();
await T(() => T.camReset());

// ---- jackpot replay (the recent round with the most players): countdown -> spin -> winner
await T(() => { location.hash = '#jackpot'; });
await page.waitForSelector('.jp-recent .replay-btn', { timeout: 30000 * K });
await wait(800);
await T(() => {
  const rows = [...document.querySelectorAll('.jp-recent')];
  const score = (r) => Number((r.textContent.match(/(\d+)\s*player/i) || [0, 0])[1]);
  rows.sort((a, b) => score(b) - score(a));
  rows[0].querySelector('.replay-btn').dataset.tkPick = '1';
});
await setWarp(12); // the zoomed wheel renders slowly
await page.click('[data-tk-pick="1"]');
await page.waitForSelector('dialog.jp-replay[open] .jp-replay-count', { timeout: 30000 * K });
await T(() => { T.top(); const p = T.at('.jp-replay-wheel'); T.cam(1.8, p.x, p.y, 0); });
await wait(60);
await mark('jp:in');
T(() => { const p = T.at('.jp-replay-wheel'); T.cam(2.15, p.x, p.y, 900); });
await T(() => T.tag('Game 02', 'Jackpot', 'One pot · one winner'));
await page.waitForSelector('.jp-replay-count', { state: 'detached', timeout: 10000 * K }).catch(() => {});
await mark('jp:spin');
await T(() => { T.untag(); const p = T.at('.jp-replay-wheel'); T.cam(2.4, p.x, p.y, 600); });
await page.waitForSelector('.jp-replay-result.show', { timeout: 20000 * K });
await mark('jp:win');
await T(() => {
  const w = T.at('.jp-replay-wheel'), r = T.at('.jp-replay-result > div') ?? T.at('.jp-replay-result');
  const top = w.y - w.h * 0.2, bot = r.y + r.h / 2 + 10; // wheel's WON hub down to the winner line
  const s = Math.min(2.8, (1080 * 0.88) / (bot - top));
  T.cam(s, w.x, (top + bot) / 2, 650);
});
await wait(2600);
await mark('jp:out');

await cdp.send('Page.stopScreencast');
const stopped = Date.now() / 1000;
const events = await T(() => T.events);
writeFileSync(join(OUT, 'frames.json'), JSON.stringify(frames));
writeFileSync(join(OUT, 'events.json'), JSON.stringify(events));
writeFileSync(join(OUT, 'meta.json'), JSON.stringify({ warps: warpLog, stopped }));
console.log('frames', frames.length, 'real s', ((Date.now() - t0) / 1000).toFixed(1), 'cues', events.map((e) => e[0]).join(' '));
await browser.close();
