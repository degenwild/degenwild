// DegenWild showcase v5, step 1: shoot the raw takes from the live site.
//   npm run record:v5   (or: LD_LIBRARY_PATH=... node record-v5.mjs <outDir>)
// Website-overview style (like the site's first-visit DemoReel): the real coinflip lobby, a fake cursor "joining" an
// open battle (DOM-only: the Join button is relabelled, never clicked), the battle pop-up over the dimmed site
// (a replay of a settled game by that row's creator when one exists), then the jackpot page and a jackpot replay.
// Mostly wide framing (1.0-1.4x) with fast eased camera moves; tight zooms only on the coin landing and the wheel stop.
// Smoothness: inside takes the page runs in slow motion (warp.js + CDP Animation.setPlaybackRate) so the software-
// rendered screencast samples animations densely; camera moves and scene changes start inside hold(), which freezes
// page time until the renderer has caught up. Between takes the page runs at 1x with the screencast off.
// Read-only on the site: no wallet, no inputs, no transactions.
// Output (flushed every 3 s): <outDir>/frames/*.jpg, frames.json ([file, wall s]), events.json ([label, wall s]),
// meta.json ({warps: [[k, wall s]...], stopped}).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = process.env.SITE ?? 'https://degenwild.vercel.app/';
const OUT = process.argv[2] ?? 'out5';
const K_CARD = 3, K_PAGE = 4, K_WHEEL = Number(process.env.K_WHEEL ?? 8);
const FREEZE = 1e6;
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(OUT, 'frames'), { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: Number(process.env.DSF ?? 2) });
await ctx.addInitScript(`localStorage.setItem('dw-welcome-seen','1');localStorage.setItem('dw-news-seen','2026-11-holder-perks');window.__TK_WARP=1;window.__TK_SITE_BACKDROP=true;`);
await ctx.addInitScript({ content: readFileSync(join(here, 'warp.js'), 'utf8') });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const T = (fn, arg) => page.evaluate(fn, arg);
const tStart = Date.now();
const log = (...a) => console.log(((Date.now() - tStart) / 1000).toFixed(1).padStart(6), ...a);
let base = 1; // current warp outside freezes
const warpLog = [[1, 0]];
const wait = (ms) => page.waitForTimeout(ms * base); // content milliseconds
const mark = (label) => { log('cue', label); return T((l) => T.mark(l), label); };
const until = (fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms * base, polling: 'raf' });
const setWarp = async (k) => {
  await T((k) => window.__tkSetWarp(k), k);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / k });
  warpLog.push([k, Date.now() / 1000]);
};
const setBase = async (k) => { base = k; await setWarp(k); };

