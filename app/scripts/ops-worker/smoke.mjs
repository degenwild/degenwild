// Read-only smoke test of the live site for "CHECK WITH CLAUDE" (pre-site-test and similar).
// Loads pages in headless Chromium, reports what rendered and any console errors. Never connects a wallet,
// never clicks anything that sends a transaction.
//   node app/scripts/ops-worker/smoke.mjs [base-url]
import { createRequire } from 'node:module';

const require = createRequire(new URL('../trailer/package.json', import.meta.url));
const { chromium } = require('playwright');
const base = (process.argv[2] ?? 'https://www.degenwild.app').replace(/\/$/, '');
const pages = [
  { path: '/', expect: /coinflip|battle|lobby/i },
  { path: '/#jackpot', expect: /jackpot/i },
  { path: '/#leaderboard', expect: /leaderboard|wager/i },
];
process.env.LD_LIBRARY_PATH ??= `${process.env.HOME}/.cache/ms-playwright/libs/root/usr/lib/x86_64-linux-gnu`;
const browser = await chromium.launch();
const out = [];
for (const p of pages) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const t = Date.now();
  const r = await page.goto(base + p.path, { waitUntil: 'load', timeout: 45_000 }).catch((e) => ({ status: () => `error ${e.message}` }));
  await page.waitForTimeout(4000);
  const text = await page.evaluate(() => document.body.innerText).catch(() => '');
  out.push({ page: p.path, status: r?.status?.(), ms: Date.now() - t, rendered: p.expect.test(text), chars: text.length, consoleErrors: errors.slice(0, 5) });
  await page.close();
}
await browser.close();
console.log(JSON.stringify({ base, at: new Date().toISOString(), pages: out, ok: out.every((x) => x.status === 200 && x.rendered) }, null, 2));
