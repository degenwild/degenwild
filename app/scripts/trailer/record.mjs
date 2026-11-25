// DegenWild trailer, step 1: drive the live site through the storyboard and capture frames.
//   LD_LIBRARY_PATH=~/.cache/ms-playwright/libs/root/usr/lib/x86_64-linux-gnu node scripts/trailer/record.mjs <outDir>
// Output: <outDir>/frames/*.jpg, <outDir>/frames.json (timestamps), <outDir>/events.json (cue times for sound).
// Step 2 is encode.mjs. Read-only on the site: it only opens replays and clicks the side/stake pickers (no wallet).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = process.env.SITE ?? 'https://degenwild.vercel.app/';
const OUT = process.argv[2] ?? 'trailer-out';
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(OUT, 'frames'), { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
// Skip the first-visit welcome and news pop-ups.
await ctx.addInitScript(() => {
  localStorage.setItem('dw-welcome-seen', '1');
  localStorage.setItem('dw-news-seen', '2026-11-holder-perks');
});
const page = await ctx.newPage();
const T = (fn, arg) => page.evaluate(fn, arg);
const closeDialogs = () => T(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
const wait = (ms) => page.waitForTimeout(ms);

console.log('loading', SITE);
await page.goto(SITE, { waitUntil: 'networkidle' });
await page.waitForSelector('.battle-row', { timeout: 30000 });
await page.waitForSelector('.prev-coin', { timeout: 30000 });
await wait(1500);
await closeDialogs();
await page.addScriptTag({ content: readFileSync(join(here, 'kit.js'), 'utf8') });
const logoSrc = new URL('degenwild-logo-t.png', SITE).href;

// ---- frame capture (CDP screencast: full quality, timestamped)
const cdp = await ctx.newCDPSession(page);
const frames = [];
let n = 0;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const f = `f${String(++n).padStart(5, '0')}.jpg`;
  writeFileSync(join(OUT, 'frames', f), Buffer.from(data, 'base64'));
  frames.push([f, metadata.timestamp]);
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});

// Start on black.
await T(() => { const c = document.querySelector('#tk .card'); c.style.transition = 'none'; c.classList.add('on'); void c.offsetWidth; c.style.transition = ''; document.querySelectorAll('#tk .bar').forEach((b) => { b.style.transition = 'none'; b.style.height = '62px'; }); T.t0 = performance.now(); });
await wait(150);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
const t0 = Date.now();
await wait(700);

// ---- 1. Cold open
await T(() => T.card([['Two degens.']], 1250, { sparks: true, keep: true }));
await T(() => T.card([['One coin.']], 1250, { sparks: true, keep: true }));
await T(() => T.card([['Zero', ''], ['mercy.', 'r']], 1500, { sparks: true, keep: true }));
await T((src) => T.logo(src, 'The Solana <b>PvP</b> arena', '', 3300), logoSrc);

// ---- 2. Lobby reveal: start tight on the hero headline, pull back, pan across the battles
await T(() => { const p = T.at('.hero h1'); T.cam(2.6, p.x, p.y, 0); });
await wait(100);
await T(async () => { document.querySelector('#tk .card').classList.remove('on'); await T.unlogo(); });
await T(() => T.cam(1, 960, 540, 3400));
await T(() => T.lower('Coinflip<em>battles.</em>'));
await wait(600);
await T(() => { const p = T.at('.battle-list .battle-row'); return T.cam(1.7, p.x - p.w * 0.25, p.y + 40, 1600); });
await T(() => { const p = T.at('.battle-list .battle-row'); return T.cam(1.7, p.x + p.w * 0.3, p.y + 40, 2600, 'cubic-bezier(.45,0,.55,1)'); });
await T(() => T.lower(''));

// ---- 3. Pick a side, set a stake
await T(() => { const p = T.at('.create-panel'); return T.cam(1.65, p.x, p.y, 1300); });
await T(() => T.lower('Pick your<em>side.</em>'));
for (const sel of ['.side-choice:not(.selected)', '.quick-amounts button:nth-child(4)']) {
  const pt = await T((s) => T.cursorTo(s, 800), sel);
  await T(({ x, y }) => T.ripple(x, y), pt);
  await page.mouse.click(pt.x, pt.y);
  await wait(500);
}
await T(() => T.cursorTo('.create-btn', 700));
await wait(700);
await T(() => { T.hideCursor(); T.lower(''); });

