// Renders og-card.html -> app/public/og.png (1200x630): the link preview for degenwild.app on Discord / X / Telegram.
// Run: LD_LIBRARY_PATH=$HOME/.cache/ms-playwright/libs/root/usr/lib/x86_64-linux-gnu node render-og.mjs
import { chromium } from '../../app/scripts/trailer/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto('file://' + join(here, 'og-card.html'), { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
await p.locator('#h').screenshot({ path: join(here, '../../app/public/og.png') });
await b.close();
