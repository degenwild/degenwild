// DegenWild teaser v4, step 1: shoot the raw takes from the live site.
//   npm run record   (or: LD_LIBRARY_PATH=... node record-v4.mjs <outDir>)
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
const OUT = process.argv[2] ?? 'out4';
const K_CARD = 3, K_PAGE = 4, K_WHEEL = Number(process.env.K_WHEEL ?? 8);
const FREEZE = 1e6;
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(OUT, 'frames'), { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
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
await page.waitForSelector('.battle-list .battle-row', { timeout: 60000 });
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
  if (on) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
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

// ---- title cards and logo screens
await setBase(K_CARD);
await roll(true);
await wait(200);
await mark('hook:in');
await T(() => T.title([['PvP on Solana.'], ['Winner takes all.', 'r']], { delays: [0, 0.55] }));
await wait(2800);
await mark('hook:out');
await T(() => T.untitle(true));
await wait(250);
await mark('logo:in');
await T((src) => T.logo(src, 'The Solana <b>PvP</b> arena'), logoSrc);
await wait(2400);
await mark('logo:out');
await T(() => T.unlogo(true));
await wait(250);
await mark('end:in');
await T((src) => T.logo(src, 'Coming <b>soon</b>', ''), logoSrc);
await wait(3000);
await mark('end:out');
await roll(false);
await T(() => T.unlogo());
await setBase(1);
await page.waitForTimeout(500);

// ---- pick an open battle and a replayable recent game by the same creator (else the newest game)
const pick = await T(() => {
  const rows = [...document.querySelectorAll('.battle-list .battle-row')].filter((r) => r.querySelector('.join-small'));
  const recents = [...document.querySelectorAll('.recent-row')];
  const nameOf = (row) => row.querySelector('.player')?.textContent.trim().split(/\s|HEADS|TAILS/)[0] ?? '';
  let row = rows[0], rec = recents[0];
  outer: for (const r of rows) {
    const name = nameOf(r);
    if (name.length < 3) continue;
    for (const x of recents) if (x.querySelector('.recent-text')?.textContent.includes(name)) { row = r; rec = x; break outer; }
  }
  row.dataset.tkRow = '1';
  rec.querySelector('.replay-btn').dataset.tkReplay = '1';
  return { rows: rows.length, row: row.textContent.replace(/\s+/g, ' ').slice(0, 60), rec: rec.textContent.replace(/\s+/g, ' ').slice(0, 60) };
});
log('pick', JSON.stringify(pick));
await T(() => { window.scrollTo(0, 0); T.camReset(); T.cam(1.0, 960, 540, 0); });

// ---- take 1: coinflip lobby -> cursor joins -> battle pop-up -> 3-2-1 -> flip -> win
await setBase(K_PAGE);
await roll(true);
await wait(150);
await mark('lb:in');
await T(() => T.tag('', 'Coinflip', 'Two players · one winner', 'tr'));
await wait(700);
// Fast eased push toward the open battles (the page is taller than the viewport; the camera may pan below the fold).
await hold(() => T(() => { const p = T.at('.battle-list'); T.cam(1.32, p.x - 20, p.y - 60, 800); }));
await wait(500);
await mark('lb:cursor');
const joinPt = await T(() => { T.untag(); return T.cursorTo(document.querySelector('[data-tk-row="1"] .join-small'), 650, [1500, 1120]); });
await mark('lb:click');
await T(({ x, y }) => { T.ripple(x, y); T.fakeJoin(document.querySelector('[data-tk-row="1"] .join-small')); }, joinPt);
await wait(420);
// Open the battle pop-up (a real replay); the camera eases from the row onto the dialog over the dimmed site.
await hold(async () => {
  await T(() => { T.hideCursor(); document.querySelector('[data-tk-replay="1"]').click(); });
  await page.waitForSelector('dialog.match-dialog[open] .match-versus');
  // The new dialog is not under the camera yet: its raw rect is already in un-zoomed coordinates.
  await T(() => { T.top(); const r = document.querySelector('dialog.match-dialog[open]').getBoundingClientRect(); T.cam(1.22, r.left + r.width / 2, r.top + r.height / 2 + 10, 700); });
});
await mark('cf:in');
await page.waitForSelector('.match-count', { state: 'detached', timeout: 15000 * base }).catch(() => {});
await mark('cf:flip');
await hold(() => T(() => { const p = T.at('.match-stage'); T.cam(2.1, p.x, p.y, 700); }));
await page.waitForSelector('.match-outcome', { timeout: 20000 * base });
await mark('cf:win');
await hold(() => T(() => {
  const c = T.at('.match-stage'), o = T.at('.match-outcome');
  T.cam(1.45, c.x, (c.y + o.y) / 2 - 40, 800);
}));
await wait(2300);
await mark('cf:out');
await roll(false);

// ---- take 2: jackpot page -> replay of the round with the most players -> 3-2-1 -> spin -> winner
await setBase(1);
await T(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); T.camReset(); location.hash = '#jackpot'; window.scrollTo(0, 0); });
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
await T(() => T.tag('', 'Jackpot<i class="new">New</i>', 'Many players · one winner', 'tr'));
await wait(600);
await hold(() => T(() => { const w = T.at('.jp-wheel-wrap'); T.cam(1.25, w.x + 330, w.y - 40, 800); }));
await wait(700);
await setBase(K_WHEEL);
await hold(async () => {
  await T(() => { T.untag(); document.querySelector('[data-tk-pick="1"]').click(); });
  await page.waitForSelector('dialog.jp-replay[open] .jp-replay-count', { timeout: 30000 });
  await T(() => { T.top(); const r = document.querySelector('.jp-replay-wheel').getBoundingClientRect(); T.cam(1.3, r.left + r.width / 2, r.top + r.height / 2 + 60, 700); });
});
await mark('jp:in');
await page.waitForSelector('.jp-replay-count', { state: 'detached', timeout: 15000 * base }).catch(() => {});
await mark('jp:spin');
// Push in on the wheel while it slows down; tight on the stop.
await wait(3800);
await mark('jp:push');
await hold(() => T(() => { const p = T.at('.jp-replay-wheel'); T.cam(2.0, p.x, p.y, 1500); }));
await page.waitForSelector('.jp-replay-result.show', { timeout: 20000 * base });
await mark('jp:win');
await hold(() => T(() => {
  const w = T.at('.jp-replay-wheel'), r = T.at('.jp-replay-result > div') ?? T.at('.jp-replay-result');
  T.cam(1.45, w.x, (w.y + r.y) / 2 + 20, 800);
}));
await wait(2300);
await mark('jp:out');
await roll(false);

clearInterval(flusher);
await flush(Date.now() / 1000);
log('done: frames', frames.length);
await browser.close();
