// Read-only smoke test of the live site: lobby + jackpot render, console errors.
// Never connects a wallet. Every non-GET request is aborted except read-only JSON-RPC.
// Needs the Playwright install in scripts/trailer.  Run: node app/scripts/site-smoke.mjs
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from './trailer/node_modules/playwright/index.mjs';

const BASE = process.argv[2] ?? 'https://www.degenwild.app';
const libs = join(homedir(), '.cache/ms-playwright/libs/root/usr/lib/x86_64-linux-gnu');
const READ_RPC = /^(get[A-Z]\w*|isBlockhashValid)$/;

const isReadRpc = (body) => {
  try {
    const calls = [JSON.parse(body)].flat();
    return calls.length > 0 && calls.every((c) => READ_RPC.test(c.method));
  } catch {
    return false;
  }
};

const browser = await chromium.launch({ env: { ...process.env, LD_LIBRARY_PATH: libs } });
let failed = false;
const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
for (const [device, viewport] of Object.entries(viewports)) {
  for (const view of ['coinflip', 'jackpot']) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    const blocked = new Set();
    const badResponses = new Set();
    await context.route('**/*', (route) => {
      const req = route.request();
      if (['GET', 'HEAD', 'OPTIONS'].includes(req.method()) || isReadRpc(req.postData())) return route.continue();
      const { origin, pathname } = new URL(req.url());
      blocked.add(`${req.method()} ${origin}${pathname}`);
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 200)}`));
    page.on('response', (r) => {
      if (r.status() >= 400) badResponses.add(`${r.status()} ${new URL(r.url()).origin}${new URL(r.url()).pathname}`);
    });
    const response = await page.goto(`${BASE}/#${view}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(12000);
    // Close the first-visit welcome dialog (local only) so the screenshot shows the page behind it.
    await page.keyboard.press('Escape');
    const close = page.getByRole('button', { name: /close|×|✕/i }).first();
    if (await close.isVisible().catch(() => false)) await close.click().catch(() => {});
    await page.waitForTimeout(1500);
    const text = await page.locator('body').innerText();
    const shot = join(tmpdir(), `degenwild-smoke-${device}-${view}.png`);
    await page.screenshot({ path: shot });
    // The SOL/USD price comes from CoinGecko with a Jupiter fallback (src/price.ts). CoinGecko rate-limits repeated
    // headless runs without CORS headers: a handled, third-party miss, so it is a warning, not a failure.
    const priceMiss = errors.some((e) => /api\.coingecko\.com/.test(e));
    const warnings = errors.filter((e) => /api\.coingecko\.com/.test(e) || (priceMiss && e === 'Failed to load resource: net::ERR_FAILED'));
    errors.splice(0, errors.length, ...errors.filter((e) => !warnings.includes(e)));
    const ok = response?.status() === 200 && text.length > 200 && new RegExp(view, 'i').test(text) && errors.length === 0;
    failed ||= !ok;
    console.log(JSON.stringify({
      device, view, ok, status: response?.status(), title: await page.title(), errors, warnings,
      badResponses: [...badResponses], blocked: [...blocked], shot,
      text: text.replace(/\s+/g, ' ').slice(0, 700),
    }, null, 1));
    await context.close();
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