log('loading', SITE);
await page.goto(SITE, { waitUntil: 'networkidle' });
await page.waitForSelector('.create-panel', { timeout: 60000 });
await page.waitForSelector('.recent-row .replay-btn', { timeout: 60000 });
await page.waitForTimeout(1500);
await T(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
await cdp.send('Animation.enable');
await page.addScriptTag({ content: readFileSync(join(here, 'kit-v3.js'), 'utf8') });
await T(() => document.fonts.ready);
const logoSrc = new URL('degenwild-logo-t.png', SITE).href;

// ---- frame capture (only while a take is rolling)
const frames = [];
let n = 0, rolling = false;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const f = `f${String(++n).padStart(5, '0')}.jpg`;
  writeFileSync(join(OUT, 'frames', f), Buffer.from(data, 'base64'));
  frames.push([f, metadata.timestamp]);
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
const roll = async (on) => {
  if (on === rolling) return;
  rolling = on;
  if (on) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  else await cdp.send('Page.stopScreencast');
};
const flush = async (stopped) => {
  const events = await T(() => T.events).catch(() => null);
  writeFileSync(join(OUT, 'frames.json'), JSON.stringify(frames));
  if (events) writeFileSync(join(OUT, 'events.json'), JSON.stringify(events));
  writeFileSync(join(OUT, 'meta.json'), JSON.stringify({ warps: warpLog, stopped: stopped ?? Date.now() / 1000 }));
};
const flusher = setInterval(() => flush().catch(() => {}), 3000);
/** Freeze page time, start a move / scene change (fn must not await kit sleeps), let the renderer catch up, resume. */
const hold = async (fn) => {
  await setWarp(FREEZE);
  await fn();
  const n0 = n, deadline = Date.now() + 5000;
  while (rolling && n < n0 + 2 && Date.now() < deadline) await page.waitForTimeout(40);
  await page.waitForTimeout(150);
  await setWarp(base);
};

// ---- v5 showcase: title cards first (hook, logo, end card with the URL)
await setBase(K_CARD);
await roll(true);
await wait(200);
await mark('hook:in');
await T(() => T.title([['Call it.', 'r']], { delays: [0] }));
await wait(1600);
await mark('hook:out');
await T(() => T.untitle(true));
await wait(250);
await mark('logo:in');
await T((src) => T.logo(src, 'PvP on <b>Solana</b>'), logoSrc);
await wait(2400);
await mark('logo:out');
await T(() => T.unlogo(true));
await wait(250);
await mark('end:in');
await T((src) => T.logo(src, 'Flip. Spin. <b>Win.</b>', 'degenwild.app'), logoSrc);
await wait(3600);
await mark('end:out');
await roll(false);
await T(() => T.unlogo());
await setBase(1);
await page.waitForTimeout(500);

// ---- take 1: lobby (wide, tag), then a replay of a real coinflip: 3-2-1, flip close-up, win, provably-fair check
await T(() => {
  const rec = document.querySelector('.recent-row .replay-btn');
  rec.dataset.tkReplay = '1';
  window.scrollTo(0, 0); T.camReset(); T.cam(1.0, 960, 540, 0);
});
await setBase(K_PAGE);
await roll(true);
await wait(150);
await mark('lb:in');
await T(() => T.tag('', 'Coinflip', 'You vs them · winner takes all', 'tr'));
await wait(1400);
await hold(() => T(() => { const p = T.at('.battle-list') ?? T.at('.create-panel'); T.cam(1.28, p.x - 20, p.y - 40, 900); }));
await wait(1500);
await mark('lb:out');
await hold(async () => {
  await T(() => { T.untag(); document.querySelector('[data-tk-replay="1"]').click(); });
  await page.waitForSelector('dialog.match-dialog[open] .match-versus');
  await T(() => { const d = document.querySelector('dialog.match-dialog[open]'); d.style.zoom = '1.45'; T.top(); const r = d.getBoundingClientRect(); T.cam(1.0, r.left + r.width / 2, r.top + r.height / 2, 0); });
});
await mark('cf:in');
await page.waitForSelector('.match-count', { state: 'detached', timeout: 15000 * base }).catch(() => {});
await mark('cf:flip');
await hold(() => T(() => { const p = T.at('.match-stage'); T.cam(1.3, p.x, p.y, 700); }));
await page.waitForSelector('.match-outcome', { timeout: 20000 * base });
await mark('cf:win');
await hold(() => T(() => { const c = T.at('.match-stage'), o = T.at('.match-outcome'); T.cam(1.12, c.x, (c.y + o.y) / 2 - 20, 700); }));
await wait(2200);
// Provably fair: push onto the Verify button, fake cursor clicks it, wait for the green report.
await hold(() => T(() => { const v = T.at('dialog.match-dialog[open] .verify-btn'); T.cam(1.15, v.x, v.y + 120, 700); }));
await wait(500);
const vPt = await T(() => T.cursorTo(document.querySelector('dialog.match-dialog[open] .verify-btn'), 550, [1500, 1000]));
await mark('vf:click');
await T(({ x, y }) => { T.ripple(x, y); T.hideCursor(); document.querySelector('dialog.match-dialog[open] .verify-btn').click(); }, vPt);
await page.waitForSelector('dialog.match-dialog[open] .verify-head', { timeout: 60000 * base });
await mark('vf:ok');
await hold(() => T(() => { const h = T.at('dialog.match-dialog[open] .verify-head'); T.cam(1.2, h.x, h.y + 70, 600); T.tag('', 'Provably fair', 'Check any game yourself', 'tr'); }));
await wait(2600);
await mark('vf:out');
await roll(false);

// ---- take 2: jackpot replay of the busiest recent round, then Whale mode
await setBase(1);
await T(() => { T.untag(); document.querySelectorAll('dialog[open]').forEach((d) => { d.style.zoom = ''; d.close(); }); T.camReset(); location.hash = '#jackpot'; window.scrollTo(0, 0); });
await page.waitForSelector('.jp-recent .replay-btn', { timeout: 30000 });
await page.waitForTimeout(1500);
await T(() => {
  const rows = [...document.querySelectorAll('.jp-recent')];
  const score = (r) => Number((r.textContent.match(/(\d+)\s*player/i) || [0, 0])[1]);
  rows.sort((a, b) => score(b) - score(a));
  rows[0].querySelector('.replay-btn').dataset.tkPick = '1';
  T.cam(1.0, 960, 540, 0);
});
await setBase(K_PAGE);
await roll(true);
await wait(150);
await mark('jpg:in');
await T(() => T.tag('', 'Jackpot', 'Everyone in · one winner', 'tr'));
await wait(1800);
await hold(() => T(() => { const w = T.at('.jp-wheel-wrap'); T.cam(1.25, w.x + 330, w.y - 40, 700); }));
await wait(900);
await setBase(K_WHEEL);
await hold(async () => {
  await T(() => { T.untag(); document.querySelector('[data-tk-pick="1"]').click(); });
  await page.waitForSelector('dialog.jp-replay[open] .jp-replay-count', { timeout: 30000 });
  await T(() => { T.top(); const r = document.querySelector('.jp-replay-wheel').getBoundingClientRect(); T.cam(1.3, r.left + r.width / 2, r.top + r.height / 2 + 60, 600); });
});
await mark('jp:in');
await page.waitForSelector('.jp-replay-count', { state: 'detached', timeout: 15000 * base }).catch(() => {});
await mark('jp:spin');
await wait(3800);
await hold(() => T(() => { const p = T.at('.jp-replay-wheel'); T.cam(2.1, p.x, p.y, 1400); }));
await page.waitForSelector('.jp-replay-result.show', { timeout: 20000 * base });
await mark('jp:win');
await hold(() => T(() => { const w = T.at('.jp-replay-wheel'), r = T.at('.jp-replay-result > div') ?? T.at('.jp-replay-result'); T.cam(1.45, w.x, (w.y + r.y) / 2 + 20, 700); }));
await wait(2400);
await mark('jp:out');
await roll(false);

await setBase(1);
await T(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); T.camReset(); window.scrollTo(0, 0); [...document.querySelectorAll('.jp-modes button')][1]?.click(); });
await page.waitForTimeout(2500);
await T(() => T.cam(1.0, 960, 540, 0));
await setBase(K_PAGE);
await roll(true);
await wait(150);
await mark('wh:in');
await T(() => T.tag('', 'Whale mode', 'Up to 50 SOL a seat', 'tr'));
await hold(() => T(() => { const w = T.at('.jp-wheel-wrap'); T.cam(1.35, w.x + 200, w.y - 20, 1200); }));
await wait(2600);
await mark('wh:out');
await roll(false);

// ---- take 3: Top Wagers board
await setBase(1);
await T(() => { T.untag(); T.camReset(); location.hash = '#wagers'; window.scrollTo(0, 0); });
await page.waitForSelector('.tw-bar', { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(1500);
await T(() => T.cam(1.0, 960, 540, 0));
await setBase(K_PAGE);
await roll(true);
await wait(150);
await mark('tw:in');
await T(() => T.tag('', 'Top wagers', 'Climb the board', 'tr'));
await hold(() => T(() => { const b = T.at('.tw-bar') ?? { x: 960, y: 640 }; T.cam(1.3, b.x - 300, b.y + 60, 1400); }));
await wait(2600);
await mark('tw:out');
await roll(false);

clearInterval(flusher);
await flush(Date.now() / 1000);
log('done: frames', frames.length);
await browser.close();
