// DEGENWILD launch teaser, step 1: shoot clean takes of the live site (no overlays, no camera moves: those happen
// in Remotion). Read-only: no wallet, no transactions; only UI-state clicks (side picker, quick amounts, replays, tabs).
//   LD_LIBRARY_PATH=<playwright libs> node record.mjs [outDir]
// Each take -> <outDir>/<take>/frames/*.jpg + frames.json; <outDir>/takes.json holds the warp log and cue marks.
// Smoothness: the page runs in slow motion (warp.js + CDP Animation.setPlaybackRate) while a take rolls, so the
// software-rendered 4K screencast samples animations densely; build.mjs maps wall time back to real time.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '../../../app/scripts/trailer/package.json'));
const { chromium } = require('playwright');

const SITE = process.env.SITE ?? 'https://degenwild.app/';
const OUT = process.argv[2] ?? join(here, 'raw');
const K = Number(process.env.K ?? 16), K_WHEEL = Number(process.env.K_WHEEL ?? 20);
const ONLY = process.env.ONLY?.split(',');
const K_FAST = Number(process.env.K_FAST ?? K); // deeper slow motion for the fast parts (coin spin, wheel spin)

const browser = await chromium.launch();
const MOBILE = process.env.MOBILE === '1';
// Frames come from Page.captureScreenshot (device pixels): 3840x2160 landscape, or the real mobile layout at
// 1080x1920 for the vertical cut. (The CDP screencast only delivers CSS-pixel frames, too soft for close-ups.)
const ctx = await browser.newContext(MOBILE
  ? { viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
await ctx.addInitScript(`localStorage.setItem('dw-welcome-seen','1');localStorage.setItem('dw-news-seen','2026-11-holder-perks');window.__TK_WARP=1;`);
await ctx.addInitScript({ content: readFileSync(join(here, 'warp.js'), 'utf8') });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const T = (fn, arg) => page.evaluate(fn, arg);
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
let base = 1;
const warps = [[1, Date.now() / 1000]];
const wait = (ms) => page.waitForTimeout(ms * base); // content ms
const setWarp = async (k) => {
  await T((k) => window.__tkSetWarp(k), k);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / k });
  warps.push([k, Date.now() / 1000]);
};
const setBase = async (k) => { base = k; await setWarp(k); };

const takes = {};
let take = null, n = 0, shooter = null;
const shootLoop = async (name) => {
  while (take === name) {
    const a = Date.now() / 1000;
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: Number(process.env.Q ?? 88) }).catch(() => ({}));
    const b = Date.now() / 1000;
    if (!data || take !== name) continue;
    const f = `f${String(++n).padStart(5, '0')}.jpg`;
    writeFileSync(join(OUT, name, 'frames', f), Buffer.from(data, 'base64'));
    takes[name].frames.push([f, (a + b) / 2]);
  }
};
const save = () => writeFileSync(join(OUT, 'takes.json'), JSON.stringify({ warps, takes }));
const start = async (name, k = K) => {
  rmSync(join(OUT, name), { recursive: true, force: true });
  mkdirSync(join(OUT, name, 'frames'), { recursive: true });
  takes[name] = { frames: [], marks: {} };
  take = name; n = 0;
  await setBase(k);
  shooter = shootLoop(name);
  log('take', name);
};
const mark = (label) => { takes[take].marks[label] = Date.now() / 1000; log(' cue', label); };
const stop = async () => {
  takes[take].stopped = Date.now() / 1000;
  const name = take;
  take = null;
  await shooter;
  take = name;
  log(' frames', takes[take].frames.length);
  take = null;
  await setBase(1);
  save();
};
const want = (name) => !ONLY || ONLY.includes(name);
const go = async (hash, sel) => {
  await T((h) => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); location.hash = h; window.scrollTo(0, 0); }, hash);
  if (sel) await page.waitForSelector(sel, { timeout: 60000 }).catch(() => log('  missing', sel));
  await page.waitForTimeout(2000);
};