// ---- 4. A real flip (replay of the latest settled game)
await T(() => T.card([['Call'], ['the flip.', 'r']], 1300, { keep: true }));
await T(() => T.camReset());
await page.click('.prev-coin');
await page.waitForSelector('dialog.match-dialog[open]');
await wait(250);
await T(async () => { await T.uncard(); T.top(); });
await T(() => { const p = T.at('.match-versus'); return T.cam(1.5, p.x, p.y, 1100); });
await wait(700);
await T(() => { const p = T.at('.match-stage'); return T.cam(2.1, p.x, p.y, 1300); });
await page.waitForSelector('.match-outcome', { timeout: 20000 });
await T(() => { T.flash(); T.mark('win'); const p = T.at('.match-status'); return T.cam(1.35, p.x, p.y - 60, 900); });
await wait(2200);

// ---- 5. Jackpot
await T(() => T.card([['One pot.'], ['One spin.', 'r']], 1500, { keep: true, sparks: true }));
await T(() => T.camReset());
await closeDialogs();
await T(() => { location.hash = '#jackpot'; });
await page.waitForSelector('.jp-recent .replay-btn', { timeout: 30000 });
await wait(1200);
await T(() => { const p = T.at('.jp-wheel-wrap'); if (p) T.cam(2.2, p.x, p.y, 0); });
await wait(100);
await T(() => T.uncard());
await T(() => { const p = T.at('.jp-wheel-wrap'); return T.cam(1.15, p ? p.x + 300 : 960, 560, 2600); });
await T(() => T.lower('The jackpot<em>wheel.</em>'));
await wait(900);
// Replay the round with the most players (the most colourful wheel).
const pick = await T(() => {
  const rows = [...document.querySelectorAll('.jp-recent')];
  const score = (r) => Number((r.textContent.match(/(\d+)\s*player/i) || [0, 0])[1]);
  rows.sort((a, b) => score(b) - score(a));
  const b = rows[0].querySelector('.replay-btn');
  b.scrollIntoView({ block: 'nearest' });
  b.dataset.tkPick = '1';
  return true;
});
await T(() => T.lower(''));
await T(() => T.camReset());
await page.click('[data-tk-pick="1"]');
await page.waitForSelector('dialog.jp-replay[open] .jp-replay-wheel');
await wait(200);
await T(() => { T.top(); const p = T.at('.jp-replay-wheel'); return T.cam(1.45, p.x, p.y, 1200); });
await page.waitForSelector('.jp-replay-count, .jp-replay-result.show', { timeout: 20000 }).catch(() => {});
await wait(3200);
await T(() => { const p = T.at('.jp-replay-wheel'); return T.cam(1.9, p.x, p.y, 3000, 'cubic-bezier(.45,0,.55,1)'); });
await page.waitForSelector('.jp-replay-result.show', { timeout: 20000 }).catch(() => {});
await T(() => { T.flash(); T.mark('win'); const p = T.at('.jp-replay-result'); return T.cam(1.3, p.x, p.y - 80, 1000); });
await wait(2200);

// ---- 6. Proof + leaderboard
await T(() => T.card([['Provably fair.'], ['Every payout', 'r'], ['on-chain.', 'r']], 1900, { keep: true }));
await T(() => T.camReset());
await closeDialogs();
await T(() => { location.hash = '#wagers'; });
await wait(3000);
await T(() => { const p = T.at('.hero, .tw-podium, h1'); T.cam(1.8, 500, p ? p.y + 260 : 600, 0); });
await wait(100);
await T(() => T.uncard());
await T(() => T.lower('Top<em>wagers.</em>'));
await T(() => T.cam(1.8, 1500, 820, 3200, 'cubic-bezier(.45,0,.55,1)'));
await T(() => T.lower(''));

// ---- 7. Back to the lobby: the strip of every result, panned left to right
await T(() => T.card([['Every flip.'], ['Every spin.', 'r']], 1200, { keep: true }));
await T(() => T.camReset());
await T(() => { location.hash = ''; });
await wait(2500);
await T(() => { const p = T.at('.prev-flips'); T.cam(2.6, p.x - p.w * 0.35, p.y, 0); });
await wait(100);
await T(() => T.uncard());
await T(() => { const p = T.at('.prev-flips'); return T.cam(2.6, p.x + p.w * 0.35, p.y, 2600, 'cubic-bezier(.45,0,.55,1)'); });
await T(() => T.cam(1, 960, 540, 1600));
await wait(500);

// ---- 8. End card
await T(() => T.card([['The best'], ['PvP arena'], ['on Solana.', 'r']], 2400, { keep: true, sparks: true }));
await T((src) => T.logo(src, 'Enter the <b>arena</b>', 'degenwild.vercel.app', 4200), logoSrc);
await wait(600);

await cdp.send('Page.stopScreencast');
const events = await T(() => T.events);
writeFileSync(join(OUT, 'frames.json'), JSON.stringify(frames));
writeFileSync(join(OUT, 'events.json'), JSON.stringify(events));
console.log('frames', frames.length, 'seconds', ((Date.now() - t0) / 1000).toFixed(1), 'events', events.length);
await browser.close();