mkdirSync(OUT, { recursive: true });
log('loading', SITE);
await page.goto(SITE, { waitUntil: 'load', timeout: 90000 });
await page.waitForSelector('.create-panel', { timeout: 60000 });
await page.waitForTimeout(2500);
await T(() => {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  const s = document.createElement('style');
  s.textContent = '::-webkit-scrollbar{display:none}*{scrollbar-width:none!important;caret-color:transparent!important}';
  document.head.append(s);
});
await cdp.send('Animation.enable');
await T(() => document.fonts.ready);

// ---- lobby: create panel, pick sides, quick amounts, the live lobby rows
if (want('lobby')) {
  await T((m) => { if (m) { const p = document.querySelector('.create-panel'); window.scrollTo(0, p.getBoundingClientRect().top + scrollY - 70); } else window.scrollTo(0, 0); }, MOBILE);
  await page.waitForTimeout(800);
  await start('lobby');
  await wait(1200);
  const pick = (i) => T((i) => [...document.querySelectorAll('.choice-group button')][i]?.click(), i);
  const amt = (i) => T((i) => [...document.querySelectorAll('.amount-group button')][i]?.click(), i);
  mark('tails'); await pick(1); await wait(1100);
  mark('heads'); await pick(0); await wait(1100);
  mark('amount'); await amt(2); await wait(700);
  await amt(3); await wait(1500);
  await stop();
}

// ---- coinflip replay: countdown, flip, landing, winner
if (want('flip')) {
  await T(() => window.scrollTo(0, 0));
  await page.waitForSelector('.recent-row .replay-btn', { timeout: 60000 });
  await start('flip');
  await wait(300);
  await setWarp(1e6);
  await T(() => document.querySelector('.recent-row .replay-btn').click());
  await page.waitForSelector('dialog.match-dialog[open] .match-versus', { timeout: 20000 });
  await page.waitForTimeout(400);
  await setWarp(base);
  mark('open');
  await page.waitForSelector('.match-count', { state: 'detached', timeout: 15000 * base }).catch(() => {});
  await setBase(K_FAST);
  mark('flip');
  await page.waitForSelector('.match-outcome', { timeout: 20000 * base });
  mark('win');
  await wait(2600);
  await stop();
  await T(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
}

// ---- jackpot page, then a replay of the busiest recent round
if (want('jackpot') || want('spin')) {
  await go('#jackpot', '.jp-recent .replay-btn');
  if (want('jackpot')) { await start('jackpot'); await wait(3500); await stop(); }
  if (want('spin')) {
    await T(() => {
      const rows = [...document.querySelectorAll('.jp-recent')];
      const score = (r) => Number((r.textContent.match(/(\d+)\s*player/i) || [0, 0])[1]);
      rows.sort((a, b) => score(b) - score(a));
      rows[0].querySelector('.replay-btn').dataset.tkPick = '1';
    });
    await start('spin', K_WHEEL);
    await wait(200);
    await setWarp(1e6);
    await T(() => document.querySelector('[data-tk-pick="1"]').click());
    await page.waitForSelector('dialog.jp-replay[open]', { timeout: 30000 });
    await page.waitForTimeout(400);
    await setWarp(base);
    mark('open');
    await page.waitForSelector('.jp-replay-count', { state: 'detached', timeout: 15000 * base }).catch(() => {});
    await setBase(Math.max(K_FAST, K_WHEEL));
    mark('spin');
    await page.waitForSelector('.jp-replay-result.show', { timeout: 30000 * base });
    mark('win');
    await wait(3000);
    await stop();
    await T(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  }
}

// ---- whale mode tab
if (want('whale')) {
  await go('#jackpot', '.jp-modes button');
  await T(() => [...document.querySelectorAll('.jp-modes button')][1]?.click());
  await page.waitForTimeout(2500);
  await start('whale'); await wait(3000); await stop();
}

// ---- top wagers, $WILD leaderboard
if (want('wagers')) {
  await go('#wagers', '.tw-bar');
  await start('wagers'); await wait(1800); await stop();
  // second take on the all-time board (the bars)
  await T(() => { const b = document.querySelector('.tw-bar'); window.scrollTo(0, b ? b.getBoundingClientRect().top + scrollY - 420 : 900); });
  await page.waitForTimeout(1500);
  await start('board'); await wait(3500); await stop();
}
if (want('leaderboard')) { await go('#leaderboard'); await start('leaderboard'); await wait(3000); await stop(); }

save();
log('done');
await browser.close();
